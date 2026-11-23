// src\main\modules\purchasing\purchasing.receipts.workflow.ts
import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { CreateGoodsReceiptDraftRequest } from '../../../shared/contracts/goods-receipt-drafts'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { eligibleReceiptDraftLines } from './purchasing.receipts.eligibility'
import { goodsReceiptDraftRecord } from './purchasing.receipts.data'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier } from './purchasing.orders.eligibility'
import { appendPurchasingDocumentAudit } from './purchasing.documents.audit'

function draftSignature(request: CreateGoodsReceiptDraftRequest): string {
  return createHash('sha256').update(JSON.stringify({
    legalEntityId: request.legalEntityId, branchId: request.branchId,
    purchaseOrderId: request.purchaseOrderId, warehouseId: request.warehouseId,
    receiptCode: request.receiptCode, lines: request.lines
  }), 'utf8').digest('hex')
}

export async function createGoodsReceiptDraft(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  request: CreateGoodsReceiptDraftRequest, canReadSensitive: boolean
) {
  await verifyPurchaseOrderScope(tx, actor, request.legalEntityId, request.branchId)
  const existing = await tx.goodsReceipt.findFirst({ where: {
    tenantId: actor.tenantId, branchId: request.branchId,
    idempotencyKey: request.idempotencyKey
  }, include: { lines: true } })
  if (existing) {
    const ordered = [...existing.lines].sort((a, b) => a.lineNumber - b.lineNumber)
    if (existing.status !== 'DRAFT' || existing.source !== 'PURCHASE_ORDER' ||
      existing.legalEntityId !== request.legalEntityId ||
      existing.purchaseOrderId !== request.purchaseOrderId ||
      existing.warehouseId !== request.warehouseId ||
      existing.receiptCode !== request.receiptCode ||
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
    return goodsReceiptDraftRecord(existing)
  }
  const { order, lines } = await eligibleReceiptDraftLines(tx, actor, request, canReadSensitive)
  const created = await tx.goodsReceipt.create({ data: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, warehouseId: request.warehouseId,
    purchaseOrderId: order.id, receiptCode: request.receiptCode,
    source: 'PURCHASE_ORDER', status: 'DRAFT',
    supplierPartyId: order.supplierPartyId,
    expectedLineCount: lines.length, countedLineCount: 0, acceptedLineCount: 0,
    rejectedLineCount: 0, postedLineCount: 0,
    requiresInspection: true, requiresApproval: true,
    allowPartialReceipt: order.allowPartialDelivery,
    idempotencyKey: request.idempotencyKey,
    createdById: actor.userId, updatedById: actor.userId,
    originDeviceId: actor.deviceId
  } })
  for (const [index, line] of lines.entries()) {
    const source = line.source
    await tx.goodsReceiptLine.create({ data: {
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
    } })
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
  return goodsReceiptDraftRecord(row)
}
