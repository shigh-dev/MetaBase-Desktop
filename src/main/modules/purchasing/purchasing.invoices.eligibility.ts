// src/main/modules/purchasing/purchasing.invoices.eligibility.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { convertInventoryQuantityExact, isPurchaseCurrency } from
  '../../../shared/contracts/purchasing-validation'
import type { CreatePurchaseInvoiceFromReceiptRequest } from
  '../../../shared/contracts/purchase-invoices'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier } from
  './purchasing.orders.eligibility'
import { invoiceAmountForQuantity } from './purchasing.invoices.totals'

type Tx = Prisma.TransactionClient
type PostedReceipt = Prisma.GoodsReceiptGetPayload<{ include: { lines: true } }>
type ApprovedOrder = Prisma.PurchaseOrderGetPayload<{ include: { lines: true } }>
type ReceiptLine = PostedReceipt['lines'][number]
type OrderLine = ApprovedOrder['lines'][number]

export interface InvoiceSourceLine {
  readonly receiptLine: ReceiptLine
  readonly orderLine: OrderLine
  readonly amountMinor: bigint
}

export interface EligibleInvoiceSource {
  readonly receipt: PostedReceipt
  readonly order: ApprovedOrder
  readonly supplierName: string
  readonly lines: readonly InvoiceSourceLine[]
}

