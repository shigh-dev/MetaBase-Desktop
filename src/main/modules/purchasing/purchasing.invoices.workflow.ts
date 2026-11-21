// src\main\modules\purchasing\purchasing.invoices.workflow.ts
import { createHash } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { CreatePurchaseInvoiceFromReceiptRequest } from
  '../../../shared/contracts/purchase-invoices'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier } from
  './purchasing.orders.eligibility'
import { verifyPostedReceiptForInvoice } from './purchasing.invoices.eligibility'
import { calculatePurchaseInvoiceTotals } from './purchasing.invoices.totals'
import { appendPurchaseInvoiceDraftAudit } from './purchasing.invoices.audit'
import { purchaseInvoiceRecord } from './purchasing.invoices.data'

export async function createPurchaseInvoiceFromPostedReceipt(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  request: CreatePurchaseInvoiceFromReceiptRequest,
  sensitiveRead: boolean
) {
  await verifyPurchaseOrderScope(tx, actor, request.legalEntityId, request.branchId)
  const signature = createHash('sha256')
    .update(JSON.stringify(request), 'utf8').digest('hex')
  const existing = await tx.purchaseInvoice.findFirst({ where: {
    tenantId: actor.tenantId, branchId: request.branchId,
    idempotencyKey: request.idempotencyKey
  }, include: { lines: true } })
  if (existing) {
    if (existing.legalEntityId !== request.legalEntityId ||
      existing.source !== 'GOODS_RECEIPT' ||
      existing.sourceEventId !== request.goodsReceiptId ||
      existing.sourceKey !== signature || existing.status !== 'DRAFT' ||
      existing.invoiceCode !== request.invoiceCode || existing.version !== 1) {
      throw new RpcFault('CONFLICT')
    }
    await verifyPurchaseSupplier(tx, actor, existing.supplierPartyId, sensitiveRead)
    return purchaseInvoiceRecord(existing)
  }
  const { receipt, order, supplierName, lines } = await verifyPostedReceiptForInvoice(
    tx, actor, request, sensitiveRead
  )
  const totals = calculatePurchaseInvoiceTotals(lines.map(({ receiptLine, orderLine, amountMinor }) => ({
    currencyCode: receiptLine.currencyCode,
    quantityScaled: receiptLine.acceptedQuantityScaled,
    quantityScale: receiptLine.quantityScale,
    unitPriceScaled: orderLine.unitPriceScaled,
    unitPriceScale: orderLine.unitPriceScale,
    grossMinor: amountMinor, taxMinor: 0n, discountMinor: 0n,
    lineTotalMinor: amountMinor
  })))
  const now = new Date()
  const created = await tx.purchaseInvoice.create({ data: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, supplierPartyId: order.supplierPartyId,
    purchaseOrderId: order.id, invoiceCode: request.invoiceCode,
    supplierInvoiceNumber: request.supplierInvoiceNumber ?? null,
    supplierInvoiceDate: request.supplierInvoiceDate
      ? new Date(request.supplierInvoiceDate) : null,
    status: 'DRAFT', source: 'GOODS_RECEIPT',
    description: request.description ?? null,
    supplierNameSnapshot: supplierName,
    currencyTotalsSnapshot: totals.map((item) => ({ ...item })),
    taxSummarySnapshot: Prisma.DbNull,
    invoiceDate: now,
    requiresApproval: true, allowPartialPayment: true,
    allowPartialReceiving: order.allowPartialDelivery,
    isTaxIncluded: false, isSystemGenerated: false,
    expectedLineCount: lines.length, postedLineCount: 0,
    sourceEventId: receipt.id, sourceKey: signature,
    idempotencyKey: request.idempotencyKey,
    createdById: actor.userId, updatedById: actor.userId,
    originDeviceId: actor.deviceId
  } })
  for (const [index, { receiptLine, orderLine, amountMinor }] of lines.entries()) {
    await tx.purchaseInvoiceLine.create({ data: {
      tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
      branchId: request.branchId, purchaseInvoiceId: created.id,
      purchaseOrderId: order.id, purchaseOrderLineId: orderLine.id,
      warehouseId: receipt.warehouseId,
      goodsReceiptId: receipt.id, goodsReceiptLineId: receiptLine.id,
      productId: receiptLine.productId,
      productVariantId: receiptLine.productVariantId,
      unitId: receiptLine.unitId, unitOwnerKey: receiptLine.unitOwnerKey,
      currencyCode: receiptLine.currencyCode,
      lineKey: receiptLine.lineKey, lineNumber: index + 1,
      status: 'DRAFT', productCodeSnapshot: receiptLine.productCodeSnapshot,
      productNameSnapshot: receiptLine.productNameSnapshot,
      variantKeySnapshot: receiptLine.variantKeySnapshot,
      variantNameSnapshot: receiptLine.variantNameSnapshot,
      unitCodeSnapshot: receiptLine.unitCodeSnapshot,
      unitNameSnapshot: receiptLine.unitNameSnapshot,
      isStockItem: true, requiresStockMovement: false,
      isTaxIncluded: false,
      quantityScale: receiptLine.quantityScale,
      baseQuantityScale: receiptLine.baseQuantityScale,
      invoicedQuantityScaled: receiptLine.acceptedQuantityScaled,
      invoicedBaseQuantityScaled: receiptLine.acceptedBaseQuantityScaled,
      receivedQuantityScaled: receiptLine.acceptedQuantityScaled,
      conversionNumerator: receiptLine.conversionNumerator,
      conversionDenominator: receiptLine.conversionDenominator,
      unitPriceScaled: orderLine.unitPriceScaled,
      unitPriceScale: orderLine.unitPriceScale,
      grossAmountMinor: amountMinor, discountMinor: 0n,
      taxableAmountMinor: amountMinor, taxMinor: 0n,
      lineTotalMinor: amountMinor,
      sourceLineReference: receiptLine.lineKey,
      createdById: actor.userId, updatedById: actor.userId,
      originDeviceId: actor.deviceId
    } })
  }
  const row = await tx.purchaseInvoice.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, id: created.id
  }, include: { lines: true } })
  if (!row || row.lines.length !== lines.length) throw new RpcFault('CONFLICT')
  await appendPurchaseInvoiceDraftAudit(tx, actor, {
    legalEntityId: request.legalEntityId, branchId: request.branchId,
    invoiceId: created.id, sourceReceiptId: receipt.id,
    invoiceLineCount: lines.length,
    totalsDigest: createHash('sha256').update(JSON.stringify(totals), 'utf8').digest('hex')
  })
  return purchaseInvoiceRecord(row)
}
