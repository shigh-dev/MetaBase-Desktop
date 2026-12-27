// src/main/modules/sales/sales.invoices.draft.workflow.ts
import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { SalesActor } from './sales.permission-definitions'
import type { CreateSalesInvoiceDraftRequest, SalesInvoiceRecord } from
  '../../../shared/contracts/sales/sales-invoices/sales-invoices'
import { salesInvoiceRecord } from './sales.invoices.data'
import { sumSalesInvoiceCurrencies } from './sales.invoices.tax'
import { resolvePostedInvoiceSource } from './sales.invoices.eligibility'
import { appendSalesInvoiceDraftAudit } from './sales.invoices.audit'
import { verifySalesScope, verifySalesCustomer } from './sales.orders.eligibility'

type Tx = Prisma.TransactionClient

export async function nextSalesInvoiceCode(tx: Tx, actor: SalesActor, legalEntityId: string, branchId: string): Promise<string> {
  const rows = await tx.$queryRaw<{ maxNumber: bigint | number | null }[]>`
    SELECT MAX(CAST(substr("invoiceCode", 4) AS INTEGER)) AS "maxNumber"
    FROM "SalesInvoice"
    WHERE "tenantId" = ${actor.tenantId} AND "legalEntityId" = ${legalEntityId}
      AND "branchId" = ${branchId} AND "invoiceCode" GLOB 'SI-[0-9]*'
      AND length("invoiceCode") BETWEEN 4 AND 9
      AND substr("invoiceCode", 4) NOT GLOB '*[^0-9]*'
  `
  if (rows.length !== 1) throw new RpcFault('CONFLICT')
  const raw = rows[0].maxNumber
  if (raw !== null && typeof raw !== 'bigint' && (typeof raw !== 'number' || !Number.isSafeInteger(raw))) throw new RpcFault('CONFLICT')
  const previous = raw === null ? 0n : BigInt(raw)
  if (previous < 0n || previous >= 999999n) throw new RpcFault('CONFLICT')
  return `SI-${(previous + 1n).toString().padStart(6, '0')}`
}

