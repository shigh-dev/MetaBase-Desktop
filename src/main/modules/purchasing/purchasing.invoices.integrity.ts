import { journalPurchaseFx, splitPurchaseBase, purchaseFxProof, PURCHASE_FX_SOURCE } from './purchasing.exchange-rate.service'
// src/main/modules/purchasing/purchasing.invoices.integrity.ts
import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { isPurchaseCurrency, convertInventoryQuantityExact, isInventoryRecord, isInventoryInteger, isInventoryUuid, isPurchaseNonnegativeInt64 } from
  '../../../shared/contracts/purchasing-validation'
import { invoiceAmountForQuantity, calculatePurchaseInvoiceTotals, purchaseLineDiscount } from
  './purchasing.invoices.totals'
import { pricePurchaseInvoice } from './purchasing.invoices.workflow'
import type { InvoiceSourceLine } from './purchasing.invoices.eligibility'
import { invoiceCurrencyTotals } from './purchasing.invoices.data'
import { checkPurchasePayableAccountReadiness } from './purchasing.payables.readiness'
import { auditPurchaseInvoiceDraftIntegrity } from './purchasing.financial.audit.verify'
import type { PurchaseFinancialIssue, PurchaseInvoiceIntegrityResult } from
  '../../../shared/contracts/purchasing-financial-integrity'

type Tx = Prisma.TransactionClient
export type Invoice = Prisma.PurchaseInvoiceGetPayload<{ include: { lines: true } }>

export function purchaseInvoiceFingerprint(invoice: Invoice): string {
  return createHash('sha256').update(JSON.stringify([
    'purchase-invoice-local-v1', invoice.tenantId, invoice.legalEntityId, invoice.branchId,
    invoice.id, invoice.invoiceCode, invoice.supplierPartyId, invoice.purchaseOrderId,
    invoice.source, invoice.sourceEventId, invoice.sourceKey, invoice.invoiceDate.toISOString(),
    invoice.supplierInvoiceNumber, invoice.supplierInvoiceDate?.toISOString() ?? null,
    invoice.description, invoice.requiresApproval, invoice.allowPartialPayment,
    invoice.allowPartialReceiving, invoice.isTaxIncluded, invoice.currencyTotalsSnapshot,
    [...invoice.lines].sort((a,b) => a.lineNumber-b.lineNumber).map(line => [
      line.id, line.lineKey, line.lineNumber, line.goodsReceiptId, line.goodsReceiptLineId,
      line.purchaseOrderId, line.purchaseOrderLineId, line.warehouseId, line.productId,
      line.productVariantId, line.unitId, line.unitOwnerKey, line.currencyCode,
      line.quantityScale, line.baseQuantityScale, line.conversionNumerator.toString(),
      line.conversionDenominator.toString(), line.invoicedQuantityScaled.toString(),
      line.invoicedBaseQuantityScaled.toString(), line.receivedQuantityScaled.toString(),
      line.unitPriceScaled.toString(), line.unitPriceScale, line.grossAmountMinor.toString(),
      line.taxableAmountMinor.toString(), line.taxMinor.toString(), line.discountMinor.toString(),
      line.lineTotalMinor.toString(), line.isStockItem, line.requiresStockMovement, line.isTaxIncluded,
      ...(line.priceSelectionMode?[line.priceSelectionMode,line.priceListIdSnapshot,line.priceListItemIdSnapshot]:[])
    ]),
    ...(invoice.taxSummarySnapshot == null ? [] : [invoice.taxSummarySnapshot])
  ])).digest('hex')
}

async function hasLocalInvoiceEvidence(tx: Tx, actor: PurchasingActor, invoice: Invoice): Promise<boolean> {
  if (!invoice.approvedAt || !invoice.approvedById || invoice.approvedAt > new Date() ||
    invoice.requestedById !== invoice.approvedById || invoice.version !== 2 ||
    invoice.lines.some(line => line.status !== 'APPROVED' ||
      !line.approvedAt || line.approvedAt.getTime() !== invoice.approvedAt!.getTime() || line.postedAt !== null)) return false
  const fingerprint = purchaseInvoiceFingerprint(invoice)
  if (invoice.approvalReference !== `LOCAL_OWNER_INVOICE:${fingerprint}`) return false
  const events = await tx.auditEvent.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId, branchId: invoice.branchId,
    resourceType: 'PURCHASE_INVOICE', resourceId: invoice.id, resourceLegalEntityId: invoice.legalEntityId,
    resourceBranchId: invoice.branchId, actionCode: 'PURCHASE_INVOICE_CONFIRM_LOCAL',
    actorUserId: invoice.approvedById, actorKind: 'USER', category: 'BUSINESS_OPERATION',
    outcome: 'SUCCESS', origin: 'DESKTOP', redactionPolicyKey: 'purchasing.documents.status-only.v1',
    occurredAt: { gte: invoice.approvedAt }, resourceVersionBefore: 1, resourceVersionAfter: 2
  }, select: { actorMembershipId: true, afterStateHash: true }, take: 2 })
  return events.length === 1 && !!events[0].actorMembershipId && events[0].afterStateHash ===
    createHash('sha256').update(JSON.stringify({ lineFingerprint: fingerprint, status: 'APPROVED', version: 2 })).digest('hex')
}

