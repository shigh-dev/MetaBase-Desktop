// src/main/modules/purchase-returns/purchase-returns.eligibility.ts
import type { PurchaseCurrency } from '../../../shared/contracts/purchasing-validation'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { isPurchaseCurrency, convertInventoryQuantityExact } from
  '../../../shared/contracts/purchasing-validation'
import type { PurchaseReturnLineDraft } from '../../../shared/contracts/purchase-returns'
import { exactReturnBaseQuantity, exactReturnAmountMinor,
  availableReturnQuantity, allocatePurchaseReturnMoney, isValidReturnMoney } from '../../../shared/contracts/purchase-return-calculations'
import type { PurchaseReturnMoney } from '../../../shared/contracts/purchase-return-calculations'
import type { PurchaseReturnActor } from './purchase-returns.permission-definitions'
import type { ResolvedPurchaseReturnLine } from './purchase-returns.policies'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier } from
  '../purchasing/purchasing.orders.eligibility'
import { inspectPurchaseInvoiceIntegrity } from '../purchasing/purchasing.invoices.integrity'
import { invoiceCurrencyTotals } from '../purchasing/purchasing.invoices.data'

type Tx = Prisma.TransactionClient
type Invoice = Prisma.PurchaseInvoiceGetPayload<{ include: { lines: true } }>
type InvoiceLine = Invoice['lines'][number]

export interface EligiblePurchaseReturnSource {
  readonly invoice: Invoice
  readonly supplierName: string
}

