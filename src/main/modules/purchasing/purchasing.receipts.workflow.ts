// src/main/modules/purchasing/purchasing.receipts.workflow.ts
import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { CreateGoodsReceiptDraftRequest } from '../../../shared/contracts/goods-receipt-drafts'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { eligibleReceiptDraftLines } from './purchasing.receipts.eligibility'
import { goodsReceiptDraftRecord } from './purchasing.receipts.data'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier } from './purchasing.orders.eligibility'
import { appendPurchasingDocumentAudit } from './purchasing.documents.audit'
import { inspectGoodsReceipt } from './purchasing.receipts.inspection.workflow'
import { postGoodsReceipt } from './purchasing.receipts.posting.workflow'

async function assertLocalReceiptOwner(tx: Prisma.TransactionClient, actor: PurchasingActor,
  request: CreateGoodsReceiptDraftRequest): Promise<void> {
  const now = new Date()
  const [members, role, tenant, branch] = await Promise.all([
    tx.userMembership.findMany({ where: { tenantId: actor.tenantId,
      status: { notIn: ['REVOKED', 'LEFT'] } }, take: 2,
      select: { id: true, userId: true, status: true, archivedAt: true, expiresAt: true } }),
    tx.role.findFirst({ where: { tenantId: actor.tenantId, ownerKey: actor.tenantId,
      code: 'OWNER', kind: 'TENANT', status: 'ACTIVE', archivedAt: null,
      isSystemProtected: true, isAssignable: false }, select: { id: true } }),
    tx.tenantSettings.findFirst({ where: { tenantId: actor.tenantId },
      select: { allowOfflineOperation: true } }),
    tx.branchSettings.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: request.legalEntityId, branchId: request.branchId },
      select: { allowOfflinePurchases: true } })
  ])
  const member = members[0]
  if (members.length !== 1 || !member || member.id !== actor.membershipId ||
    member.userId !== actor.userId || member.status !== 'ACTIVE' || member.archivedAt !== null ||
    (member.expiresAt !== null && member.expiresAt <= now) || !role ||
    !tenant?.allowOfflineOperation || !branch?.allowOfflinePurchases) throw new RpcFault('ACCESS_DENIED')
  const assignment = await tx.roleAssignment.findFirst({ where: {
    tenantId: actor.tenantId, membershipId: actor.membershipId, roleId: role.id,
    scope: 'TENANT', targetKey: `TENANT:${actor.tenantId}`, status: 'ACTIVE', revokedAt: null,
    validFrom: { lte: now }, OR: [{ validUntil: null }, { validUntil: { gt: now } }]
  }, select: { id: true } })
  if (!assignment) throw new RpcFault('ACCESS_DENIED')
}

async function allocateReceiptCode(tx: Prisma.TransactionClient, actor: PurchasingActor,
  request: CreateGoodsReceiptDraftRequest): Promise<string> {
  const rows = await tx.$queryRaw<{ maximum: string }[]>(Prisma.sql`
    SELECT CAST(COALESCE(MAX(CAST(substr(receiptCode, 4) AS INTEGER)), 0) AS TEXT) AS maximum
    FROM GoodsReceipt WHERE tenantId = ${actor.tenantId}
      AND legalEntityId = ${request.legalEntityId} AND branchId = ${request.branchId}
      AND receiptCode GLOB 'GR-*' AND length(substr(receiptCode, 4)) BETWEEN 1 AND 12
      AND substr(receiptCode, 4) NOT GLOB '*[^0-9]*'
  `)
  const maximum = rows[0]?.maximum
  if (!maximum || !/^\d{1,12}$/.test(maximum)) throw new RpcFault('CONFLICT')
  const next = BigInt(maximum) + 1n
  if (next > 999999999999n) throw new RpcFault('CONFLICT')
  return `GR-${next.toString().padStart(6, '0')}`
}


function draftSignature(request: CreateGoodsReceiptDraftRequest): string {
  return createHash('sha256').update(JSON.stringify({
    legalEntityId: request.legalEntityId, branchId: request.branchId,
    purchaseOrderId: request.purchaseOrderId, warehouseId: request.warehouseId,
    confirmGoodAndPost: request.confirmGoodAndPost === true, lines: request.lines.map(line => [
      line.lineKey, line.purchaseOrderLineId, line.physicallyReceivedQuantityScaled
    ])
  }), 'utf8').digest('hex')
}