export async function inspectPurchaseInvoiceIntegrityEvidence(
  tx: Tx, actor: PurchasingActor,
  invoice: Prisma.PurchaseInvoiceGetPayload<{ include: { lines: true } }>
): Promise<{ report: PurchaseInvoiceIntegrityResult; receiptMovementIds: string[]; journalCode: string | null }> {
  const issues = new Set<PurchaseFinancialIssue>()
  if (invoice.tenantId !== actor.tenantId) {
    return { report: { invoiceId: invoice.id, status: invoice.status, valid: false,
      issues: ['INVOICE_SOURCE_INVALID'], sourceReceiptId: null, payablesPosted: false, currencyTotals: [] },
      receiptMovementIds: [], journalCode: null }
  }
  const snapshot = invoice.taxSummarySnapshot
  const taxed = isInventoryRecord(snapshot) && snapshot.format === 'PURCHASE_TAX_V1'
  const basisPoints = snapshot == null ? 0 : isInventoryRecord(snapshot) &&
    (snapshot.format === 'PURCHASE_DISCOUNT_V1' || snapshot.format === 'PURCHASE_TAX_V1') &&
    isInventoryInteger(snapshot.discountBasisPoints, taxed ? 0 : 1, 9999) ? snapshot.discountBasisPoints : null
  const taxByReceipt = new Map<string, bigint>()
  if (taxed && isInventoryRecord(snapshot)) {
    if (!Array.isArray(snapshot.lines) || snapshot.lines.length !== invoice.lines.length) issues.add('INVOICE_LINE_INVALID')
    else for (const row of snapshot.lines) {
      if (!isInventoryRecord(row) || !isInventoryUuid(row.receiptLineId) || taxByReceipt.has(row.receiptLineId) ||
        !isPurchaseNonnegativeInt64(row.taxMinor) || !Array.isArray(row.components) || row.components.length > 100) {
        issues.add('INVOICE_LINE_INVALID'); continue
      }
      let sum = 0n
      for (const component of row.components) {
        if (!isInventoryRecord(component) || !isInventoryUuid(component.taxRuleId) ||
          !(component.taxRateId === null || isInventoryUuid(component.taxRateId)) ||
          !(component.exemptionId === null || isInventoryUuid(component.exemptionId)) ||
          !isPurchaseNonnegativeInt64(component.taxMinor) || BigInt(component.taxMinor) <= 0n) {
          issues.add('INVOICE_LINE_INVALID'); continue
        }
        sum += BigInt(component.taxMinor)
      }
      if (sum !== BigInt(row.taxMinor)) issues.add('INVOICE_LINE_INVALID')
      taxByReceipt.set(row.receiptLineId, sum)
    }
  }
  if (basisPoints === null || invoice.isTaxIncluded) issues.add('INVOICE_LINE_INVALID')
  const sourceReceiptId = invoice.sourceEventId
  const posted = invoice.status === 'POSTED'
  const approved = invoice.status === 'APPROVED' || posted
  if (invoice.status !== 'DRAFT' && !approved) issues.add('UNSUPPORTED_INVOICE_STATUS')
  if (approved && !await hasLocalInvoiceEvidence(tx, actor, posted ? { ...invoice, version: 2,
    lines: invoice.lines.map(line => ({ ...line, status: 'APPROVED', postedAt: null })) } : invoice)) issues.add('INVOICE_AUDIT_MISSING')
  if (invoice.source !== 'GOODS_RECEIPT' || !sourceReceiptId ||
    !invoice.purchaseOrderId || !invoice.requiresApproval ||
    (posted ? invoice.version !== 3 || invoice.postedLineCount !== invoice.expectedLineCount ||
      !invoice.postedAt || !invoice.postedById || !invoice.accountingDate || !invoice.approvedAt ||
      invoice.postedAt < invoice.approvedAt || invoice.postedAt > new Date()
      : invoice.postedLineCount !== 0 || !!invoice.postedAt || !!invoice.postedById) ||
    (!approved && (invoice.approvedAt || invoice.approvalReference || invoice.approvedById || invoice.requestedById))) {
    issues.add('INVOICE_SOURCE_INVALID')
  }
  if (invoice.lines.length === 0 || invoice.lines.length > 100 ||
    invoice.lines.length !== invoice.expectedLineCount) {
    issues.add('INVOICE_LINE_COUNT_MISMATCH')
  }
  const receiptIds=[...new Set(invoice.lines.flatMap(line=>line.goodsReceiptId?[line.goodsReceiptId]:[]))]
  const receipts = sourceReceiptId ? await tx.goodsReceipt.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
    branchId: invoice.branchId, id:{in:receiptIds},
    purchaseOrderId: invoice.purchaseOrderId ?? undefined,
    supplierPartyId: invoice.supplierPartyId
  }, include: { lines: true } }) : []
  const receipt=receipts.find(row=>row.id===sourceReceiptId)
  const receiptsById=new Map(receipts.map(row=>[row.id,row]))
  const order = invoice.purchaseOrderId ? await tx.purchaseOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
    branchId: invoice.branchId, id: invoice.purchaseOrderId,
    supplierPartyId: invoice.supplierPartyId
  }, include: { lines: true } }) : null
  if (!receipt || receipts.length!==receiptIds.length || receipts.some(r=>r.status!=='POSTED'||r.postedLineCount!==r.expectedLineCount||!r.approvalReference||r.sourceEventId!==r.id)) issues.add('INVOICE_SOURCE_RECEIPT_INVALID')
  if (!order || !(posted ? ['PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED'] : ['PARTIALLY_RECEIVED', 'RECEIVED']).includes(order.status) ||
    !order.approvalReference || !order.approvedAt) issues.add('INVOICE_SOURCE_ORDER_INVALID')
  const sourceLines = new Map(receipts.flatMap(r=>r.lines.map(line=>[line.id,line] as const)))
  const orderLines = new Map(order?.lines.map((line) => [line.id, line]) ?? [])
  const rowKeys = new Set<string>()
  const lineIds = new Set<string>()
  const seenSources = new Set<string>()
  const moneyLines: Array<{ currencyCode: string; quantityScaled: bigint;
    quantityScale: number; unitPriceScaled: bigint; unitPriceScale: number;
    grossMinor: bigint; taxMinor: bigint; discountMinor: bigint; lineTotalMinor: bigint }> = []
  const codes = [...new Set(invoice.lines.map(line => line.currencyCode))]
  const currencies = await tx.currency.findMany({ where: { code: { in: codes },
    ...(!posted ? { status: 'ACTIVE' as const } : {}) }, select: { code: true, minorUnits: true } })
  const currencyMap = new Map(currencies.map(row => [row.code, row]))
  for (const line of invoice.lines) {
    const source = line.goodsReceiptLineId ? sourceLines.get(line.goodsReceiptLineId) : undefined
    const orderLine = line.purchaseOrderLineId ? orderLines.get(line.purchaseOrderLineId) : undefined
    const lineReceipt=line.goodsReceiptId?receiptsById.get(line.goodsReceiptId):undefined
    if (lineIds.has(line.id) || rowKeys.has(line.lineKey) ||
      line.status !== invoice.status || (posted ? line.version !== 3 || !line.postedAt ||
        line.postedAt.getTime() !== invoice.postedAt?.getTime() : line.postedAt !== null) ||
      (!approved && line.approvedAt !== null) || !line.goodsReceiptLineId ||
      seenSources.has(line.goodsReceiptLineId) || !lineReceipt ||
      line.warehouseId !== lineReceipt.warehouseId || source?.goodsReceiptId!==lineReceipt.id ||
      line.purchaseOrderId !== invoice.purchaseOrderId ||
      line.requiresStockMovement || !line.isStockItem || line.isTaxIncluded ||
      !source || !orderLine || source.status !== 'POSTED' || source.condition !== 'GOOD' ||
      !source.qualityInspectionPassed || source.acceptedQuantityScaled !== source.physicallyReceivedQuantityScaled ||
      source.acceptedBaseQuantityScaled !== source.physicallyReceivedBaseQuantityScaled ||
      source.damagedQuantityScaled !== 0n || source.rejectedQuantityScaled !== 0n ||
      source.quarantinedQuantityScaled !== 0n ||
      line.productId !== source.productId || line.productVariantId !== source.productVariantId ||
      line.unitId !== source.unitId || line.unitOwnerKey !== source.unitOwnerKey ||
      line.currencyCode !== source.currencyCode ||
      line.invoicedQuantityScaled !== source.acceptedQuantityScaled ||
      line.invoicedBaseQuantityScaled !== source.acceptedBaseQuantityScaled ||
      line.receivedQuantityScaled !== source.acceptedQuantityScaled ||
      line.quantityScale !== source.quantityScale ||
      line.baseQuantityScale !== source.baseQuantityScale ||
      line.conversionNumerator !== source.conversionNumerator ||
      line.conversionDenominator !== source.conversionDenominator ||
      line.purchaseOrderLineId !== source.purchaseOrderLineId ||
      !orderLine || orderLine.id !== source.purchaseOrderLineId ||
      orderLine.currencyCode !== line.currencyCode ||
      orderLine.unitPriceScaled !== line.unitPriceScaled ||
      orderLine.unitPriceScale !== line.unitPriceScale || (orderLine.warehouseId??order?.receivingWarehouseId)!==line.warehouseId ||
      orderLine.priceSelectionMode!==line.priceSelectionMode||orderLine.priceListIdSnapshot!==line.priceListIdSnapshot||orderLine.priceListItemIdSnapshot!==line.priceListItemIdSnapshot) {
      issues.add('INVOICE_SOURCE_LINE_MISMATCH')
    }
    if (line.goodsReceiptLineId) seenSources.add(line.goodsReceiptLineId)
    lineIds.add(line.id)
    rowKeys.add(line.lineKey)
    if (!isPurchaseCurrency(line.currencyCode) || line.invoicedQuantityScaled <= 0n ||
      line.unitPriceScaled < 0n || line.grossAmountMinor < 0n || line.discountMinor < 0n ||
      line.discountMinor > line.grossAmountMinor || basisPoints === null ||
      line.taxMinor < 0n || (taxed ? taxByReceipt.get(line.goodsReceiptLineId ?? '') !== line.taxMinor : line.taxMinor !== 0n) ||
      line.grossAmountMinor - line.discountMinor !== line.taxableAmountMinor ||
      line.taxableAmountMinor + line.taxMinor !== line.lineTotalMinor) {
      issues.add('INVOICE_LINE_INVALID')
      continue
    }
    const base = convertInventoryQuantityExact({
      quantityScaled: line.invoicedQuantityScaled.toString(),
      quantityScale: line.quantityScale,
      baseQuantityScale: line.baseQuantityScale,
      numerator: line.conversionNumerator.toString(),
      denominator: line.conversionDenominator.toString()
    })
    if (base !== line.invoicedBaseQuantityScaled.toString()) {
      issues.add('INVOICE_LINE_INVALID')
    }
    const currency = currencyMap.get(line.currencyCode)
    if (!currency) {
      issues.add('INVOICE_AMOUNT_MISMATCH')
      continue
    }
    try {
      const amount = invoiceAmountForQuantity({
        quantityScaled: line.invoicedQuantityScaled, quantityScale: line.quantityScale,
        unitPriceScaled: line.unitPriceScaled, unitPriceScale: line.unitPriceScale,
        currencyMinorUnits: currency.minorUnits
      })
      if (amount !== line.grossAmountMinor || line.discountMinor !== purchaseLineDiscount(amount, basisPoints)) issues.add('INVOICE_AMOUNT_MISMATCH')
    } catch {
      issues.add('INVOICE_AMOUNT_MISMATCH')
    }
    moneyLines.push({ currencyCode: line.currencyCode,
      quantityScaled: line.invoicedQuantityScaled, quantityScale: line.quantityScale,
      unitPriceScaled: line.unitPriceScaled, unitPriceScale: line.unitPriceScale,
      grossMinor: line.grossAmountMinor, taxMinor: line.taxMinor,
      discountMinor: line.discountMinor, lineTotalMinor: line.lineTotalMinor })
  }
  if (taxed && !posted && receipt && order && basisPoints !== null && issues.size === 0) {
    try {
      const pricedSources: InvoiceSourceLine[] = []
      for (const line of invoice.lines) {
        const receiptLine = sourceLines.get(line.goodsReceiptLineId ?? '')
        const orderLine = orderLines.get(line.purchaseOrderLineId ?? '')
        if (!receiptLine || !orderLine) throw new Error('INVALID_SOURCE')
        pricedSources.push({ receiptLine, orderLine, amountMinor: line.grossAmountMinor })
      }
      const priced = await pricePurchaseInvoice(tx, actor, { legalEntityId: invoice.legalEntityId,
        branchId: invoice.branchId, goodsReceiptId: receipt.id, idempotencyKey: invoice.id,
        discountBasisPoints: basisPoints }, { receipt, order, supplierName: invoice.supplierNameSnapshot ?? '', lines: pricedSources }, invoice.invoiceDate)
      const expected = { format: 'PURCHASE_TAX_V1', discountBasisPoints: basisPoints,
        lines: priced.lines.map(line => ({ receiptLineId: line.receiptLine.id, taxMinor: line.taxMinor.toString(),
          components: line.taxComponents.map(component => ({ ...component })) })) }
      const actual = isInventoryRecord(snapshot) && Array.isArray(snapshot.lines) ? snapshot.lines : []
      const byId = new Map<string, Record<string, unknown>>()
      for (const item of actual) if (isInventoryRecord(item) && typeof item.receiptLineId === 'string') byId.set(item.receiptLineId, item)
      if (!priced.preview.canCreate || expected.lines.some(line => {
        const stored = byId.get(line.receiptLineId)
        return !stored || stored.taxMinor !== line.taxMinor || !Array.isArray(stored.components) ||
          stored.components.length !== line.components.length || line.components.some((component, i) => {
            const found: unknown = (stored.components as unknown[])[i]
            return !isInventoryRecord(found) || found.taxRuleId !== component.taxRuleId || found.taxRateId !== component.taxRateId ||
              found.exemptionId !== component.exemptionId || found.taxMinor !== component.taxMinor
          })
      }))
        issues.add('INVOICE_AMOUNT_MISMATCH')
    } catch { issues.add('INVOICE_AMOUNT_MISMATCH') }
  }
  if (receipts.reduce((sum,r)=>sum+r.lines.length,0) !== invoice.lines.length) {
    issues.add('INVOICE_SOURCE_LINE_MISMATCH')
  }
  const ledger = receipt ? await tx.stockMovement.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
    branchId: invoice.branchId, sourceType: 'GOODS_RECEIPT',
    movementType: 'PURCHASE_RECEIPT', OR: [
      { sourceEventId: {in:receiptIds}, sourceDocumentId: {in:receiptIds} },
      { goodsReceiptId: {in:receiptIds} }
    ]
  }, select: { id: true, sourceEventId: true, sourceDocumentId: true, sourceLineKey: true, quantityDeltaScaled: true,
    baseQuantityDeltaScaled: true, warehouseId: true, productId: true, productVariantId: true,
    unitId: true, quantityScale: true, baseQuantityScale: true, goodsReceiptId: true,
    storageLocationId: true, storageBinId: true, movementIndex: true,
    conversionNumerator: true, conversionDenominator: true }, take: 101 }) : []
  const ledgerByKey = new Map<string, typeof ledger>()
  for (const movement of ledger) {
    const key=JSON.stringify([movement.goodsReceiptId,movement.sourceLineKey])
    const rows = ledgerByKey.get(key) ?? []
    rows.push(movement)
    ledgerByKey.set(key, rows)
  }
  if (!receipt || ledger.length !== invoice.lines.length ||
    receipts.some(receipt=>receipt.lines.some((line) => {
      const movements = ledgerByKey.get(JSON.stringify([receipt.id,line.lineKey])) ?? []
      return movements.length !== 1 ||
        movements[0].sourceEventId !== receipt.id || movements[0].sourceDocumentId !== receipt.id ||
        movements[0].warehouseId !== receipt.warehouseId || movements[0].goodsReceiptId !== receipt.id ||
        movements[0].movementIndex !== 0 || movements[0].productId !== line.productId ||
        movements[0].productVariantId !== line.productVariantId || movements[0].unitId !== line.unitId ||
        movements[0].storageLocationId !== line.storageLocationId || movements[0].storageBinId !== line.storageBinId ||
        movements[0].quantityScale !== line.quantityScale || movements[0].baseQuantityScale !== line.baseQuantityScale ||
        movements[0].conversionNumerator !== line.conversionNumerator || movements[0].conversionDenominator !== line.conversionDenominator ||
        movements[0].quantityDeltaScaled !== line.acceptedQuantityScaled ||
        movements[0].baseQuantityDeltaScaled !== line.acceptedBaseQuantityScaled
    }))) issues.add('INVOICE_SOURCE_LEDGER_MISMATCH')
  if (sourceReceiptId) {
    const duplicate = await tx.purchaseInvoiceLine.findFirst({ where: {
      tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId,
      branchId: invoice.branchId, goodsReceiptId: {in:receiptIds},
      purchaseInvoiceId: { not: invoice.id },
      invoice: { is: { status: { notIn: ['CANCELLED', 'VOIDED'] } } }
    }, select: { id: true } })
    if (duplicate) issues.add('INVOICE_SOURCE_ALREADY_BILLED')
  }
  let currencyTotals: PurchaseInvoiceIntegrityResult['currencyTotals'] = []
  try {
    if (invoice.laborFeeMinor < 0n || (invoice.laborFeeMinor === 0n) !== (invoice.laborFeeCurrencyCode === null)) throw new Error('INVALID_LABOR')
    const calculated = calculatePurchaseInvoiceTotals(moneyLines, invoice.laborFeeMinor > 0n && invoice.laborFeeCurrencyCode ? { currencyCode: invoice.laborFeeCurrencyCode, amountMinor: invoice.laborFeeMinor.toString() } : undefined)
    const stored = invoiceCurrencyTotals(invoice.currencyTotalsSnapshot)
    if (calculated.length !== stored.length || calculated.some((row, index) =>
      row.currencyCode !== stored[index].currencyCode ||
      row.grossMinor !== stored[index].grossMinor ||
      row.discountMinor !== stored[index].discountMinor ||
      row.taxMinor !== stored[index].taxMinor ||
      row.laborFeeMinor !== stored[index].laborFeeMinor ||
      row.totalMinor !== stored[index].totalMinor)) {
      issues.add('INVOICE_CURRENCY_TOTAL_MISMATCH')
    }
    currencyTotals = calculated.map((row) => ({ currencyCode: row.currencyCode,
      totalMinor: row.totalMinor }))
  } catch {
    issues.add('INVOICE_CURRENCY_TOTAL_MISMATCH')
  }
  const [invoiceMovements, journals, allocations, returns] = await Promise.all([
    tx.stockMovement.findFirst({ where: { tenantId: actor.tenantId, purchaseInvoiceId: invoice.id,
      OR: [
        { sourceType: { not: 'PURCHASE_RETURN' } }, { movementType: { not: 'PURCHASE_RETURN_ISSUE' } },
        { legalEntityId: { not: invoice.legalEntityId } }, { branchId: { not: invoice.branchId } },
        { purchaseReturnId: null }, { purchaseReturn: { isNot: { originalPurchaseInvoiceId: invoice.id, status: 'POSTED' } } },
        { quantityDeltaScaled: { gte: 0n } }, { baseQuantityDeltaScaled: { gte: 0n } }
      ] }, select: { id: true } }),
    tx.journalEntry.findMany({ where: { tenantId: actor.tenantId, purchaseInvoiceId: invoice.id },
      select: { id: true }, take: 2 }),
    !posted ? tx.paymentAllocation.findFirst({ where: { tenantId: actor.tenantId, purchaseInvoiceId: invoice.id }, select: { id: true } }) : null,
    !posted ? tx.purchaseReturn.findFirst({ where: { tenantId: actor.tenantId, originalPurchaseInvoiceId: invoice.id }, select: { id: true } }) : null
  ])
  if (invoiceMovements || (posted ? journals.length !== 1 : journals.length !== 0 || allocations !== null || returns !== null)) issues.add('INVOICE_SOURCE_INVALID')
  const verifiedJournal = posted ? await findVerifiedPurchaseInvoiceJournal(tx, actor, invoice) : null
  const payablesPosted = verifiedJournal !== null
  if (posted && !payablesPosted) issues.add('INVOICE_JOURNAL_INVALID')
  const missing = !posted ? await checkPurchasePayableAccountReadiness(tx, actor, {
    legalEntityId: invoice.legalEntityId, supplierPartyId: invoice.supplierPartyId,
    currencies: codes
  }) : []
  if (!posted && missing.length !== 0) issues.add('INVOICE_ACCOUNT_NOT_READY')
  for (const issue of await auditPurchaseInvoiceDraftIntegrity(tx, actor, invoice)) {
    issues.add(issue)
  }
  return { report: { invoiceId: invoice.id, status: invoice.status,
    valid: issues.size === 0, issues: [...issues].sort(),
    sourceReceiptId, payablesPosted, currencyTotals },
    receiptMovementIds: issues.size === 0 ? ledger.map(row => row.id) : [],
    journalCode: verifiedJournal?.entryCode ?? null }
}

