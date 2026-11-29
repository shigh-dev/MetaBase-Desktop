// src/main/modules/sales/sales.orders.workflow.ts
import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type {
  CreateSalesOrderRequest, ReplaceDraftSalesOrderRequest,
  SalesOrderLineDraft
} from '../../../shared/contracts/sales/sales-orders'
import type { SalesActor } from './sales.permission-definitions'
import type { ResolvedSalesOrderLine } from './sales.policies'
import { draftSalesTotals, ensureDraftSalesOrder } from './sales.policies'
import { verifySalesScope, verifySalesCustomer,
  verifySalesWarehouse } from './sales.orders.eligibility'
import { resolveSalesOrderLine } from './sales.orders.pricing'
import { salesOrderRecord } from './sales.orders.data'
import { appendSalesDraftAudit, fingerprintSalesOrderLines } from './sales.orders.audit'

type Tx = Prisma.TransactionClient

function stable(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, entry]) => `${JSON.stringify(key)}:${stable(entry)}`).join(',')}}`
  throw new RpcFault('INVALID_PAYLOAD')
}

function signature(input: CreateSalesOrderRequest): string {
  return 'sales-order-create-v1:' + createHash('sha256')
    .update(stable(input), 'utf8').digest('hex')
}

export async function nextSalesOrderCode(tx: Tx, actor: SalesActor, legalEntityId: string, branchId: string): Promise<string> {
  const rows = await tx.$queryRaw<{ maxNumber: bigint | number | null }[]>`
    SELECT MAX(CAST(substr("orderCode", 4) AS INTEGER)) AS "maxNumber"
    FROM "SalesOrder"
    WHERE "tenantId" = ${actor.tenantId} AND "legalEntityId" = ${legalEntityId}
      AND "branchId" = ${branchId} AND "orderCode" GLOB 'SO-[0-9]*'
      AND length("orderCode") BETWEEN 4 AND 9
      AND substr("orderCode", 4) NOT GLOB '*[^0-9]*'
  `
  if (rows.length !== 1) throw new RpcFault('CONFLICT')
  const raw = rows[0].maxNumber
  if (raw !== null && typeof raw !== 'bigint' && (typeof raw !== 'number' || !Number.isSafeInteger(raw)))
    throw new RpcFault('CONFLICT')
  const previous = raw === null ? 0n : BigInt(raw)
  if (previous < 0n || previous >= 999999n) throw new RpcFault('CONFLICT')
  return `SO-${(previous + 1n).toString().padStart(6, '0')}`
}

async function resolveLines(
  tx: Tx, actor: SalesActor,
  legalEntityId: string, lines: readonly SalesOrderLineDraft[], at: Date
): Promise<readonly ResolvedSalesOrderLine[]> {
  const result: ResolvedSalesOrderLine[] = []
  for (const line of lines) {
    result.push(await resolveSalesOrderLine(tx, actor, line, legalEntityId, at))
  }
  return result
}

async function writeLines(
  tx: Tx, actor: SalesActor, scope: {
    legalEntityId: string; branchId: string; orderId: string
  }, lines: readonly ResolvedSalesOrderLine[], allowPartialDelivery: boolean
): Promise<void> {
  for (const [index, row] of lines.entries()) {
    const v = row.input
    await tx.salesOrderLine.create({ data: {
      tenantId: actor.tenantId, legalEntityId: scope.legalEntityId,
      branchId: scope.branchId, salesOrderId: scope.orderId,
      lineKey: v.lineKey, lineNumber: index + 1, status: 'DRAFT',
      productId: v.productId, productVariantId: v.productVariantId,
      unitId: v.unitId, unitOwnerKey: row.unitOwnerKey,
      currencyCode: v.currencyCode,
      productCodeSnapshot: row.productCode, productNameSnapshot: row.productName,
      variantKeySnapshot: row.variantKey,
      variantNameSnapshot: row.variantName,
      unitCodeSnapshot: row.unitCode, unitNameSnapshot: row.unitName,
      isStockItem: true, requiresStockReservation: true,
      requiresDelivery: true, allowPartialDelivery, allowBackorder: false,
      quantityScale: v.quantityScale, baseQuantityScale: v.baseQuantityScale,
      orderedQuantityScaled: BigInt(v.orderedQuantityScaled),
      orderedBaseQuantityScaled: row.orderedBaseQuantityScaled,
      conversionNumerator: BigInt(v.conversionNumerator),
      conversionDenominator: BigInt(v.conversionDenominator),
      unitPriceScaled: row.unitPriceScaled, unitPriceScale: row.unitPriceScale,
      grossAmountMinor: row.grossAmountMinor,
      discountMinor: 0n, taxableAmountMinor: row.grossAmountMinor,
      taxMinor: 0n, lineTotalMinor: row.grossAmountMinor,
      taxIncluded: false,
      priceSourceReference: 'pricing.price-list.v1',
      priceListItemIdSnapshot: row.priceListItemId,
      requiresLotTracking: row.requiresLotTracking,
      requiresSerialTracking: row.requiresSerialTracking,
      requiresExpiryCheck: row.requiresExpiryCheck,
      createdById: actor.userId, updatedById: actor.userId,
      originDeviceId: actor.deviceId
    } })
  }
}

async function loadOrder(
  tx: Tx, actor: SalesActor, legalEntityId: string,
  branchId: string, orderId: string
) {
  const row = await tx.salesOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId, branchId, id: orderId
  }, include: { lines: true } })
  if (!row) throw new RpcFault('CONFLICT')
  return row
}

export async function createSalesDraft(
  tx: Tx, actor: SalesActor,
  input: CreateSalesOrderRequest, sensitiveRead: boolean
) {
  await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
  const sourceSignature = signature(input)
  const existing = await tx.salesOrder.findFirst({ where: {
    tenantId: actor.tenantId, branchId: input.branchId,
    idempotencyKey: input.idempotencyKey
  }, include: { lines: true } })
  if (existing) {
    if (existing.legalEntityId !== input.legalEntityId ||
      existing.sourceKey !== sourceSignature || existing.status !== 'DRAFT' ||
      existing.version !== 1) throw new RpcFault('CONFLICT')
    await verifySalesCustomer(tx, actor, existing.customerPartyId, sensitiveRead)
    return salesOrderRecord(existing)
  }
  const customer = await verifySalesCustomer(tx, actor, input.customerPartyId, sensitiveRead)
  await verifySalesWarehouse(tx, actor, input.legalEntityId,
    input.branchId, input.fulfillmentWarehouseId)
  const now = new Date()
  const priced = await resolveLines(tx, actor, input.legalEntityId, input.lines, now)
  const totals = draftSalesTotals(priced)
  const created = await tx.salesOrder.create({ data: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, customerPartyId: input.customerPartyId,
    fulfillmentWarehouseId: input.fulfillmentWarehouseId,
    orderCode: await nextSalesOrderCode(tx, actor, input.legalEntityId, input.branchId), status: 'DRAFT', source: 'MANUAL',
    fulfillmentPolicy: 'RESERVE_BEFORE_DELIVERY',
    customerCodeSnapshot: customer.code,
    customerNameSnapshot: customer.displayName,
    orderDate: input.orderDate ? new Date(input.orderDate) : now,
    requestedDeliveryAt: input.requestedDeliveryAt ? new Date(input.requestedDeliveryAt) : null,
    description: input.description ?? null,
    allowPartialDelivery: input.allowPartialDelivery ?? true,
    allowPartialInvoicing: true, allowBackorder: false,
    allowPriceOverride: false, isTaxIncluded: false,
    requiresApproval: true, requiresCreditCheck: true,
    expectedLineCount: priced.length,
    taxSummarySnapshot: { calculationStatus: 'PENDING',
      finalTaxDetermined: false },
    currencyTotalsSnapshot: totals.map((total) => ({ ...total })),
    idempotencyKey: input.idempotencyKey, sourceKey: sourceSignature,
    createdById: actor.userId, updatedById: actor.userId,
    originDeviceId: actor.deviceId
  } })
  await writeLines(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    orderId: created.id
  }, priced, input.allowPartialDelivery ?? true)
  const result = await loadOrder(tx, actor, input.legalEntityId,
    input.branchId, created.id)
  await appendSalesDraftAudit(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    actionCode: 'SALES_ORDER_CREATE_DRAFT',
    before: null,
    after: { id: created.id, status: result.status,
      version: result.version, expectedLineCount: result.expectedLineCount },
    beforeDigest: null, afterDigest: fingerprintSalesOrderLines(result.lines)
  })
  return salesOrderRecord(result)
}

export async function replaceSalesDraft(
  tx: Tx, actor: SalesActor,
  input: ReplaceDraftSalesOrderRequest, sensitiveRead: boolean
) {
  await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
  const before = await loadOrder(tx, actor, input.legalEntityId,
    input.branchId, input.orderId)
  ensureDraftSalesOrder(before.status, before.version, input.version)
  if (before.lines.length !== before.expectedLineCount ||
    before.deliveryNoteCount !== 0 || before.invoiceCount !== 0 ||
    before.confirmedLineCount !== 0 || before.reservedLineCount !== 0 ||
    before.deliveredLineCount !== 0 || before.invoicedLineCount !== 0 ||
    before.lines.some((line) => line.status !== 'DRAFT' ||
      line.reservedQuantityScaled !== 0n || line.allocatedQuantityScaled !== 0n ||
      line.deliveredQuantityScaled !== 0n || line.invoicedQuantityScaled !== 0n ||
      line.cancelledQuantityScaled !== 0n || line.returnedQuantityScaled !== 0n)) {
    throw new RpcFault('CONFLICT')
  }
  const customer = await verifySalesCustomer(tx, actor, input.customerPartyId, sensitiveRead)
  await verifySalesWarehouse(tx, actor, input.legalEntityId,
    input.branchId, input.fulfillmentWarehouseId)
  const priced = await resolveLines(tx, actor, input.legalEntityId,
    input.lines, new Date())
  const totals = draftSalesTotals(priced)
  const changed = await tx.salesOrder.updateMany({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: input.orderId,
    status: 'DRAFT', version: input.version,
    deliveryNoteCount: 0, invoiceCount: 0, confirmedLineCount: 0,
    reservedLineCount: 0, deliveredLineCount: 0, invoicedLineCount: 0
  }, data: {
    customerPartyId: input.customerPartyId,
    customerCodeSnapshot: customer.code,
    customerNameSnapshot: customer.displayName,
    fulfillmentWarehouseId: input.fulfillmentWarehouseId,
    ...(input.orderDate ? { orderDate: new Date(input.orderDate) } : {}),
    requestedDeliveryAt: input.requestedDeliveryAt ? new Date(input.requestedDeliveryAt) : null,
    description: input.description ?? null,
    allowPartialDelivery: input.allowPartialDelivery ?? true,
    expectedLineCount: priced.length,
    taxSummarySnapshot: { calculationStatus: 'PENDING', finalTaxDetermined: false },
    currencyTotalsSnapshot: totals.map((total) => ({ ...total })),
    updatedById: actor.userId,
    version: { increment: 1 }
  } })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  await tx.salesOrderLine.deleteMany({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, salesOrderId: input.orderId,
    status: 'DRAFT'
  } })
  await writeLines(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    orderId: input.orderId
  }, priced, input.allowPartialDelivery ?? true)
  const result = await loadOrder(tx, actor, input.legalEntityId,
    input.branchId, input.orderId)
  await appendSalesDraftAudit(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    actionCode: 'SALES_ORDER_REPLACE_DRAFT',
    before: { id: before.id, status: before.status,
      version: before.version, expectedLineCount: before.expectedLineCount },
    after: { id: result.id, status: result.status,
      version: result.version, expectedLineCount: result.expectedLineCount },
    beforeDigest: fingerprintSalesOrderLines(before.lines),
    afterDigest: fingerprintSalesOrderLines(result.lines)
  })
  return salesOrderRecord(result)
}
