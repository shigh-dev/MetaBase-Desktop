// src/main/modules/purchasing/purchasing.receipts.inspection.workflow.ts
import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { convertInventoryQuantityExact } from '../../../shared/contracts/purchasing-validation'
import type { InspectGoodsReceiptRequest, InspectedGoodsReceiptResult } from '../../../shared/contracts/goods-receipt-inspections'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { verifyGoodsReceiptInspectionScope, verifyReceiptStorageDestination } from './purchasing.receipts.inspection.eligibility'
import { appendPurchasingDocumentAudit } from './purchasing.documents.audit'

export async function inspectGoodsReceipt(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  request: InspectGoodsReceiptRequest, sensitiveRead: boolean, local = false
): Promise<InspectedGoodsReceiptResult> {
  const receipt = await tx.goodsReceipt.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, id: request.receiptId
  }, include: { lines: true } })
  if (!receipt || receipt.status !== 'DRAFT' || receipt.source !== 'PURCHASE_ORDER' ||
    receipt.version !== request.version || receipt.expectedLineCount !== receipt.lines.length ||
    receipt.lines.length !== request.lines.length || !receipt.createdById ||
    (local ? receipt.createdById !== actor.userId : receipt.createdById === actor.userId) || !receipt.requiresApproval ||
    !receipt.requiresInspection || receipt.firstPostedAt || receipt.postedLineCount !== 0) {
    throw new RpcFault('CONFLICT')
  }
  await verifyGoodsReceiptInspectionScope(tx, actor, receipt, sensitiveRead)
  const inputs = new Map(request.lines.map((line) => [line.lineId, line]))
  const verifiedDestinations = new Set<string>()
  const changes = new Map<string, { ids: string[]; version: number; data: Prisma.GoodsReceiptLineUncheckedUpdateManyInput }>()
  let acceptedCount = 0
  let rejectedCount = 0
  const now = new Date()
  for (const line of receipt.lines) {
    const input = inputs.get(line.id)
    if (!input || input.version !== line.version || line.status !== 'DRAFT' ||
      line.acceptedQuantityScaled !== 0n || line.rejectedQuantityScaled !== 0n ||
      line.damagedQuantityScaled !== 0n || line.quarantinedQuantityScaled !== 0n ||
      line.physicallyReceivedQuantityScaled <= 0n || line.physicallyReceivedBaseQuantityScaled <= 0n ||
      line.requiresLotTracking || line.requiresSerialTracking ||
      line.expiryDateSnapshot || line.serialNumberSnapshot || line.lotNumberSnapshot ||
      line.sourceEventId || !line.purchaseOrderLineId || !line.purchaseOrderId) {
      throw new RpcFault('INVALID_REQUEST')
    }
    const accepted = BigInt(input.acceptedQuantityScaled)
    const rejected = BigInt(input.rejectedQuantityScaled)
    const damaged = BigInt(input.damagedQuantityScaled)
    const quarantined = BigInt(input.quarantinedQuantityScaled)
    if (accepted + rejected + damaged + quarantined !== line.physicallyReceivedQuantityScaled) {
      throw new RpcFault('INVALID_PAYLOAD')
    }
    if (local && (accepted !== line.physicallyReceivedQuantityScaled ||
      rejected !== 0n || damaged !== 0n || quarantined !== 0n ||
      input.storageLocationId != null || input.storageBinId != null)) throw new RpcFault('INVALID_REQUEST')
    const quantities = [accepted, rejected, damaged, quarantined]
    const converted = quantities.map((quantity) => convertInventoryQuantityExact({
      quantityScaled: quantity.toString(), quantityScale: line.quantityScale,
      baseQuantityScale: line.baseQuantityScale,
      numerator: line.conversionNumerator.toString(),
      denominator: line.conversionDenominator.toString()
    }))
    if (converted.some((value) => value === null) ||
      converted.reduce<bigint>((sum, value) => sum + BigInt(value ?? '0'), 0n) !==
        line.physicallyReceivedBaseQuantityScaled) throw new RpcFault('INVALID_REQUEST')
    const destination = JSON.stringify([input.storageLocationId ?? null, input.storageBinId ?? null])
    if (!verifiedDestinations.has(destination)) {
      await verifyReceiptStorageDestination(tx, actor, receipt,
        input.storageLocationId ?? null, input.storageBinId ?? null)
      verifiedDestinations.add(destination)
    }
    const lineStatus = accepted === 0n ? 'REJECTED' :
      accepted === line.physicallyReceivedQuantityScaled ? 'ACCEPTED' : 'PARTIALLY_ACCEPTED'
    const condition = quarantined > 0n ? 'QUARANTINED' : damaged > 0n ?
      'PARTIALLY_DAMAGED' : accepted === 0n && rejected > 0n ? 'REJECTED' : 'GOOD'
    const data: Prisma.GoodsReceiptLineUncheckedUpdateManyInput = {
      status: lineStatus, condition,
      acceptedQuantityScaled: accepted, rejectedQuantityScaled: rejected,
      damagedQuantityScaled: damaged, quarantinedQuantityScaled: quarantined,
      acceptedBaseQuantityScaled: BigInt(converted[0] ?? '0'),
      rejectedBaseQuantityScaled: BigInt(converted[1] ?? '0'),
      damagedBaseQuantityScaled: BigInt(converted[2] ?? '0'),
      quarantinedBaseQuantityScaled: BigInt(converted[3] ?? '0'),
      qualityInspectionPassed: accepted > 0n,
      qualityInspectionReference: request.inspectionReference,
      storageLocationId: input.storageLocationId ?? null,
      storageBinId: input.storageBinId ?? null,
      inspectedById: actor.userId, inspectedAt: now,
      countedById: actor.userId, firstCountedAt: now, lastCountedAt: now,
      updatedById: actor.userId, version: { increment: 1 }
    }
    const groupKey = JSON.stringify([line.version, lineStatus, condition, destination,
      ...quantities.map(value => value.toString()), ...converted])
    const group = changes.get(groupKey)
    if (group) group.ids.push(line.id)
    else changes.set(groupKey, { ids: [line.id], version: line.version, data })
    if (accepted > 0n) acceptedCount++
    if (rejected > 0n || damaged > 0n || quarantined > 0n) rejectedCount++
  }
  for (const group of changes.values()) {
    const changed = await tx.goodsReceiptLine.updateMany({ where: {
      tenantId: actor.tenantId, legalEntityId: receipt.legalEntityId,
      branchId: receipt.branchId, warehouseId: receipt.warehouseId,
      goodsReceiptId: receipt.id, id: { in: group.ids }, version: group.version, status: 'DRAFT'
    }, data: group.data })
    if (changed.count !== group.ids.length) throw new RpcFault('CONFLICT')
  }
  const change = await tx.goodsReceipt.updateMany({ where: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, id: receipt.id, status: 'DRAFT', version: request.version
  }, data: { status: 'PENDING_APPROVAL', countedLineCount: receipt.lines.length,
    acceptedLineCount: acceptedCount, rejectedLineCount: rejectedCount,
    physicallyReceivedAt: now, inspectionStartedAt: now,
    inspectedAt: now, inspectedById: actor.userId,
    inspectionReference: request.inspectionReference,
    receivedById: receipt.createdById, updatedById: actor.userId,
    version: { increment: 1 } } })
  if (change.count !== 1) throw new RpcFault('CONFLICT')
  const after = await tx.goodsReceipt.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, id: receipt.id
  }, include: { lines: true } })
  if (!after || after.status !== 'PENDING_APPROVAL' ||
    after.version !== request.version + 1 || after.lines.length !== receipt.lines.length) {
    throw new RpcFault('CONFLICT')
  }
  const digest = createHash('sha256').update(JSON.stringify(request.lines), 'utf8').digest('hex')
  await appendPurchasingDocumentAudit(tx, actor, {
    legalEntityId: request.legalEntityId, branchId: request.branchId,
    actionCode: local ? 'GOODS_RECEIPT_INSPECT_LOCAL' : 'GOODS_RECEIPT_INSPECT', resourceType: 'GOODS_RECEIPT',
    before: { id: receipt.id, status: receipt.status, version: receipt.version },
    after: { id: after.id, status: after.status, version: after.version },
    changedFields: ['status', 'lines', 'inspectionReference', 'version'],
    lineFingerprint: digest
  })
  return { id: after.id, status: 'PENDING_APPROVAL', version: after.version,
    lines: after.lines.sort((a, b) => a.lineNumber - b.lineNumber).map((line) => ({
      id: line.id, status: line.status, version: line.version,
      acceptedQuantityScaled: line.acceptedQuantityScaled.toString(),
      rejectedQuantityScaled: line.rejectedQuantityScaled.toString(),
      damagedQuantityScaled: line.damagedQuantityScaled.toString(),
      quarantinedQuantityScaled: line.quarantinedQuantityScaled.toString()
    })) }
}