export async function verifyPurchaseReturnSource(
  tx: Tx, actor: PurchaseReturnActor, legalEntityId: string,
  branchId: string, invoiceId: string, sensitiveRead: boolean
): Promise<EligiblePurchaseReturnSource> {
  await verifyPurchaseOrderScope(tx, actor, legalEntityId, branchId)
  const invoice = await tx.purchaseInvoice.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId, branchId, id: invoiceId
  }, include: { lines: { take: 101 } } })
  if (!invoice || invoice.status !== 'POSTED' || !invoice.postedAt ||
    !invoice.postedById || invoice.voidedAt || invoice.cancelledAt ||
    invoice.source !== 'GOODS_RECEIPT' || !invoice.purchaseOrderId ||
    !invoice.supplierPartyId || !invoice.requiresApproval ||
    !invoice.approvedAt || !invoice.approvedById || !invoice.approvalReference ||
    invoice.approvedAt > invoice.postedAt || invoice.postedAt > new Date() ||
    invoice.expectedLineCount !== invoice.lines.length ||
    invoice.lines.length < 1 || invoice.lines.length > 100 ||
    invoice.postedLineCount !== invoice.lines.length ||
    invoice.lines.some((line) => line.status !== 'POSTED' || !line.postedAt ||
      line.purchaseInvoiceId !== invoice.id ||
      line.tenantId !== actor.tenantId || line.legalEntityId !== legalEntityId ||
      line.branchId !== branchId ||
      line.isTaxIncluded || !isValidReturnMoney(line) ||
      line.taxableAmountMinor !== line.grossAmountMinor - line.discountMinor ||
      (!invoice.approvalReference?.startsWith('LOCAL_OWNER_INVOICE:') &&
        (line.discountMinor !== 0n || line.taxMinor !== 0n)))) {
    throw new RpcFault('INVALID_REQUEST')
  }
  await verifyPurchaseSupplier(tx, actor, invoice.supplierPartyId, sensitiveRead)
  if (invoice.approvalReference.startsWith('LOCAL_OWNER_INVOICE:')) {
    const integrity = await inspectPurchaseInvoiceIntegrity(tx, actor, invoice)
    if (!integrity.valid || !integrity.payablesPosted) throw new RpcFault('ACCESS_DENIED')
  } else {
    const applied = await tx.approvalRequest.findMany({ where: {
      tenantId: actor.tenantId, legalEntityId, branchId,
      resourceLegalEntityId: legalEntityId, resourceBranchId: branchId,
      resourceType: 'PURCHASE_INVOICE', resourceId: invoice.id,
      status: 'APPLIED', category: 'PURCHASE', source: 'WORKFLOW',
      executionMode: 'ONLINE_REQUIRED', requiresOnlineVerification: true,
      requiresSeparationOfDuties: true, allowRequesterApproval: false,
      requiresFreshResourceVersion: true, requiresRevalidationBeforeApply: true
    }, take: 2 })
    if (applied.length !== 1 || !applied[0].policyKey ||
      applied[0].policyVersion < 1 || !applied[0].approvedAt ||
      !applied[0].appliedAt || !applied[0].requestedByMembershipId ||
      applied[0].totalStepCount < 1 || applied[0].minimumApproverCount < 1 ||
      applied[0].verifiedApprovalCount < applied[0].minimumApproverCount ||
      applied[0].verifiedRejectionCount !== 0 ||
      applied[0].resultDocumentType !== 'PURCHASE_INVOICE' ||
      applied[0].resultDocumentId !== invoice.id ||
      applied[0].approvedAt > invoice.approvedAt ||
      applied[0].appliedAt > invoice.postedAt ||
      (applied[0].finalApprovalReference ?? applied[0].requestKey) !==
        invoice.approvalReference) throw new RpcFault('ACCESS_DENIED')
    const [steps, decisions] = await Promise.all([
      tx.approvalStep.findMany({ where: {
        tenantId: actor.tenantId, approvalRequestId: applied[0].id
      }, select: { status: true, requireDistinctApprovers: true,
        requireOnlineDecision: true, allowSelfApproval: true } }),
      tx.approvalDecision.findMany({ where: {
        tenantId: actor.tenantId, approvalRequestId: applied[0].id
      }, select: { type: true, origin: true, verificationStatus: true,
        decidedByMembershipId: true, decidedByUserId: true,
        revokesDecisionId: true } })
    ])
    if (steps.length !== applied[0].totalStepCount ||
      steps.some((step) => step.status !== 'APPROVED' ||
        !step.requireDistinctApprovers || !step.requireOnlineDecision || step.allowSelfApproval) ||
      decisions.length !== applied[0].verifiedApprovalCount ||
      decisions.some((decision) => decision.type !== 'APPROVE' ||
        decision.origin !== 'INTERACTIVE' || decision.verificationStatus !== 'VERIFIED' ||
        decision.revokesDecisionId !== null || !decision.decidedByMembershipId ||
        !decision.decidedByUserId ||
        decision.decidedByMembershipId === applied[0].requestedByMembershipId ||
        decision.decidedByUserId === invoice.createdById) ||
      new Set(decisions.map((decision) => decision.decidedByMembershipId)).size !==
        decisions.length) throw new RpcFault('ACCESS_DENIED')
  }
  const supplier = await tx.party.findFirst({ where: {
    tenantId: actor.tenantId, id: invoice.supplierPartyId,
    status: 'ACTIVE', mergedIntoPartyId: null
  }, select: { displayName: true } })
  if (!supplier || !supplier.displayName.trim()) throw new RpcFault('INVALID_REQUEST')
  const totals = invoiceCurrencyTotals(invoice.currencyTotalsSnapshot)
  const sums = new Map<PurchaseCurrency, bigint>()
  for (const line of invoice.lines) {
    if (!isPurchaseCurrency(line.currencyCode) || line.grossAmountMinor < 0n) {
      throw new RpcFault('INVALID_REQUEST')
    }
    sums.set(line.currencyCode, (sums.get(line.currencyCode) ?? 0n) + line.lineTotalMinor)
  }
  // Invoice totals include a separate non-refundable labor expense. Return goods only.
  const labor = invoice.laborFeeMinor
  if (labor < 0n || (labor === 0n) !== (invoice.laborFeeCurrencyCode === null) ||
    (labor > 0n && (!invoice.laborFeeCurrencyCode || !sums.has(invoice.laborFeeCurrencyCode))) ||
    sums.size !== totals.length || totals.some((row) => {
      const goods = sums.get(row.currencyCode)
      const fee = invoice.laborFeeCurrencyCode === row.currencyCode ? labor : 0n
      return goods === undefined || (goods + fee).toString() !== row.totalMinor ||
        fee.toString() !== (row.laborFeeMinor ?? '0')
    })) {
    throw new RpcFault('INVALID_REQUEST')
  }
  return { invoice, supplierName: supplier.displayName }
}

function memoizeRead<K, V>(read: (key: K) => PromiseLike<V>): (key: K) => Promise<V> {
  const cache = new Map<K, Promise<V>>()
  return key => {
    const existing = cache.get(key)
    if (existing) return existing
    const pending = Promise.resolve(read(key))
    cache.set(key, pending)
    return pending
  }
}

function returnReferenceReads(tx: Tx, actor: PurchaseReturnActor, invoice: Invoice) {
  return {
    currency: memoizeRead((code: string) => tx.currency.findFirst({ where: { code, status: 'ACTIVE' },
      select: { minorUnits: true } })),
    product: memoizeRead((id: string) => tx.product.findFirst({ where: { tenantId: actor.tenantId, id },
      select: { trackInventory: true, trackLots: true, trackSerialNumbers: true, requiresExpiryDate: true } })),
    warehouse: memoizeRead((id: string) => tx.warehouse.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId, branchId: invoice.branchId,
      id, status: 'ACTIVE', archivedAt: null, allowShipping: true, isVirtualWarehouse: false,
      isQuarantineWarehouse: false, requireLocationTracking: false, requireBinTracking: false
    }, select: { id: true } }))
  }
}

