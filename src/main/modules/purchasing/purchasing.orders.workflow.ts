// src/main/modules/purchasing/purchasing.orders.workflow.ts
import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type {
  CreatePurchaseOrderRequest, ReplaceDraftPurchaseOrderRequest
} from '../../../shared/contracts/purchase-orders'
import { calculateDraftPurchaseTotals, requireDraftOrder } from './purchasing.policies'
import type { ResolvedPurchaseOrderLine } from './purchasing.policies'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier,
  verifyPurchaseReceivingWarehouse, resolvePurchaseOrderLines, ensurePurchaseBaseVariant
} from './purchasing.orders.eligibility'
import { appendPurchaseOrderAudit, fingerprintPurchaseOrderLines } from './purchasing.orders.audit'
import { purchaseOrderRecord } from './purchasing.orders.data'

type Tx = Prisma.TransactionClient

function stable(value: unknown): string {
  if (value === null || typeof value === 'number' || typeof value === 'boolean' ||
    typeof value === 'string') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, entry]) => `${JSON.stringify(key)}:${stable(entry)}`).join(',')}}`
  throw new RpcFault('INVALID_PAYLOAD')
}

export function requestSignature(request: CreatePurchaseOrderRequest): string {
  return 'purchase-order-create-v1:' + createHash('sha256')
    .update(stable(request), 'utf8').digest('hex')
}

async function resolvedLines(
  tx: Tx, actor: PurchasingActor,
  lines: CreatePurchaseOrderRequest['lines'], at: Date, legalEntityId:string
): Promise<readonly ResolvedPurchaseOrderLine[]> {
  const provisioned = new Map<string, string>()
  const prepared: CreatePurchaseOrderRequest['lines'][number][] = []
  for (const line of lines) {
    if (line.productVariantId !== null) {
      prepared.push(line)
      continue
    }
    let variantId = provisioned.get(line.productId)
    if (!variantId) {
      variantId = await ensurePurchaseBaseVariant(tx, actor, line.productId)
      provisioned.set(line.productId, variantId)
    }
    prepared.push({ ...line, productVariantId: variantId })
  }
  return resolvePurchaseOrderLines(tx, actor, prepared, at,legalEntityId)
}

async function writePurchaseOrderLines(
  tx: Tx, actor: PurchasingActor,
  scope: { legalEntityId: string; branchId: string; orderId: string },
  resolved: readonly ResolvedPurchaseOrderLine[], expectedDeliveryAt: Date | null,
  allowPartialReceipt: boolean
): Promise<void> {
  const data: Prisma.PurchaseOrderLineCreateManyInput[] = resolved.map((line, index) => {
    const v = line.input
    if (v.productVariantId === null) throw new RpcFault('CONFLICT')
    return {
      tenantId: actor.tenantId, legalEntityId: scope.legalEntityId,
      branchId: scope.branchId, purchaseOrderId: scope.orderId,
      lineKey: v.lineKey, lineNumber: index + 1, status: 'DRAFT',
      productId: v.productId, productVariantId: v.productVariantId,
      unitId: v.unitId, unitOwnerKey: line.unitOwnerKey,
      currencyCode: v.currencyCode,
      productCodeSnapshot: line.productCode, productNameSnapshot: line.productName,
      variantKeySnapshot: line.variantKey, variantNameSnapshot: line.variantName,
      unitCodeSnapshot: line.unitCode, unitNameSnapshot: line.unitName,
      orderedQuantityScaled: BigInt(v.orderedQuantityScaled),
      orderedBaseQuantityScaled: line.baseQuantityScaled,
      quantityScale: v.quantityScale, baseQuantityScale: v.baseQuantityScale,
      conversionNumerator: BigInt(v.conversionNumerator),
      conversionDenominator: BigInt(v.conversionDenominator),
      unitPriceScaled: BigInt(v.unitPriceScaled), unitPriceScale: v.unitPriceScale,
      warehouseId:v.warehouseId??null,priceSelectionMode:v.priceSelectionMode??null,
      priceListItemIdSnapshot:line.priceListItemId??null,priceListIdSnapshot:line.priceListId??null,
      discountMinor: 0n, taxMinor: 0n,
      subtotalMinor: line.subtotalMinor, lineTotalMinor: line.subtotalMinor,
      taxIncluded: false, requiresLotTracking: line.requiresLotTracking,
      requiresSerialTracking: line.requiresSerialTracking,
      requiresExpiryDate: line.requiresExpiryDate,
      requiresQualityInspection: line.requiresLotTracking ||
        line.requiresSerialTracking || line.requiresExpiryDate,
      allowPartialReceipt, allowOverReceiving: false,
      expectedDeliveryAt, createdById: actor.userId,
      updatedById: actor.userId, originDeviceId: actor.deviceId
    }
  })
  for (let offset = 0; offset < data.length; offset += 25) {
    const batch = data.slice(offset, offset + 25)
    const created = await tx.purchaseOrderLine.createMany({ data: batch })
    if (created.count !== batch.length) throw new RpcFault('CONFLICT')
  }
}

async function allocateOrderCode(
  tx: Tx, actor: PurchasingActor, scope: { legalEntityId: string; branchId: string }
): Promise<string> {
  const rows = await tx.$queryRaw<{ maximum: string }[]>(Prisma.sql`
    SELECT CAST(COALESCE(MAX(CAST(substr(orderCode, 4) AS INTEGER)), 0) AS TEXT) AS maximum
    FROM PurchaseOrder
    WHERE tenantId = ${actor.tenantId}
      AND legalEntityId = ${scope.legalEntityId}
      AND branchId = ${scope.branchId}
      AND orderCode GLOB 'PO-*'
      AND length(substr(orderCode, 4)) BETWEEN 1 AND 12
      AND substr(orderCode, 4) NOT GLOB '*[^0-9]*'
  `)
  const maximum = rows[0]?.maximum
  if (typeof maximum !== 'string' || !/^\d{1,12}$/.test(maximum)) {
    throw new RpcFault('CONFLICT')
  }
  const next = BigInt(maximum) + 1n
  if (next > 999999999999n) throw new RpcFault('CONFLICT')
  return `PO-${next.toString().padStart(6, '0')}`
}

export async function createDraftOrder(
  tx: Tx, actor: PurchasingActor,
  input: CreatePurchaseOrderRequest, sensitiveRead: boolean, directPaymentSignature?: string
) {
  await verifyPurchaseOrderScope(tx, actor, input.legalEntityId, input.branchId)
  const signature = directPaymentSignature ?? requestSignature(input)
  const existing = await tx.purchaseOrder.findFirst({ where: {
    tenantId: actor.tenantId, branchId: input.branchId,
    idempotencyKey: input.idempotencyKey
  }, include: { lines: true } })
  if (existing) {
    if (existing.legalEntityId !== input.legalEntityId ||
      existing.createdById !== actor.userId ||
      existing.sourceKey !== signature || existing.version !== 1 ||
      existing.status !== 'DRAFT') throw new RpcFault('CONFLICT')
    await verifyPurchaseSupplier(tx, actor, existing.supplierPartyId, sensitiveRead)
    return purchaseOrderRecord(existing)
  }
  await verifyPurchaseSupplier(tx, actor, input.supplierPartyId, sensitiveRead)
  const warehouseId = input.receivingWarehouseId ?? null
  await verifyPurchaseReceivingWarehouse(tx, actor, input.legalEntityId,
    input.branchId, warehouseId)
  for(const id of new Set(input.lines.flatMap(line=>line.warehouseId?[line.warehouseId]:[])))await verifyPurchaseReceivingWarehouse(tx,actor,input.legalEntityId,input.branchId,id)
  for(const line of input.lines){
    if(!line.warehouseId)continue
    const stock={tenantId:actor.tenantId,legalEntityId:input.legalEntityId,branchId:input.branchId,productId:line.productId,unitId:line.unitId,
      ...(line.productVariantId?{productVariantId:line.productVariantId}:{}),status:'CURRENT' as const}
    const where={tenantId:actor.tenantId,legalEntityId:input.legalEntityId,branchId:input.branchId,status:'ACTIVE' as const,archivedAt:null,
      allowReceiving:true,allowPurchaseReceiving:true,isVirtualWarehouse:false,stockBalances:{some:stock}}
    if(await tx.warehouse.count({where})&&!await tx.warehouse.findFirst({where:{...where,id:line.warehouseId},select:{id:true}}))throw new RpcFault('INVALID_REQUEST')
  }
  if(input.lines.some(line=>line.warehouseId)&&(!warehouseId||!input.lines.some(line=>(line.warehouseId??warehouseId)===warehouseId)))throw new RpcFault('INVALID_REQUEST')
  const now = new Date()
  const resolved = await resolvedLines(tx, actor, input.lines, now,input.legalEntityId)
  const totals = calculateDraftPurchaseTotals(resolved)
  const expectedDeliveryAt = input.expectedDeliveryAt
    ? new Date(input.expectedDeliveryAt) : null
  const orderCode = await allocateOrderCode(tx, actor, input)
  const created = await tx.purchaseOrder.create({ data: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, supplierPartyId: input.supplierPartyId,
    receivingWarehouseId: warehouseId, orderCode,
    source: 'MANUAL', status: 'DRAFT',
    orderDate: input.orderDate ? new Date(input.orderDate) : now,
    expectedDeliveryAt,
    description: input.description ?? null,
    requireApproval: true, allowPartialDelivery: input.allowPartialDelivery ?? true,
    allowOverReceiving: false, allowDirectInvoicing: false,
    expectedLineCount: resolved.length,
    currencyTotalsSnapshot: totals.map(({ currencyCode, subtotalMinor, totalMinor }) =>
      ({ currencyCode, subtotalMinor, totalMinor })),
    idempotencyKey: input.idempotencyKey,
    sourceKey: signature, createdById: actor.userId,
    updatedById: actor.userId, originDeviceId: actor.deviceId
  } })
  await writePurchaseOrderLines(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    orderId: created.id
  }, resolved, expectedDeliveryAt, input.allowPartialDelivery ?? true)
  const result = await tx.purchaseOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: created.id
  }, include: { lines: true } })
  if (!result) throw new RpcFault('CONFLICT')
  await appendPurchaseOrderAudit(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    actionCode: 'PURCHASE_ORDER_CREATE', before: null,
    beforeLinesDigest: null, afterLinesDigest: fingerprintPurchaseOrderLines(result.lines),
    after: { id: created.id, status: created.status,
      version: created.version, expectedLineCount: resolved.length },
    fields: ['status', 'supplierPartyId', 'receivingWarehouseId', 'lines',
      'orderCode', 'currencyTotalsSnapshot']
  })
  return purchaseOrderRecord(result)
}

export async function replaceDraftOrder(
  tx: Tx, actor: PurchasingActor,
  input: ReplaceDraftPurchaseOrderRequest, sensitiveRead: boolean
) {
  await verifyPurchaseOrderScope(tx, actor, input.legalEntityId, input.branchId)
  const before = await tx.purchaseOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: input.orderId
  }, include: { lines: true, supplier: { select: { privacyLevel: true, isSensitive: true } } } })
  if (!before) throw new RpcFault('INVALID_REQUEST')
  if ((before.supplier.isSensitive || before.supplier.privacyLevel !== 'TENANT') && !sensitiveRead) {
    throw new RpcFault('ACCESS_DENIED')
  }
  requireDraftOrder(before.status, before.version, input.version)
  if (before.receiptCount !== 0 || before.invoiceCount !== 0 ||
    before.lines.length !== before.expectedLineCount ||
    before.lines.some((line) => line.status !== 'DRAFT' ||
      line.receivedQuantityScaled !== 0n || line.acceptedQuantityScaled !== 0n ||
      line.approvedQuantityScaled !== null || line.approvedBaseQuantityScaled !== null)) {
    throw new RpcFault('CONFLICT')
  }
  await verifyPurchaseSupplier(tx, actor, input.supplierPartyId, sensitiveRead)
  const warehouseId = input.receivingWarehouseId ?? null
  await verifyPurchaseReceivingWarehouse(tx, actor, input.legalEntityId,
    input.branchId, warehouseId)
  for(const id of new Set(input.lines.flatMap(line=>line.warehouseId?[line.warehouseId]:[])))await verifyPurchaseReceivingWarehouse(tx,actor,input.legalEntityId,input.branchId,id)
  for(const line of input.lines){
    if(!line.warehouseId)continue
    const stock={tenantId:actor.tenantId,legalEntityId:input.legalEntityId,branchId:input.branchId,productId:line.productId,unitId:line.unitId,
      ...(line.productVariantId?{productVariantId:line.productVariantId}:{}),status:'CURRENT' as const}
    const where={tenantId:actor.tenantId,legalEntityId:input.legalEntityId,branchId:input.branchId,status:'ACTIVE' as const,archivedAt:null,
      allowReceiving:true,allowPurchaseReceiving:true,isVirtualWarehouse:false,stockBalances:{some:stock}}
    if(await tx.warehouse.count({where})&&!await tx.warehouse.findFirst({where:{...where,id:line.warehouseId},select:{id:true}}))throw new RpcFault('INVALID_REQUEST')
  }
  if(input.lines.some(line=>line.warehouseId)&&(!warehouseId||!input.lines.some(line=>(line.warehouseId??warehouseId)===warehouseId)))throw new RpcFault('INVALID_REQUEST')
  const resolved = await resolvedLines(tx, actor, input.lines, new Date(),input.legalEntityId)
  const totals = calculateDraftPurchaseTotals(resolved)
  const expectedDeliveryAt = input.expectedDeliveryAt
    ? new Date(input.expectedDeliveryAt) : null
  const changed = await tx.purchaseOrder.updateMany({ where: {
    id: input.orderId, tenantId: actor.tenantId,
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    status: 'DRAFT', version: input.version,
    receiptCount: 0, invoiceCount: 0
  }, data: {
    supplierPartyId: input.supplierPartyId,
    receivingWarehouseId: warehouseId,
    ...(input.orderDate ? { orderDate: new Date(input.orderDate) } : {}),
    expectedDeliveryAt, description: input.description ?? null,
    allowPartialDelivery: input.allowPartialDelivery ?? true,
    expectedLineCount: resolved.length,
    currencyTotalsSnapshot: totals.map(({ currencyCode, subtotalMinor, totalMinor }) =>
      ({ currencyCode, subtotalMinor, totalMinor })),
    updatedById: actor.userId, version: { increment: 1 }
  } })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  await tx.purchaseOrderLine.deleteMany({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, purchaseOrderId: input.orderId
  } })
  await writePurchaseOrderLines(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    orderId: input.orderId
  }, resolved, expectedDeliveryAt, input.allowPartialDelivery ?? true)
  const result = await tx.purchaseOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: input.orderId
  }, include: { lines: true } })
  if (!result) throw new RpcFault('CONFLICT')
  await appendPurchaseOrderAudit(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    actionCode: 'PURCHASE_ORDER_REPLACE_DRAFT',
    beforeLinesDigest: fingerprintPurchaseOrderLines(before.lines),
    afterLinesDigest: fingerprintPurchaseOrderLines(result.lines),
    before: { id: before.id, status: before.status,
      version: before.version, expectedLineCount: before.expectedLineCount },
    after: { id: before.id, status: 'DRAFT',
      version: before.version + 1, expectedLineCount: resolved.length },
    fields: ['version', 'supplierPartyId', 'receivingWarehouseId',
      'description', 'orderDate', 'expectedDeliveryAt', 'lines',
      'currencyTotalsSnapshot']
  })
  return purchaseOrderRecord(result)
}
