// src/main/modules/sales/sales.orders.lifecycle.workflow.ts
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { CancelDraftSalesOrderRequest, ConfirmLocalSalesOrderRequest, LocalSalesConfirmationBlocker } from
  '../../../shared/contracts/sales/sales-orders/sales-order-lifecycle'
import type { SalesActor } from './sales.permission-definitions'
import { fingerprintSalesOrderLines } from './sales.orders.audit'
import { salesOrderSummary } from './sales.orders.data'
import { salesOrderSummarySelect } from './sales.orders.data'
import { inspectSalesOrderLifecycle } from './sales.orders.lifecycle.eligibility'
import { salesOrderApprovalEvidence, localSalesOwnerBlocker, localSalesOrderDigest } from './sales.orders.lifecycle.approval'
import { verifySalesScope, verifySalesCustomer, verifySalesWarehouse } from './sales.orders.eligibility'
import { resolveSalesOrderLine } from './sales.orders.pricing'
import { salesOrderRecord, readOrderPriceLists } from './sales.orders.data'
import { isSalesCurrency } from '../../../shared/contracts/sales/sales-validation'
import { calculateTaxInTransaction } from '../tax/tax.calculator'
import { appendSalesLifecycleAudit } from './sales.orders.lifecycle.audit'

type Tx = Prisma.TransactionClient

export async function cancelSalesOrderDraft(
  tx: Tx, actor: SalesActor, input: CancelDraftSalesOrderRequest, sensitiveRead: boolean
) {
  const order = await tx.salesOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: input.orderId
  }, include: { lines: true } })
  if (!order || order.version !== input.version || order.status !== 'DRAFT') {
    throw new RpcFault('CONFLICT')
  }
  const readiness = await inspectSalesOrderLifecycle(tx, actor, order, sensitiveRead)
  if (!readiness.canCancelDraft || order.submittedAt || order.approvedAt || order.confirmedAt ||
    order.cancelledAt || order.closedAt ||
    order.lines.some((line) => line.status !== 'DRAFT' ||
      line.cancelledQuantityScaled !== 0n || line.deliveredQuantityScaled !== 0n ||
      line.invoicedQuantityScaled !== 0n || line.reservedQuantityScaled !== 0n ||
      line.allocatedQuantityScaled !== 0n)) throw new RpcFault('CONFLICT')
  const [activeHolds, activeAllocations, deliveryNotes, invoices] = await Promise.all([
    tx.stockReservation.count({ where: { tenantId: actor.tenantId, sourceType: 'SALES_ORDER',
      sourceDocumentId: order.id, status: { in: ['PENDING', 'ACTIVE', 'PARTIALLY_FULFILLED'] } } }),
    tx.stockAllocation.count({ where: { tenantId: actor.tenantId, sourceDocumentId: order.id,
      status: { in: ['PENDING', 'RESERVED', 'COMMITTED', 'PARTIALLY_FULFILLED'] } } }),
    tx.deliveryNote.count({ where: { tenantId: actor.tenantId, legalEntityId: order.legalEntityId,
      branchId: order.branchId, salesOrderId: order.id } }),
    tx.salesInvoice.count({ where: { tenantId: actor.tenantId, legalEntityId: order.legalEntityId,
      branchId: order.branchId, salesOrderId: order.id } })
  ])
  if (activeHolds !== 0 || activeAllocations !== 0 || deliveryNotes !== 0 ||
    invoices !== 0 || order.deliveryNoteCount !== 0 || order.invoiceCount !== 0) throw new RpcFault('CONFLICT')
  const fingerprint = fingerprintSalesOrderLines(order.lines)
  const now = new Date()
  const changed = await tx.salesOrder.updateMany({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: order.id, version: input.version, status: 'DRAFT',
    deliveryNoteCount: 0, invoiceCount: 0, reservedLineCount: 0
  }, data: { status: 'CANCELLED', cancelledAt: now, cancelledById: actor.userId,
    cancellationReasonCode: input.reasonCode,
    cancelledLineCount: order.lines.length,
    version: { increment: 1 }, updatedById: actor.userId } })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  for (const line of order.lines) {
    const result = await tx.salesOrderLine.updateMany({ where: {
      tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, salesOrderId: order.id,
      id: line.id, version: line.version, status: 'DRAFT'
    }, data: { status: 'CANCELLED', cancelledAt: now,
      cancelledQuantityScaled: line.orderedQuantityScaled,
      version: { increment: 1 }, updatedById: actor.userId } })
    if (result.count !== 1) throw new RpcFault('CONFLICT')
  }
  await appendSalesLifecycleAudit(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    orderId: order.id, beforeVersion: order.version, afterVersion: order.version + 1,
    beforeStatus: 'DRAFT', afterStatus: 'CANCELLED', linesDigest: fingerprint
  })
  const after = await tx.salesOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: order.id, version: input.version + 1,
    status: 'CANCELLED'
  }, select: salesOrderSummarySelect })
  if (!after) throw new RpcFault('CONFLICT')
  return salesOrderSummary(after)
}