async function ensureReturnInvoiceLine(
  tx: Tx, actor: PurchaseReturnActor, invoice: Invoice,
  source: InvoiceLine, input: PurchaseReturnLineDraft,
  excludeReturnId: string | null, reads: ReturnType<typeof returnReferenceReads>
): Promise<ResolvedPurchaseReturnLine> {
  if (source.purchaseInvoiceId !== invoice.id || !source.warehouseId ||
    !source.goodsReceiptId || !source.goodsReceiptLineId ||
    !source.isStockItem || source.status !== 'POSTED' || !source.postedAt ||
    !source.productId || !source.productVariantId || !source.unitId ||
    !source.unitOwnerKey || !isPurchaseCurrency(source.currencyCode) ||
    source.invoicedQuantityScaled <= 0n || source.invoicedBaseQuantityScaled <= 0n ||
    source.receivedQuantityScaled < source.invoicedQuantityScaled ||
    source.unitPriceScaled < 0n || !isValidReturnMoney(source) || source.isTaxIncluded ||
    source.lotNumberSnapshot !== null || source.serialNumberSnapshot !== null ||
    source.expiryDateSnapshot !== null) throw new RpcFault('INVALID_REQUEST')
  const [currency, product, warehouse, receiptLine, existing] = await Promise.all([
    reads.currency(source.currencyCode),
    reads.product(source.productId),
    reads.warehouse(source.warehouseId),
    tx.goodsReceiptLine.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
      branchId: invoice.branchId, goodsReceiptId: source.goodsReceiptId,
      id: source.goodsReceiptLineId, warehouseId: source.warehouseId,
      productId: source.productId, productVariantId: source.productVariantId,
      unitId: source.unitId, status: 'POSTED'
    }, select: { acceptedQuantityScaled: true, acceptedBaseQuantityScaled: true } }),
    tx.purchaseReturnLine.findMany({ where: {
      tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
      branchId: invoice.branchId, originalPurchaseInvoiceId: invoice.id,
      originalPurchaseInvoiceLineId: source.id,
      ...(excludeReturnId ? { purchaseReturnId: { not: excludeReturnId } } : {}),
      purchaseReturn: { is: { status: { notIn: ['CANCELLED'] } } }
    }, take: 10001, select: { returnedQuantityScaled: true, returnedBaseQuantityScaled: true,
      grossAmountMinor: true, discountMinor: true, taxMinor: true, lineTotalMinor: true,
      status: true, purchaseReturn: { select: { status: true } },
      quantityScale: true, baseQuantityScale: true,
      conversionNumerator: true, conversionDenominator: true } })
  ])
  if (!currency || !product || !warehouse || !receiptLine ||
    !product.trackInventory || product.trackLots || product.trackSerialNumbers ||
    product.requiresExpiryDate || currency.minorUnits < 0 || currency.minorUnits > 6 ||
    source.invoicedQuantityScaled > receiptLine.acceptedQuantityScaled ||
    source.invoicedBaseQuantityScaled > receiptLine.acceptedBaseQuantityScaled) {
    throw new RpcFault('INVALID_REQUEST')
  }
  const conversionInput = {
    quantityScaled: source.invoicedQuantityScaled.toString(),
    quantityScale: source.quantityScale,
    baseQuantityScale: source.baseQuantityScale,
    numerator: source.conversionNumerator.toString(),
    denominator: source.conversionDenominator.toString()
  }
  if (convertInventoryQuantityExact(conversionInput) !==
    source.invoicedBaseQuantityScaled.toString()) throw new RpcFault('INVALID_REQUEST')
  const fullAmount = exactReturnAmountMinor({
    quantityScaled: source.invoicedQuantityScaled.toString(),
    quantityScale: source.quantityScale,
    unitPriceScaled: source.unitPriceScaled.toString(),
    unitPriceScale: source.unitPriceScale, minorUnits: currency.minorUnits
  })
  if (fullAmount === null || fullAmount !== source.grossAmountMinor ||
    source.taxableAmountMinor !== fullAmount - source.discountMinor) throw new RpcFault('INVALID_REQUEST')
  if (existing.length >= 10001 || existing.some((row) => !isValidReturnMoney(row) || row.quantityScale !== source.quantityScale ||
    row.baseQuantityScale !== source.baseQuantityScale ||
    row.conversionNumerator !== source.conversionNumerator ||
    row.conversionDenominator !== source.conversionDenominator ||
    convertInventoryQuantityExact({
      quantityScaled: row.returnedQuantityScaled.toString(),
      quantityScale: row.quantityScale, baseQuantityScale: row.baseQuantityScale,
      numerator: row.conversionNumerator.toString(),
      denominator: row.conversionDenominator.toString()
    }) !== row.returnedBaseQuantityScaled.toString())) {
    throw new RpcFault('CONFLICT')
  }
  const available = availableReturnQuantity({
    invoicedQuantityScaled: source.invoicedQuantityScaled,
    alreadyReturnedScaled: existing.map((row) => row.returnedQuantityScaled)
  })
  const requested = BigInt(input.returnedQuantityScaled)
  if (available === null || requested > available) throw new RpcFault('CONFLICT')
  const base = exactReturnBaseQuantity({
    returnedQuantityScaled: input.returnedQuantityScaled,
    quantityScale: source.quantityScale,
    baseQuantityScale: source.baseQuantityScale,
    conversionNumerator: source.conversionNumerator.toString(),
    conversionDenominator: source.conversionDenominator.toString()
  })
  const amount = exactReturnAmountMinor({
    quantityScaled: input.returnedQuantityScaled, quantityScale: source.quantityScale,
    unitPriceScaled: source.unitPriceScaled.toString(),
    unitPriceScale: source.unitPriceScale, minorUnits: currency.minorUnits
  })
  if (base === null || amount === null) throw new RpcFault('INVALID_REQUEST')
  const usedBase = existing.reduce((sum, row) => sum + row.returnedBaseQuantityScaled, 0n)
  if (base + usedBase > source.invoicedBaseQuantityScaled) throw new RpcFault('CONFLICT')
  const adjusted = source.discountMinor !== 0n || source.taxMinor !== 0n
  if (adjusted && existing.some(row => row.status !== 'POSTED' || row.purchaseReturn.status !== 'POSTED')) {
    throw new RpcFault('CONFLICT')
  }
  if (existing.some(row => row.grossAmountMinor * source.invoicedQuantityScaled !==
    source.grossAmountMinor * row.returnedQuantityScaled)) throw new RpcFault('CONFLICT')
  const prior = existing.reduce<PurchaseReturnMoney>((sum, row) => ({
    grossAmountMinor: sum.grossAmountMinor + row.grossAmountMinor,
    discountMinor: sum.discountMinor + row.discountMinor,
    taxMinor: sum.taxMinor + row.taxMinor,
    lineTotalMinor: sum.lineTotalMinor + row.lineTotalMinor
  }), { grossAmountMinor: 0n, discountMinor: 0n, taxMinor: 0n, lineTotalMinor: 0n })
  const money = allocatePurchaseReturnMoney(source, prior, amount)
  if (!money) throw new RpcFault('CONFLICT')
  return {
    ...money,
    originalPurchaseInvoiceLineId: source.id, lineKey: input.lineKey,
    reason: input.reason, disposition: input.disposition,
    returnedQuantityScaled: requested, returnedBaseQuantityScaled: base,
    currencyCode: source.currencyCode,
    warehouseId: source.warehouseId, quantityScale: source.quantityScale,
    baseQuantityScale: source.baseQuantityScale,
    conversionNumerator: source.conversionNumerator,
    conversionDenominator: source.conversionDenominator,
    unitPriceScaled: source.unitPriceScaled, unitPriceScale: source.unitPriceScale,
    unitId: source.unitId, unitOwnerKey: source.unitOwnerKey,
    productId: source.productId, productVariantId: source.productVariantId,
    productCodeSnapshot: source.productCodeSnapshot,
    productNameSnapshot: source.productNameSnapshot,
    variantKeySnapshot: source.variantKeySnapshot,
    variantNameSnapshot: source.variantNameSnapshot,
    unitCodeSnapshot: source.unitCodeSnapshot,
    unitNameSnapshot: source.unitNameSnapshot
  }
}

export async function resolvePurchaseReturnDraftLines(
  tx: Tx, actor: PurchaseReturnActor, invoice: Invoice,
  inputs: readonly PurchaseReturnLineDraft[], excludeReturnId: string | null
): Promise<readonly ResolvedPurchaseReturnLine[]> {
  if (invoice.tenantId !== actor.tenantId || inputs.length < 1 || inputs.length > 100 ||
    new Set(inputs.map(input => input.lineKey)).size !== inputs.length ||
    new Set(inputs.map(input => input.originalPurchaseInvoiceLineId)).size !== inputs.length) throw new RpcFault('INVALID_REQUEST')
  const reads = returnReferenceReads(tx, actor, invoice)
  const sourceMap = new Map(invoice.lines.map((line) => [line.id, line]))
  const resolved: ResolvedPurchaseReturnLine[] = []
  for (const input of inputs) {
    const source = sourceMap.get(input.originalPurchaseInvoiceLineId)
    if (!source) throw new RpcFault('INVALID_REQUEST')
    resolved.push(await ensureReturnInvoiceLine(tx, actor, invoice, source, input,
      excludeReturnId, reads))
  }
  return resolved
}