export async function createGoodsReceiptDraft(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  request: CreateGoodsReceiptDraftRequest, canReadSensitive: boolean
) {
  await verifyPurchaseOrderScope(tx, actor, request.legalEntityId, request.branchId)
  const local = request.confirmGoodAndPost === true
  if (local) await assertLocalReceiptOwner(tx, actor, request)
  const signature = draftSignature(request)
  const existing = await tx.goodsReceipt.findFirst({ where: {
    tenantId: actor.tenantId, branchId: request.branchId,
    idempotencyKey: request.idempotencyKey
  }, include: { lines: true } })
  if (existing) {
    const ordered = [...existing.lines].sort((a, b) => a.lineNumber - b.lineNumber)
    if (existing.status !== (local ? 'POSTED' : 'DRAFT') || existing.source !== 'PURCHASE_ORDER' ||
      existing.createdById !== actor.userId || existing.correlationId !== signature ||
      (local && !existing.approvalReference?.startsWith('LOCAL_OWNER_RECEIPT:')) ||
      existing.legalEntityId !== request.legalEntityId ||
      existing.purchaseOrderId !== request.purchaseOrderId ||
      existing.warehouseId !== request.warehouseId ||
      existing.lines.length !== request.lines.length ||
      existing.lines.some((_line, index) => {
        const original = request.lines[index]
        return ordered[index].lineKey !== original.lineKey ||
          ordered[index].purchaseOrderLineId !== original.purchaseOrderLineId ||
          ordered[index].physicallyReceivedQuantityScaled !==
            BigInt(original.physicallyReceivedQuantityScaled)
      })) throw new RpcFault('CONFLICT')
    if (!existing.supplierPartyId) throw new RpcFault('CONFLICT')
    await verifyPurchaseSupplier(tx, actor, existing.supplierPartyId, canReadSensitive)
    if (local) await postGoodsReceipt(tx, actor, { legalEntityId: request.legalEntityId,
      branchId: request.branchId, receiptId: existing.id, version: existing.version - 1 }, canReadSensitive, true)
    return goodsReceiptDraftRecord(existing)
  }
  const { order, lines } = await eligibleReceiptDraftLines(tx, actor, request, canReadSensitive)
  const receiptCode = await allocateReceiptCode(tx, actor, request)
  const created = await tx.goodsReceipt.create({ data: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, warehouseId: request.warehouseId,
    purchaseOrderId: order.id, receiptCode,
    source: 'PURCHASE_ORDER', status: 'DRAFT',
    supplierPartyId: order.supplierPartyId,
    expectedLineCount: lines.length, countedLineCount: 0, acceptedLineCount: 0,
    rejectedLineCount: 0, postedLineCount: 0,
    requiresInspection: true, requiresApproval: true,
    allowPartialReceipt: order.allowPartialDelivery,
    idempotencyKey: request.idempotencyKey, correlationId: signature,
    createdById: actor.userId, updatedById: actor.userId,
    originDeviceId: actor.deviceId
  } })
  const data: Prisma.GoodsReceiptLineCreateManyInput[] = lines.map((line, index) => {
    const source = line.source
    return {
      tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
      branchId: request.branchId, warehouseId: request.warehouseId,
      goodsReceiptId: created.id, purchaseOrderId: order.id,
      purchaseOrderLineId: source.id, productId: source.productId,
      productVariantId: source.productVariantId, unitId: source.unitId,
      unitOwnerKey: source.unitOwnerKey, currencyCode: source.currencyCode,
      lineKey: line.lineKey, lineNumber: index + 1, status: 'DRAFT', condition: 'GOOD',
      productCodeSnapshot: source.productCodeSnapshot,
      productNameSnapshot: source.productNameSnapshot,
      variantKeySnapshot: source.variantKeySnapshot,
      variantNameSnapshot: source.variantNameSnapshot,
      unitCodeSnapshot: source.unitCodeSnapshot,
      unitNameSnapshot: source.unitNameSnapshot,
      quantityScale: source.quantityScale, baseQuantityScale: source.baseQuantityScale,
      expectedQuantityScaled: source.approvedQuantityScaled,
      expectedBaseQuantityScaled: source.approvedBaseQuantityScaled,
      physicallyReceivedQuantityScaled: line.quantityScaled,
      physicallyReceivedBaseQuantityScaled: line.baseQuantityScaled,
      acceptedQuantityScaled: 0n, rejectedQuantityScaled: 0n,
      damagedQuantityScaled: 0n, quarantinedQuantityScaled: 0n,
      acceptedBaseQuantityScaled: 0n, rejectedBaseQuantityScaled: 0n,
      damagedBaseQuantityScaled: 0n, quarantinedBaseQuantityScaled: 0n,
      conversionNumerator: source.conversionNumerator,
      conversionDenominator: source.conversionDenominator,
      requiresLotTracking: source.requiresLotTracking,
      requiresSerialTracking: source.requiresSerialTracking,
      requiresQualityInspection: true, qualityInspectionPassed: null,
      createdById: actor.userId, updatedById: actor.userId,
      originDeviceId: actor.deviceId
    }
  })
  for (let offset = 0; offset < data.length; offset += 25) {
    const batch = data.slice(offset, offset + 25)
    const written = await tx.goodsReceiptLine.createMany({ data: batch })
    if (written.count !== batch.length) throw new RpcFault('CONFLICT')
  }
  const row = await tx.goodsReceipt.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, id: created.id
  }, include: { lines: true } })
  if (!row || row.lines.length !== lines.length) throw new RpcFault('CONFLICT')
  await appendPurchasingDocumentAudit(tx, actor, {
    legalEntityId: request.legalEntityId, branchId: request.branchId,
    actionCode: 'GOODS_RECEIPT_CREATE_DRAFT', resourceType: 'GOODS_RECEIPT',
    before: null, after: { id: created.id, version: created.version, status: 'DRAFT' },
    changedFields: ['status', 'purchaseOrderId', 'lines'],
    lineFingerprint: draftSignature(request)
  })
  if (!local) return goodsReceiptDraftRecord(row)
  const inspected = await inspectGoodsReceipt(tx, actor, {
    legalEntityId: request.legalEntityId, branchId: request.branchId,
    receiptId: row.id, version: row.version, inspectionReference: `QC-${receiptCode}`,
    lines: row.lines.map(line => ({ lineId: line.id, version: line.version,
      acceptedQuantityScaled: line.physicallyReceivedQuantityScaled.toString(),
      rejectedQuantityScaled: '0', damagedQuantityScaled: '0', quarantinedQuantityScaled: '0' }))
  }, canReadSensitive, true)
  await postGoodsReceipt(tx, actor, { legalEntityId: request.legalEntityId,
    branchId: request.branchId, receiptId: row.id, version: inspected.version }, canReadSensitive, true)
  const posted = await tx.goodsReceipt.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, id: row.id, status: 'POSTED'
  }, include: { lines: true } })
  if (!posted) throw new RpcFault('CONFLICT')
  return goodsReceiptDraftRecord(posted)
}
