// src\main\modules\sales\sales.deliveries.draft.workflow.ts
import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { CreateSalesDeliveryDraftRequest } from
  '../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import type { SalesActor } from './sales.permission-definitions'
import { salesDeliveryRecord } from './sales.deliveries.data'
import { verifyDeliveryDraftSource } from './sales.deliveries.eligibility'
import { appendSalesDeliveryDraftAudit } from './sales.deliveries.audit'

export async function createSalesDeliveryDraft(
  tx: Prisma.TransactionClient, actor: SalesActor,
  input: CreateSalesDeliveryDraftRequest, sensitiveRead: boolean
) {
  const { verifySalesScope, verifySalesCustomer } = await import('./sales.orders.eligibility')
  await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
  const prior = await tx.deliveryNote.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, idempotencyKey: input.idempotencyKey
  }, include: { lines: true } })
  if (prior) {
    await verifySalesCustomer(tx, actor, prior.customerPartyId, sensitiveRead)
    const matches = prior.legalEntityId === input.legalEntityId &&
      prior.salesOrderId === input.orderId && prior.warehouseId === input.warehouseId &&
      prior.deliveryCode === input.deliveryCode && prior.deliveryMethod === input.deliveryMethod &&
      prior.status === 'DRAFT' && prior.lines.length === input.lines.length &&
      input.lines.every((item) => prior.lines.some((line) =>
        line.salesOrderLineId === item.salesOrderLineId &&
        line.requestedQuantityScaled === BigInt(item.requestedQuantityScaled)))
    if (!matches) throw new RpcFault('CONFLICT')
    return salesDeliveryRecord(prior)
  }
  const { order, lines } = await verifyDeliveryDraftSource(tx, actor, input, sensitiveRead)
  const changed = await tx.salesOrder.updateMany({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: order.id, version: order.version,
    status: 'CONFIRMED', deliveryNoteCount: order.deliveryNoteCount
  }, data: { deliveryNoteCount: { increment: 1 }, version: { increment: 1 },
    updatedById: actor.userId } })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  const document = await tx.deliveryNote.create({ data: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, warehouseId: input.warehouseId,
    customerPartyId: order.customerPartyId, salesOrderId: order.id,
    deliveryCode: input.deliveryCode, status: 'DRAFT', source: 'SALES_ORDER',
    deliveryMethod: input.deliveryMethod,
    customerCodeSnapshot: order.customerCodeSnapshot,
    customerNameSnapshot: order.customerNameSnapshot,
    customerContactSnapshot: order.customerContactSnapshot ?? Prisma.DbNull,
    deliveryAddressSnapshot: order.customerShippingAddressSnapshot ?? Prisma.DbNull,
    expectedLineCount: lines.length, allowPartialDelivery: order.allowPartialDelivery,
    requiresApproval: true, sourceDocumentType: 'SALES_ORDER',
    sourceDocumentId: order.id, idempotencyKey: input.idempotencyKey,
    createdById: actor.userId, updatedById: actor.userId,
    originDeviceId: actor.deviceId
  }, select: { id: true } })
  const written = [] as Array<{ lineKey: string; quantity: string; base: string }>
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    await tx.deliveryNoteLine.create({ data: {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, warehouseId: input.warehouseId,
      deliveryNoteId: document.id, salesOrderId: order.id,
      salesOrderLineId: line.source.id,
      productId: line.source.productId,
      productVariantId: line.source.productVariantId,
      unitId: line.source.unitId, unitOwnerKey: line.source.unitOwnerKey,
      lineKey: line.source.lineKey, lineNumber: i + 1,
      status: 'DRAFT', condition: 'GOOD',
      productCodeSnapshot: line.source.productCodeSnapshot,
      productNameSnapshot: line.source.productNameSnapshot,
      variantKeySnapshot: line.source.variantKeySnapshot,
      variantNameSnapshot: line.source.variantNameSnapshot,
      unitCodeSnapshot: line.source.unitCodeSnapshot,
      unitNameSnapshot: line.source.unitNameSnapshot,
      barcodeSnapshot: line.source.barcodeSnapshot,
      quantityScale: line.source.quantityScale,
      baseQuantityScale: line.source.baseQuantityScale,
      requestedQuantityScaled: line.quantity,
      requestedBaseQuantityScaled: line.baseQuantity,
      conversionNumerator: line.source.conversionNumerator,
      conversionDenominator: line.source.conversionDenominator,
      requiresLotTracking: false, requiresSerialTracking: false,
      requiresExpiryCheck: false,
      createdById: actor.userId, updatedById: actor.userId,
      originDeviceId: actor.deviceId
    } })
    written.push({ lineKey: line.source.lineKey, quantity: line.quantity.toString(),
      base: line.baseQuantity.toString() })
  }
  await appendSalesDeliveryDraftAudit(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    deliveryId: document.id, orderId: order.id, lineCount: lines.length,
    linesDigest: createHash('sha256').update(JSON.stringify(written)).digest('hex')
  })
  const saved = await tx.deliveryNote.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: document.id
  }, include: { lines: true } })
  if (!saved) throw new RpcFault('CONFLICT')
  return salesDeliveryRecord(saved)
}