export async function inspectPurchaseInvoiceIntegrity(tx: Tx, actor: PurchasingActor, invoice: Invoice): Promise<PurchaseInvoiceIntegrityResult> {
  return (await inspectPurchaseInvoiceIntegrityEvidence(tx, actor, invoice)).report
}

export type InvoiceJournal = Prisma.JournalEntryGetPayload<{ include: { lines: true } }>

export function purchaseInvoiceJournalHash(invoice: Invoice, journal: InvoiceJournal): string {
  return createHash('sha256').update(JSON.stringify([
    'purchase-invoice-journal-v1', purchaseInvoiceFingerprint(invoice),
    journal.tenantId, journal.legalEntityId, journal.branchId, journal.id, journal.entryCode,
    journal.accountingPeriodId, journal.accountingDate.toISOString(), journal.postedAt?.toISOString(),
    journal.postedById, journal.baseCurrencyCode, journal.baseDebitMinor.toString(),
    journal.baseCreditMinor.toString(), journal.postingRuleSetKey, journal.postingRuleVersion,
    journal.sourceAggregateVersion, journal.approvalReference,
    [...journal.lines].sort((a,b) => a.lineNumber-b.lineNumber).map(line => [
      line.id, line.lineKey, line.lineNumber, line.ledgerAccountId, line.partyAccountId,
      line.currencyCode, line.debitMinor.toString(), line.creditMinor.toString(),
      line.baseDebitMinor.toString(), line.baseCreditMinor.toString(), line.accountCodeSnapshot,
      line.accountTypeSnapshot, line.normalBalanceSnapshot, line.partyAccountCodeSnapshot,
      line.sourceDocumentType, line.sourceDocumentId, line.postingRuleId,
      line.postingRuleSetKey, line.postingRuleVersion, ...(line.currencyCode!==journal.baseCurrencyCode?purchaseFxProof(line):[])
    ])
  ])).digest('hex')
}