type LocalOrder = Prisma.SalesOrderGetPayload<{ include: { lines: true } }>
type LocalPlan = { blocker: LocalSalesConfirmationBlocker } | { blocker: null; at: Date; currencyCode: string; grossMinor: bigint }

export async function planLocalSalesConfirmation(tx: Tx, actor: SalesActor, order: LocalOrder,
  sensitiveRead: boolean): Promise<LocalPlan> {
  const ownerBlocker = await localSalesOwnerBlocker(tx, actor, order.legalEntityId, order.branchId)
  if (ownerBlocker) return { blocker: ownerBlocker }
  await verifySalesScope(tx, actor, order.legalEntityId, order.branchId)
  await verifySalesCustomer(tx, actor, order.customerPartyId, sensitiveRead)
  const evidence = await salesOrderApprovalEvidence(tx, actor, order)
  const at = new Date()
  if (order.status !== 'DRAFT' || order.version >= 2_147_483_647 || evidence.hasActive || order.approvalReference ||
    order.submittedAt || order.approvedAt || order.confirmedAt || order.cancelledAt || order.closedAt ||
    order.rejectedAt || order.creditCheckPassed !== null || order.creditApprovalReference ||
    !order.fulfillmentWarehouseId || order.fulfillmentPolicy !== 'RESERVE_BEFORE_DELIVERY' ||
    order.allowBackorder || order.isTaxIncluded || !order.requiresApproval || !order.requiresCreditCheck ||
    order.lines.length < 1 || order.lines.length > 100 || order.lines.length !== order.expectedLineCount ||
    order.confirmedLineCount !== 0 || order.reservedLineCount !== 0 || order.deliveredLineCount !== 0 ||
    order.invoicedLineCount !== 0 || order.cancelledLineCount !== 0 || order.deliveryNoteCount !== 0 ||
    order.invoiceCount !== 0 || (order.expiresAt && order.expiresAt <= at) || order.lines.some(line =>
      line.status !== 'DRAFT' || line.version >= 2_147_483_647 || line.confirmedQuantityScaled !== null || line.confirmedBaseQuantityScaled !== null ||
      line.reservedQuantityScaled !== 0n || line.allocatedQuantityScaled !== 0n || line.deliveredQuantityScaled !== 0n ||
      line.invoicedQuantityScaled !== 0n || line.cancelledQuantityScaled !== 0n || line.returnedQuantityScaled !== 0n ||
      line.reservedBaseQuantityScaled !== 0n || line.deliveredBaseQuantityScaled !== 0n || line.invoicedBaseQuantityScaled !== 0n ||
      !line.isStockItem || !line.requiresDelivery || line.requiresLotTracking || line.requiresSerialTracking ||
      line.requiresExpiryCheck || line.preferredLotId || line.preferredSerialNumberId || line.taxIncluded ||
      line.discountMinor !== 0n || line.taxMinor !== 0n || line.grossAmountMinor <= 0n ||
      line.lineTotalMinor !== line.grossAmountMinor || line.taxableAmountMinor !== line.grossAmountMinor))
    return { blocker: 'LOCAL_ORDER_NOT_READY' }
  salesOrderRecord(order)
  const priceLists = await readOrderPriceLists(tx, order)
  for(const warehouseId of new Set(order.lines.map(line=>line.warehouseId??order.fulfillmentWarehouseId!))) {
    await verifySalesWarehouse(tx,actor,order.legalEntityId,order.branchId,warehouseId)
    if(!await tx.warehouse.findFirst({where:{tenantId:actor.tenantId,legalEntityId:order.legalEntityId,branchId:order.branchId,id:warehouseId,requireLocationTracking:false,requireBinTracking:false},select:{id:true}}))return {blocker:'LOCAL_ORDER_NOT_READY'}
  }
  await verifySalesWarehouse(tx, actor, order.legalEntityId, order.branchId, order.fulfillmentWarehouseId)
  const scope = { tenantId: actor.tenantId, legalEntityId: order.legalEntityId, branchId: order.branchId }
  const [notes, invoices, holds, allocations, warehouse, entity, terms, accounts] = await Promise.all([
    tx.deliveryNote.count({ where: { ...scope, salesOrderId: order.id } }),
    tx.salesInvoice.count({ where: { ...scope, salesOrderId: order.id } }),
    tx.stockReservation.count({ where: { tenantId: actor.tenantId, sourceType: 'SALES_ORDER', sourceDocumentId: order.id } }),
    tx.stockAllocation.count({ where: { tenantId: actor.tenantId, sourceDocumentId: order.id } }),
    tx.warehouse.findFirst({ where: { ...scope, id: order.fulfillmentWarehouseId },
      select: { requireLocationTracking: true, requireBinTracking: true } }),
    tx.legalEntity.findFirst({ where: { tenantId: actor.tenantId, id: order.legalEntityId }, select: { countryCode: true } }),
    tx.partyCreditTerm.count({ where: { tenantId: actor.tenantId, legalEntityId: order.legalEntityId,
      partyId: order.customerPartyId, accountType: 'RECEIVABLE', status: { in: ['DRAFT', 'ACTIVE', 'SUSPENDED'] } } }),
    tx.partyAccount.count({ where: { tenantId: actor.tenantId, legalEntityId: order.legalEntityId,
      partyId: order.customerPartyId, accountType: 'RECEIVABLE', OR: [
        { status: { not: 'ACTIVE' } }, { requireCreditApproval: true }, { holdReasonCode: { not: null } }
      ] } })
  ])
  if (notes || invoices || holds || allocations || !warehouse || warehouse.requireLocationTracking ||
    warehouse.requireBinTracking || !entity) return { blocker: 'LOCAL_ORDER_NOT_READY' }
  if (terms || accounts) return { blocker: 'LOCAL_CREDIT_POLICY_EXISTS' }
  const currencies = new Set(order.lines.map(line => line.currencyCode))
  const settings = await tx.legalEntitySettings.findFirst({
    where: { tenantId: scope.tenantId, legalEntityId: scope.legalEntityId },
    select: { functionalCurrencyCode: true }
  })
  if (currencies.size !== 1 || !settings)
    return { blocker: 'LOCAL_CURRENCY_UNSUPPORTED' }
  const regionalRules = await tx.taxRule.count({ where: { tenantId: actor.tenantId, status: 'ACTIVE',
    countryCode: entity.countryCode, transactionType: { in: ['SALE', 'BOTH'] }, appliesToDomestic: true,
    effectiveFrom: { lte: at }, AND: [
      { OR: [{ legalEntityId: null }, { legalEntityId: order.legalEntityId }] },
      { OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: at } }] },
      { OR: [{ regionCode: { not: null } }, { cityCode: { not: null } }, { jurisdictionCode: { not: null } }] }
    ] } })
  if (regionalRules) return { blocker: 'LOCAL_TAX_UNSUPPORTED' }
  for (const line of order.lines) {
    if (!isSalesCurrency(line.currencyCode)) return { blocker: 'LOCAL_CURRENCY_UNSUPPORTED' }
    const priceListId = priceLists.get(line.id)?.id
    const manual = line.priceSelectionMode==='MANUAL'
    if (manual ? (line.priceListItemIdSnapshot!==null || line.priceListIdSnapshot!==null) : (!priceListId || (line.priceListIdSnapshot!==null&&line.priceListIdSnapshot!==priceListId))) return { blocker: 'LOCAL_PRICE_CHANGED' }
    const priced = await resolveSalesOrderLine(tx, actor, {
      lineKey: line.lineKey, productId: line.productId, productVariantId: line.productVariantId,
      unitId: line.unitId, currencyCode: line.currencyCode, orderedQuantityScaled: line.orderedQuantityScaled.toString(),
      quantityScale: line.quantityScale, baseQuantityScale: line.baseQuantityScale,
      conversionNumerator: line.conversionNumerator.toString(), conversionDenominator: line.conversionDenominator.toString(),
      ...(manual ? {manualPrice:{unitPriceScaled:line.unitPriceScaled.toString(),unitPriceScale:line.unitPriceScale}} : {priceListId}),
      warehouseId:line.warehouseId??order.fulfillmentWarehouseId!
    }, order.legalEntityId, at).catch((error: unknown) => {
      if (error instanceof RpcFault && ['SALES_PRICE_UNAVAILABLE','SALES_PRICE_REQUIRED','INVALID_REQUEST'].includes(error.code)) return null
      throw error
    })
    if (!priced || priced.grossAmountMinor !== line.grossAmountMinor || priced.unitPriceScaled !== line.unitPriceScaled ||
      priced.unitPriceScale !== line.unitPriceScale || priced.orderedBaseQuantityScaled !== line.orderedBaseQuantityScaled ||
      priced.unitOwnerKey !== line.unitOwnerKey || priced.priceListItemId !== line.priceListItemIdSnapshot ||
      priced.requiresLotTracking || priced.requiresSerialTracking || priced.requiresExpiryCheck)
      return { blocker: 'LOCAL_PRICE_CHANGED' }
    const tax = await calculateTaxInTransaction(tx, actor.tenantId, {
      productId: line.productId, partyId: order.customerPartyId, legalEntityId: order.legalEntityId,
      currencyCode: line.currencyCode, amountMinor: line.grossAmountMinor.toString(),
      quantityScaled: line.orderedQuantityScaled.toString(), quantityScale: line.quantityScale, at: at.toISOString(),
      transactionType: 'SALE', movement: 'DOMESTIC', countryCode: entity.countryCode, regionCode: null,
      cityCode: null, jurisdictionCode: null, priceTaxIncluded: false
    }, line.unitId)
    if (tax.status !== 'NO_APPLICABLE_RULE' || tax.currencyCode !== line.currencyCode ||
      tax.inputAmountMinor !== line.grossAmountMinor.toString() || tax.totalTaxMinor !== '0' || tax.totalWithholdingMinor !== '0' ||
      tax.netAmountMinor !== line.grossAmountMinor.toString() || tax.payableAmountMinor !== tax.netAmountMinor ||
      tax.lines.length !== 0) return { blocker: 'LOCAL_TAX_UNSUPPORTED' }
  }
  return { blocker: null, at, currencyCode: order.lines[0].currencyCode,
    grossMinor: order.lines.reduce((total, line) => total + line.grossAmountMinor, 0n) }
}