export async function verifyPostedReceiptForInvoice(
  tx: Tx, actor: PurchasingActor,
  request: CreatePurchaseInvoiceFromReceiptRequest,
  sensitiveRead: boolean
): Promise<EligibleInvoiceSource> {
  await verifyPurchaseOrderScope(tx, actor, request.legalEntityId, request.branchId)
  const receipt = await tx.goodsReceipt.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, id: request.goodsReceiptId
  }, include: { lines: true } })
  if (!receipt || receipt.status !== 'POSTED' ||
    receipt.source !== 'PURCHASE_ORDER' || !receipt.purchaseOrderId ||
    !receipt.supplierPartyId || !receipt.approvalReference ||
    !receipt.approvedAt || !receipt.postedAt || !receipt.postedById ||
    receipt.sourceEventId !== receipt.id ||
    !receipt.requiresApproval || !receipt.requiresInspection ||
    receipt.lines.length < 1 || receipt.lines.length > 100 ||
    receipt.expectedLineCount !== receipt.lines.length ||
    receipt.postedLineCount !== receipt.lines.length ||
    receipt.rejectedLineCount !== 0) throw new RpcFault('INVALID_REQUEST')
  const order = await tx.purchaseOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, id: receipt.purchaseOrderId,
    supplierPartyId: receipt.supplierPartyId
  }, include: { lines: true } })
  if (!order || !['PARTIALLY_RECEIVED', 'RECEIVED'].includes(order.status) ||
    !order.approvalReference || !order.approvedAt || !order.requireApproval ||
    order.allowOverReceiving || order.allowDirectInvoicing ||
    order.expectedLineCount !== order.lines.length) throw new RpcFault('INVALID_REQUEST')
  await verifyPurchaseSupplier(tx, actor, order.supplierPartyId, sensitiveRead)
  const supplier = await tx.party.findFirst({ where: {
    tenantId: actor.tenantId, id: order.supplierPartyId,
    status: 'ACTIVE', mergedIntoPartyId: null
  }, select: { displayName: true } })
  if (!supplier || !supplier.displayName.trim()) throw new RpcFault('INVALID_REQUEST')
  const existing = await tx.purchaseInvoiceLine.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, goodsReceiptId: receipt.id,
    invoice: { is: { status: { notIn: ['CANCELLED', 'VOIDED'] } } }
  }, select: { id: true } })
  if (existing) throw new RpcFault('CONFLICT')
  const codes = [...new Set(receipt.lines.map(line => line.currencyCode))]
  const [currencies, accounts] = await Promise.all([
    tx.currency.findMany({ where: { code: { in: codes }, status: 'ACTIVE' }, select: { code: true, minorUnits: true } }),
    tx.partyAccount.findMany({ where: { tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
      partyId: order.supplierPartyId, currencyCode: { in: codes }, accountType: 'PAYABLE', status: 'ACTIVE' },
      select: { currencyCode: true }, take: 201 })
  ])
  if (accounts.length > 200) throw new RpcFault('CONFLICT')
  const currencyMap = new Map(currencies.map(row => [row.code, row]))
  const payableCurrencies = new Set(accounts.map(row => row.currencyCode))
  const orderLines = new Map(order.lines.map((row) => [row.id, row]))
  const seenLines = new Set<string>()
  const lines: InvoiceSourceLine[] = []
  for (const source of receipt.lines) {
    const orderLine = source.purchaseOrderLineId
      ? orderLines.get(source.purchaseOrderLineId) : undefined
    if (!orderLine || (orderLine.warehouseId??order.receivingWarehouseId)!==receipt.warehouseId || source.warehouseId!==receipt.warehouseId || !source.purchaseOrderLineId ||
      seenLines.has(source.purchaseOrderLineId) ||
      source.purchaseOrderId !== order.id ||
      source.status !== 'POSTED' || source.condition !== 'GOOD' ||
      !source.postedAt || !source.approvedAt || !source.qualityInspectionPassed ||
      !source.qualityInspectionReference ||
      source.acceptedQuantityScaled <= 0n || source.acceptedBaseQuantityScaled <= 0n ||
      source.acceptedQuantityScaled !== source.physicallyReceivedQuantityScaled ||
      source.acceptedBaseQuantityScaled !== source.physicallyReceivedBaseQuantityScaled ||
      source.damagedQuantityScaled !== 0n || source.rejectedQuantityScaled !== 0n ||
      source.quarantinedQuantityScaled !== 0n ||
      source.taxMinor !== 0n || source.discountMinor !== 0n ||
      source.requiresLotTracking || source.requiresSerialTracking ||
      orderLine.requiresExpiryDate ||
      source.productId !== orderLine.productId ||
      source.productVariantId !== orderLine.productVariantId ||
      source.unitId !== orderLine.unitId ||
      source.unitOwnerKey !== orderLine.unitOwnerKey ||
      source.currencyCode !== orderLine.currencyCode ||
      source.quantityScale !== orderLine.quantityScale ||
      source.baseQuantityScale !== orderLine.baseQuantityScale ||
      source.conversionNumerator !== orderLine.conversionNumerator ||
      source.conversionDenominator !== orderLine.conversionDenominator ||
      orderLine.taxMinor !== 0n || orderLine.discountMinor !== 0n ||
      orderLine.taxIncluded || !isPurchaseCurrency(source.currencyCode) ||
      orderLine.unitPriceScaled < 0n || !orderLine.approvedAt ||
      orderLine.status !== 'PARTIALLY_RECEIVED' && orderLine.status !== 'RECEIVED') {
      throw new RpcFault('INVALID_REQUEST')
    }
    const base = convertInventoryQuantityExact({
      quantityScaled: source.acceptedQuantityScaled.toString(),
      quantityScale: source.quantityScale, baseQuantityScale: source.baseQuantityScale,
      numerator: source.conversionNumerator.toString(),
      denominator: source.conversionDenominator.toString()
    })
    if (base !== source.acceptedBaseQuantityScaled.toString()) {
      throw new RpcFault('INVALID_REQUEST')
    }
    const currency = currencyMap.get(source.currencyCode)
    if (!currency || !payableCurrencies.has(source.currencyCode) || currency.minorUnits < 0 ||
      currency.minorUnits > 6) throw new RpcFault('INVALID_REQUEST')
    const amountMinor = invoiceAmountForQuantity({
      quantityScaled: source.acceptedQuantityScaled, quantityScale: source.quantityScale,
      unitPriceScaled: orderLine.unitPriceScaled,
      unitPriceScale: orderLine.unitPriceScale,
      currencyMinorUnits: currency.minorUnits
    })
    seenLines.add(source.purchaseOrderLineId)
    lines.push({ receiptLine: source, orderLine, amountMinor })
  }
  return { receipt, order, supplierName: supplier.displayName, lines }
}