export async function createSalesInvoiceDraft(
  tx: Tx, actor: SalesActor, input: CreateSalesInvoiceDraftRequest,
  sensitiveRead: boolean, additionalDeliveryIds: readonly string[] = []
): Promise<SalesInvoiceRecord> {
  await verifySalesScope(tx, actor, input.legalEntityId, input.branchId)
  const deliveryIds=[input.deliveryId,...additionalDeliveryIds]
  if(deliveryIds.length>100||new Set(deliveryIds).size!==deliveryIds.length)throw new RpcFault('INVALID_REQUEST')
  const sourceKey = createHash('sha256').update(JSON.stringify({
    deliveryId: input.deliveryId, mode: 'AUTO_INVOICE_V1', ...(additionalDeliveryIds.length?{deliveryIds}:{}), ...(input.labor ? { labor: { currencyCode: input.labor.currencyCode, amountMinor: input.labor.amountMinor } } : {})
  })).digest('hex')
  const earlier = await tx.salesInvoice.findFirst({ where: {
    tenantId: actor.tenantId,
    branchId: input.branchId, idempotencyKey: input.idempotencyKey
  }, include: { lines: true, currencyTotals: true } })
  if (earlier) {
    const legacyKey = createHash('sha256').update(JSON.stringify({
      deliveryId: input.deliveryId, invoiceCode: earlier.invoiceCode
    })).digest('hex')
    const sameRequest = earlier.sourceKey === sourceKey || (!input.labor && earlier.sourceKey === legacyKey &&
      (input.invoiceCode === undefined || input.invoiceCode === earlier.invoiceCode))
    if (!sameRequest || earlier.currencyTotals.some(row => row.laborFeeMinor !== (input.labor?.currencyCode === row.currencyCode ? BigInt(input.labor.amountMinor) : 0n)) || earlier.legalEntityId !== input.legalEntityId || earlier.source !== 'DELIVERY_NOTE' ||
      earlier.deliveryNoteId !== input.deliveryId) throw new RpcFault('CONFLICT')
    if (!earlier.customerPartyId) throw new RpcFault('CONFLICT')
    await verifySalesCustomer(tx, actor, earlier.customerPartyId, sensitiveRead)
    return salesInvoiceRecord(earlier)
  }
  const parts: Awaited<ReturnType<typeof resolvePostedInvoiceSource>>[]=[]
  for(const deliveryId of deliveryIds)parts.push(await resolvePostedInvoiceSource(tx, actor, {...input,deliveryId,labor:undefined}, sensitiveRead))
  const {note,order,customer}=parts[0]
  const lines=parts.flatMap(part=>part.lines)
  if(parts.some(part=>part.order.id!==order.id||part.note.customerPartyId!==note.customerPartyId)||lines.length>100||new Set(lines.map(line=>line.delivery.lineKey)).size!==lines.length)throw new RpcFault('CONFLICT')
  const totals=sumSalesInvoiceCurrencies(lines,input.labor)
  const invoice = await tx.salesInvoice.create({ data: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, customerPartyId: note.customerPartyId,
    salesOrderId: order.id, deliveryNoteId: note.id,
    invoiceCode: await nextSalesInvoiceCode(tx, actor, input.legalEntityId, input.branchId), status: 'DRAFT', source: 'DELIVERY_NOTE',
    type: 'OTHER', customerCodeSnapshot: customer.code,
    customerNameSnapshot: customer.displayName,
    requiresApproval: true, requiresCreditCheck: true,
    creditCheckPassed: null, isTaxIncluded: false,
    isSystemGenerated: true, expectedLineCount: lines.length,
    currencyTotalCount: totals.length, currencyTotalsSchemaVersion: 1,
    sourceKey, idempotencyKey: input.idempotencyKey,
    taxSummarySnapshot: { calculationStatus: 'SOURCE_VERIFIED_INVOICE_PENDING',
      finalTaxDetermined: false, sourceOrderTaxFinal: true, sourceOrderId: order.id,
      sourceDeliveryId: note.id, ...(additionalDeliveryIds.length?{sourceDeliveryIds:deliveryIds}:{}), sourceOrderVersion: order.version },
    currencyTotalsSnapshot: totals.map((item) => ({
      currencyCode: item.currencyCode, grossAmountMinor: item.gross.toString(),
      discountMinor: item.discount.toString(),
      taxableAmountMinor: item.taxable.toString(),
      taxAmountMinor: item.tax.toString(),
      totalAmountMinor: item.total.toString(), lineCount: item.count,
      ...(item.labor > 0n ? { laborFeeMinor: item.labor.toString() } : {}),
      isFinalized: false
    })),
    createdById: actor.userId, updatedById: actor.userId,
    originDeviceId: actor.deviceId
  }, select: { id: true } })
  for (const [index, line] of lines.entries()) {
    const { source, delivery } = line
    await tx.salesInvoiceLine.create({ data: {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, salesInvoiceId: invoice.id,
      salesOrderId: order.id, salesOrderLineId: source.id,
      deliveryNoteId: delivery.deliveryNoteId, deliveryNoteLineId: delivery.id,
      warehouseId: delivery.warehouseId,
      productId: source.productId, productVariantId: source.productVariantId,
      unitId: source.unitId, unitOwnerKey: source.unitOwnerKey,
      currencyCode: source.currencyCode, lineKey: delivery.lineKey,
      lineNumber: index + 1, status: 'DRAFT',
      productCodeSnapshot: source.productCodeSnapshot,
      productNameSnapshot: source.productNameSnapshot,
      variantKeySnapshot: source.variantKeySnapshot,
      variantNameSnapshot: source.variantNameSnapshot,
      unitCodeSnapshot: source.unitCodeSnapshot,
      unitNameSnapshot: source.unitNameSnapshot,
      description: source.description,
      isStockItem: source.isStockItem,
      requiresStockMovement: false, isTaxIncluded: false,
      quantityScale: source.quantityScale,
      baseQuantityScale: source.baseQuantityScale,
      invoicedQuantityScaled: delivery.postedQuantityScaled,
      invoicedBaseQuantityScaled: delivery.postedBaseQuantityScaled,
      deliveredQuantityScaled: delivery.postedQuantityScaled,
      conversionNumerator: source.conversionNumerator,
      conversionDenominator: source.conversionDenominator,
      unitPriceScaled: source.unitPriceScaled, unitPriceScale: source.unitPriceScale,
      grossAmountMinor: line.gross, discountMinor: line.discount,
      taxableAmountMinor: line.taxable, taxMinor: line.tax,
      lineTotalMinor: line.total,
      taxCategoryCodeSnapshot: source.taxCategoryCodeSnapshot,
      taxRuleCodeSnapshot: source.taxRuleCodeSnapshot,
      taxRateNumeratorSnapshot: source.taxRateNumeratorSnapshot,
      taxRateDenominatorSnapshot: source.taxRateDenominatorSnapshot,
      priceSourceReference: source.priceSourceReference,
      priceListItemIdSnapshot: source.priceListItemIdSnapshot,
      priceListIdSnapshot:source.priceListIdSnapshot,priceSelectionMode:source.priceSelectionMode,
      requiresLotTracking: false, requiresSerialTracking: false,
      requiresExpiryCheck: false, createdById: actor.userId,
      updatedById: actor.userId, originDeviceId: actor.deviceId
    } })
  }
  for (const row of totals) {
    await tx.salesInvoiceCurrencyTotal.create({ data: {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, salesInvoiceId: invoice.id,
      currencyCode: row.currencyCode, lineCount: row.count,
      grossAmountMinor: row.gross, lineDiscountMinor: row.discount,
      totalDiscountMinor: row.discount,
      taxableAmountMinor: row.taxable, taxAmountMinor: row.tax,
      totalAmountMinor: row.total, laborFeeMinor: row.labor, isFinalized: false,
      calculationVersion: 1, snapshotVersion: 1
    } })
  }
  const changed = await tx.salesOrder.updateMany({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: order.id, version: order.version,
    invoiceCount: order.invoiceCount, status: order.status
  }, data: { invoiceCount: { increment: 1 },
    updatedById: actor.userId, version: { increment: 1 } } })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  const totalsDigest = createHash('sha256').update(JSON.stringify(
    totals.map((row) => [row.currencyCode, row.count,
      row.gross.toString(), row.tax.toString(), row.total.toString(), ...(row.labor > 0n ? [row.labor.toString()] : [])])
  )).digest('hex')
  await appendSalesInvoiceDraftAudit(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    invoiceId: invoice.id, deliveryId: note.id, orderId: order.id,
    lineCount: lines.length, totalsDigest
  })
  const saved = await tx.salesInvoice.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: invoice.id
  }, include: { lines: true, currencyTotals: true } })
  if (!saved) throw new RpcFault('CONFLICT')
  return salesInvoiceRecord(saved)
}