export async function confirmLocalSalesOrder(tx: Tx, actor: SalesActor, input: ConfirmLocalSalesOrderRequest,
  sensitiveRead: boolean) {
  const order = await tx.salesOrder.findFirst({ where: { tenantId: actor.tenantId,
    legalEntityId: input.legalEntityId, branchId: input.branchId, id: input.orderId }, include: { lines: true } })
  if (!order || input.confirmed !== true || input.acceptsCustomerCredit !== true) throw new RpcFault('INVALID_REQUEST')
  if (order.status === 'CONFIRMED' && order.version === input.version + 1 && order.confirmedById === actor.userId) {
    await verifySalesScope(tx, actor, order.legalEntityId, order.branchId)
    await verifySalesCustomer(tx, actor, order.customerPartyId, sensitiveRead)
    if (await localSalesOwnerBlocker(tx, actor, order.legalEntityId, order.branchId) ||
      (await salesOrderApprovalEvidence(tx, actor, order)).kind !== 'LOCAL') throw new RpcFault('ACCESS_DENIED')
    return salesOrderSummary(order)
  }
  if (order.version !== input.version) throw new RpcFault('CONFLICT')
  const plan = await planLocalSalesConfirmation(tx, actor, order, sensitiveRead)
  if (plan.blocker !== null) throw new RpcFault(plan.blocker === 'LOCAL_OWNER_REQUIRED' ||
    plan.blocker === 'LOCAL_SETTINGS_DISABLED' ? 'ACCESS_DENIED' :
    plan.blocker === 'LOCAL_PRICE_CHANGED' ? 'SALES_PRICE_CHANGED' :
    plan.blocker === 'LOCAL_CURRENCY_UNSUPPORTED' ? 'SALES_CURRENCY_UNSUPPORTED' :
    plan.blocker === 'LOCAL_TAX_UNSUPPORTED' ? 'SALES_TAX_UNSUPPORTED' : 'SALES_ORDER_BLOCKED')
  const now = plan.at
  const eventId = await appendSalesLifecycleAudit(tx, actor, {
    legalEntityId: order.legalEntityId, branchId: order.branchId, orderId: order.id,
    beforeVersion: order.version, afterVersion: order.version + 1, beforeStatus: 'DRAFT', afterStatus: 'CONFIRMED',
    linesDigest: fingerprintSalesOrderLines(order.lines), creditAccepted: true, scopeDigest: localSalesOrderDigest(order)
  })
  const reference = `LOCAL-SALES:${eventId}`
  const scope = { tenantId: actor.tenantId, legalEntityId: order.legalEntityId, branchId: order.branchId }
  const changed = await tx.salesOrder.updateMany({ where: { ...scope, id: order.id, version: input.version,
    status: 'DRAFT', deliveryNoteCount: 0, invoiceCount: 0, reservedLineCount: 0 }, data: {
    status: 'CONFIRMED', fulfillmentPolicy: 'CHECK_ON_DELIVERY', requestedById: actor.userId,
    approvedById: actor.userId, confirmedById: actor.userId, approvedAt: now, confirmedAt: now,
    approvalReference: reference, creditCheckPassed: true, creditApprovalReference: reference,
    creditTermsSnapshot: { mode: 'OWNER_MANUAL_ACCEPTANCE', approvedAt: now.toISOString(),
      formalCreditPolicyApplied: false },
    taxSummarySnapshot: { calculationStatus: 'FINAL', finalTaxDetermined: true,
      calculationMode: 'R08_NO_APPLICABLE_RULE', calculatedAt: now.toISOString() },
    currencyTotalsSnapshot: [{ currencyCode: plan.currencyCode, grossAmountMinor: plan.grossMinor.toString(),
      discountMinor: '0', taxableAmountMinor: plan.grossMinor.toString(), taxMinor: '0',
      totalMinor: plan.grossMinor.toString(), taxCalculationStatus: 'FINAL' }],
    confirmedLineCount: order.lines.length, updatedById: actor.userId, version: { increment: 1 }
  } })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  for (const line of order.lines) {
    const updated = await tx.salesOrderLine.updateMany({ where: { ...scope, salesOrderId: order.id,
      id: line.id, version: line.version, status: 'DRAFT' }, data: { status: 'CONFIRMED',
      confirmedQuantityScaled: line.orderedQuantityScaled, confirmedBaseQuantityScaled: line.orderedBaseQuantityScaled,
      requiresStockReservation: false, confirmedAt: now, taxCalculationSnapshot: {
        calculationStatus: 'FINAL', calculationMode: 'R08_NO_APPLICABLE_RULE', calculatedAt: now.toISOString(), taxMinor: '0'
      }, updatedById: actor.userId, version: { increment: 1 } } })
    if (updated.count !== 1) throw new RpcFault('CONFLICT')
  }
  const after = await tx.salesOrder.findFirst({ where: { ...scope, id: order.id,
    version: order.version + 1, status: 'CONFIRMED' }, select: salesOrderSummarySelect })
  if (!after) throw new RpcFault('CONFLICT')
  return salesOrderSummary(after)
}