export async function findVerifiedPurchaseInvoiceJournal(tx: Tx, actor: PurchasingActor, invoice: Invoice): Promise<InvoiceJournal | null> {
  if (invoice.tenantId !== actor.tenantId || invoice.status !== 'POSTED' || !invoice.postedAt || !invoice.accountingDate || !invoice.postedById) return null
  const scope = { tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId, branchId: invoice.branchId }
  const rows = await tx.journalEntry.findMany({ where: { ...scope, purchaseInvoiceId: invoice.id },
    include: { lines: true }, take: 2 })
  if (rows.length !== 1) return null
  const j = rows[0]
  let totals: ReturnType<typeof invoiceCurrencyTotals>
  try { totals = invoiceCurrencyTotals(invoice.currencyTotalsSnapshot) } catch { return null }
  const tax = totals.length === 1 ? BigInt(totals[0].taxMinor) : 0n
  const labor = invoice.laborFeeMinor
  if (labor < 0n || (labor === 0n ? invoice.laborFeeCurrencyCode !== null : invoice.laborFeeCurrencyCode !== totals[0]?.currencyCode) || labor.toString() !== (totals[0]?.laborFeeMinor ?? '0')) return null
  const lineCount = (tax > 0n ? 3 : 2) + (labor > 0n ? 1 : 0)
  if (totals.length !== 1 || BigInt(totals[0].totalMinor) <= 0n ||
    j.status !== 'POSTED' || j.type !== 'AUTOMATIC' || j.sourceType !== 'PURCHASE_INVOICE' ||
    j.sourceDocumentId !== invoice.id || j.sourceDocumentNumber !== invoice.invoiceCode ||
    j.sourceAggregateVersion !== invoice.version || j.postingPurpose !== 'PRIMARY' || j.postingRevision !== 1 ||
    j.approvalReference !== invoice.approvalReference || !j.isSystemGenerated ||
    j.postedAt?.getTime() !== invoice.postedAt.getTime() || j.postedById !== invoice.postedById ||
    j.accountingDate.getTime() !== invoice.accountingDate.getTime() ||
    j.baseDebitMinor <= 0n ||
    j.baseCreditMinor !== j.baseDebitMinor || j.lineCount !== lineCount || j.postedLineCount !== lineCount || j.lines.length !== lineCount ||
    j.reversedAt || j.reversedById || !j.postingRuleSetKey || !j.postingRuleVersion ||
    j.lines.some(line => line.source !== 'POSTING_RULE' ||
      line.sourceDocumentId !== invoice.id || line.sourceDocumentType !== 'PURCHASE_INVOICE' ||
      !line.postingRuleId || line.postingRuleSetKey !== j.postingRuleSetKey || line.postingRuleVersion !== j.postingRuleVersion)) return null
  const debit = j.lines.find(line => line.lineNumber === 1)
  const credit = j.lines.find(line => line.lineNumber === 2)
  const fx=credit?journalPurchaseFx(credit,j.baseCurrencyCode):null
  if(!credit||!fx||credit.currencyCode!==totals[0].currencyCode||
    (fx.reference!==null&&credit.fxRateSource!==PURCHASE_FX_SOURCE)||
    (fx.effectiveAt&&fx.effectiveAt>j.accountingDate))return null
  let base:ReturnType<typeof splitPurchaseBase>
  const nominal=BigInt(totals[0].totalMinor)
  try {base=splitPurchaseBase(nominal-tax-labor,tax,labor,fx)}catch{return null}
  if(j.baseDebitMinor!==base.total||j.lines.some(l=>l.id!==credit.id&&
    (l.currencyCode!==j.baseCurrencyCode||!journalPurchaseFx(l,j.baseCurrencyCode)||l.debitMinor!==l.baseDebitMinor||l.creditMinor!==l.baseCreditMinor)))return null
  if (!debit || !credit || debit.ledgerAccountId === credit.ledgerAccountId || debit.partyAccountId !== null ||
    !credit.partyAccountId || debit.lineKey!=='INVENTORY'||credit.lineKey!=='PAYABLE'||debit.debitMinor !== base.inventory || debit.creditMinor !== 0n ||
    credit.debitMinor !== 0n || credit.creditMinor !== nominal||credit.baseDebitMinor!==0n||credit.baseCreditMinor!==base.total ||
    debit.accountTypeSnapshot !== 'ASSET' || debit.normalBalanceSnapshot !== 'DEBIT' ||
    credit.accountTypeSnapshot !== 'LIABILITY' || credit.normalBalanceSnapshot !== 'CREDIT') return null
  if (tax > 0n) {
    const taxLine = j.lines.find(line => line.lineNumber === 3)
    if (!taxLine || taxLine.lineKey !== 'RECOVERABLE_TAX' || taxLine.partyAccountId !== null ||
      taxLine.ledgerAccountId === debit.ledgerAccountId || taxLine.ledgerAccountId === credit.ledgerAccountId ||
      taxLine.debitMinor !== base.tax || taxLine.creditMinor !== 0n || taxLine.accountTypeSnapshot !== 'ASSET' ||
      taxLine.normalBalanceSnapshot !== 'DEBIT') return null
  }
  if (labor > 0n) {
    const feeLine = j.lines.find(line => line.lineNumber === lineCount)
    if (!feeLine || feeLine.lineKey !== 'LABOR_EXPENSE' || feeLine.partyAccountId !== null || feeLine.debitMinor !== base.labor || feeLine.creditMinor !== 0n || feeLine.accountTypeSnapshot !== 'EXPENSE' || feeLine.normalBalanceSnapshot !== 'DEBIT' || j.lines.some(line => line.id !== feeLine.id && line.ledgerAccountId === feeLine.ledgerAccountId)) return null
  }
  const payable = await tx.partyAccount.findFirst({ where: { tenantId: actor.tenantId,
    legalEntityId: invoice.legalEntityId, id: credit.partyAccountId, partyId: invoice.supplierPartyId,
    accountType: 'PAYABLE', currencyCode: totals[0].currencyCode }, select: { id: true } })
  const digest = purchaseInvoiceJournalHash(invoice, j)
  if (!payable || j.postingHash !== digest || j.calculationHash !== purchaseInvoiceFingerprint(invoice)) return null
  const expected = [
    { resourceType: 'PURCHASE_INVOICE', resourceId: invoice.id, actionCode: 'PURCHASE_INVOICE_POST', version: 3 },
    { resourceType: 'JOURNAL_ENTRY', resourceId: j.id, actionCode: 'PURCHASE_INVOICE_JOURNAL_POST', version: 1 }
  ]
  const events = await tx.auditEvent.findMany({ where: { ...scope,
    OR: expected.map(e => ({ resourceType: e.resourceType, resourceId: e.resourceId,
      actionCode: e.actionCode, resourceVersionAfter: e.version })),
    actorUserId: invoice.postedById, outcome: 'SUCCESS', isFinancialEvent: true,
    occurredAt: { gte: invoice.postedAt } }, select: { resourceType: true, resourceId: true, actionCode: true,
    resourceVersionAfter: true, afterStateHash: true, eventHash: true, chainKey: true,
    chainSequence: true, previousEventHash: true }, take: 3 })
  if (events.length !== expected.length) return null
  const predecessorQueries = events.filter(event => event.chainSequence > 1n)
    .map(event => ({ chainKey: event.chainKey, chainSequence: event.chainSequence - 1n }))
  const predecessors = predecessorQueries.length ? await tx.auditEvent.findMany({ where: {
    tenantId: actor.tenantId, OR: predecessorQueries
  }, select: { chainKey: true, chainSequence: true, eventHash: true }, take: 3 }) : []
  for (const e of expected) {
    const matching = events.filter(event => event.resourceType === e.resourceType && event.resourceId === e.resourceId &&
      event.actionCode === e.actionCode && event.resourceVersionAfter === e.version)
    const event = matching[0]
    if (matching.length !== 1 || !event.eventHash || event.afterStateHash !== createHash('sha256')
      .update(JSON.stringify({ lineFingerprint: digest, status: 'POSTED', version: e.version })).digest('hex')) return null
    const previous = predecessors.filter(row => row.chainKey === event.chainKey && row.chainSequence === event.chainSequence - 1n)
    if (event.chainSequence < 1n || (event.chainSequence === 1n ? event.previousEventHash !== null :
      previous.length !== 1 || previous[0].eventHash !== event.previousEventHash)) return null
  }
  return j
}

export async function verifyPurchaseInvoiceJournal(tx: Tx, actor: PurchasingActor, invoice: Invoice): Promise<boolean> {
  return (await findVerifiedPurchaseInvoiceJournal(tx, actor, invoice)) !== null
}
