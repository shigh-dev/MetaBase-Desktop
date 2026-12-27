// src/main/modules/sales/sales.invoices.posting.ts
import { readSalesFx, convertSalesMinor, salesFxFields, journalSalesFx, salesFxProof, ledgerSupportsCurrency, SALES_FX_SOURCE } from './sales.exchange-rate.service'
import { OperationFault } from '../../platform/ipc/operation-fault'
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { requireAccountingDevice } from '../accounting/accounting.access'
import { MAX_ACCOUNTING_MINOR } from '../../../shared/contracts/accounting/accounting-common'
import { isInventoryRecord } from '../../../shared/contracts/inventory-validation'
import type { SalesInvoiceReadinessIssue, PostSalesInvoiceRequest } from '../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'
import type { SalesActor } from './sales.permission-definitions'
import { localSalesOwnerBlocker } from './sales.orders.lifecycle.approval'
import { inspectSalesInvoiceApprovalEvidence, salesInvoiceApprovalDigest } from './sales.invoices.readiness.approval'
import { inspectSalesInvoiceSource } from './sales.invoices.readiness.integrity'
import { verifySalesInvoiceDraftTax } from './sales.invoices.readiness.tax'
import { verifyAppliedSalesDeliveryApproval } from './sales.deliveries.posting.approval'
import { salesInvoiceSummary } from './sales.invoices.data'
import { inspectJournalIntegrityTotals } from '../accounting/accounting.journals.integrity.logic'

type Tx = Prisma.TransactionClient
type Invoice = Prisma.SalesInvoiceGetPayload<{ include: { lines: true; currencyTotals: true } }>
type Journal = Prisma.JournalEntryGetPayload<{ include: { lines: true } }>
const hash = (value: unknown): string => createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex')
const blocked = (blocker: SalesInvoiceReadinessIssue) => ({ blocker } as const)

export function salesJournalAmounts(revenue: bigint, cost: bigint): { debit: bigint; credit: bigint } {
  if (revenue <= 0n || cost <= 0n || revenue + cost > MAX_ACCOUNTING_MINOR) throw new RpcFault('CONFLICT')
  return { debit: revenue + cost, credit: revenue + cost }
}

async function verifiedDeliveryCost(tx: Tx, invoice: Invoice, currencyCode: string) {
  if (!invoice.deliveryNoteId) return null
  const scope = { tenantId: invoice.tenantId, legalEntityId: invoice.legalEntityId, branchId: invoice.branchId }
  const note = await tx.deliveryNote.findFirst({ where: { ...scope, id: invoice.deliveryNoteId }, include: { lines: true } })
  if (!note || note.status !== 'POSTED' || !note.postedAt || note.lines.length !== invoice.lines.length) return null
  const [moves, audits] = await Promise.all([
    tx.stockMovement.findMany({ where: { ...scope, sourceType: 'DELIVERY_NOTE', sourceDocumentId: note.id, movementType: 'SALES_ISSUE' }, take: 101 }),
    tx.auditEvent.findMany({ where: { ...scope, resourceType: 'DELIVERY_NOTE', resourceId: note.id, actionCode: 'SALES_DELIVERY_POST_STOCK', outcome: 'SUCCESS' }, take: 2 })
  ])
  const event = audits[0], snapshot = event?.afterSnapshot
  if (moves.length !== invoice.lines.length || audits.length !== 1 || !isInventoryRecord(snapshot) ||
    snapshot.status !== 'POSTED' || snapshot.version !== note.version || snapshot.sourceOrderId !== invoice.salesOrderId ||
    event.resourceVersionAfter !== note.version || event.afterStateHash !== hash(snapshot) ||
    !Array.isArray(snapshot.costEvidence) || snapshot.costEvidence.length !== moves.length ||
    !Array.isArray(snapshot.stockMovementIds) || snapshot.stockMovementIds.length !== moves.length ||
    new Set(snapshot.stockMovementIds).size !== moves.length) return null
  let amount = 0n
  const ids: string[] = []
  for (const line of invoice.lines) {
    const delivered = note.lines.find(row => row.id === line.deliveryNoteLineId)
    const move = moves.find(row => row.id === delivered?.sourceStockMovementId)
    if (!move || !delivered || ids.includes(move.id) || !snapshot.stockMovementIds.includes(move.id) ||
      move.eventId !== delivered.sourceStockMovementEventId || move.sourceLineKey !== delivered.lineKey ||
      move.totalCostMinor === null || move.totalCostMinor < 0n || move.costCurrencyCode !== currencyCode ||
      move.valuationMethodSnapshot !== 'WEIGHTED_AVERAGE' || move.quantityDeltaScaled >= 0n ||
      move.productId !== line.productId || move.productVariantId !== line.productVariantId || move.warehouseId !== line.warehouseId) return null
    const matches = snapshot.costEvidence.filter((value: unknown) => isInventoryRecord(value) && value.movementId === move.id)
    const evidence: unknown = matches[0]
    if (matches.length !== 1 || !isInventoryRecord(evidence) || evidence.eventId !== move.eventId ||
      evidence.totalCostMinor !== move.totalCostMinor.toString() || evidence.currencyCode !== currencyCode ||
      evidence.valuationMethod !== 'WEIGHTED_AVERAGE' || evidence.quantityDeltaScaled !== move.quantityDeltaScaled.toString() ||
      evidence.quantityScale !== move.quantityScale) return null
    amount += move.totalCostMinor
    ids.push(move.id)
  }
  return { amount, ids: ids.sort(), note }
}

async function verifiedCost(tx:Tx,invoice:Invoice,currencyCode:string) {
  if(!invoice.deliveryNoteId)return null
  const noteIds=[...new Set(invoice.lines.flatMap(line=>line.deliveryNoteId?[line.deliveryNoteId]:[]))]
  if(!noteIds.includes(invoice.deliveryNoteId)||invoice.lines.some(line=>!line.deliveryNoteId))return null
  const parts: NonNullable<Awaited<ReturnType<typeof verifiedDeliveryCost>>>[]=[]
  for(const deliveryNoteId of noteIds){
    const part=await verifiedDeliveryCost(tx,{...invoice,deliveryNoteId,lines:invoice.lines.filter(line=>line.deliveryNoteId===deliveryNoteId)},currencyCode)
    if(!part)return null
    parts.push(part)
  }
  const ids=parts.flatMap(part=>part.ids).sort()
  if(ids.length!==invoice.lines.length||new Set(ids).size!==ids.length)return null
  return {amount:parts.reduce((sum,part)=>sum+part.amount,0n),ids,notes:parts.map(part=>part.note)}
}

export async function planSalesInvoicePosting(tx: Tx, actor: SalesActor, invoice: Invoice, now: Date) {
  if (invoice.tenantId !== actor.tenantId || invoice.status !== 'APPROVED' || invoice.version !== 2 ||
    invoice.source !== 'DELIVERY_NOTE' || !invoice.customerPartyId || !invoice.deliveryNoteId || !invoice.salesOrderId ||
    !invoice.approvalReference?.startsWith('LOCAL-SI:') || invoice.approvedById !== actor.userId || !invoice.approvedAt ||
    invoice.approvedAt > now || invoice.invoiceDate > now || invoice.postedAt || invoice.postedById || invoice.accountingDate ||
    invoice.cancelledAt || invoice.voidedAt || invoice.rejectedAt || invoice.postedLineCount !== 0 ||
    invoice.creditCheckPassed !== true || invoice.lines.some(line => line.version !== 2 || !line.isStockItem || line.requiresLotTracking || line.requiresSerialTracking || line.requiresExpiryCheck) ||
    verifySalesInvoiceDraftTax(invoice).issues.length || !await inspectSalesInvoiceApprovalEvidence(tx, actor, invoice)) return blocked('POSTING_INVOICE_INVALID')
  if (await localSalesOwnerBlocker(tx, actor, invoice.legalEntityId, invoice.branchId)) return blocked('LOCAL_OWNER_REQUIRED')
  try { await requireAccountingDevice(tx, actor, invoice.legalEntityId, invoice.branchId) }
  catch (error: unknown) { if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return blocked('POSTING_PERMISSION_REQUIRED'); throw error }
  const scope = { tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId }
  const settings = await tx.legalEntitySettings.findFirst({ where: scope, select: { functionalCurrencyCode: true } })
  const total = invoice.currencyTotals[0]
  if (invoice.currencyTotals.length !== 1 || !total || !settings) return blocked('POSTING_BASE_CURRENCY_REQUIRED')
  const currencyCode = total.currencyCode, revenue = total.totalAmountMinor
  const fx=await readSalesFx(tx,scope,currencyCode,now)
  const baseRevenue=convertSalesMinor(revenue,fx),baseCurrencyCode=fx.baseCurrencyCode
  const source = await inspectSalesInvoiceSource(tx, actor, invoice)
  if (!source.sourceVerified || !source.stockVerified || !source.auditFound || !source.orderVerified || !source.costEvidencePresent) return blocked('POSTING_COST_INVALID')
  const cost = await verifiedCost(tx, invoice, baseCurrencyCode)
  if (!cost || revenue <= 0n || cost.amount <= 0n || baseRevenue <= 0n || baseRevenue + cost.amount > MAX_ACCOUNTING_MINOR) return blocked('POSTING_COST_INVALID')
  try { for(const note of cost.notes)await verifyAppliedSalesDeliveryApproval(tx, actor, note) }
  catch (error: unknown) { if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return blocked('POSTING_COST_INVALID'); throw error }
  const journalConflict = await tx.journalEntry.count({ where: { ...scope, OR: [
    { salesInvoiceId: invoice.id }, { sourceType: 'SALES_INVOICE', sourceDocumentId: invoice.id },
    { sourceDocumentId: {in:cost.notes.map(note=>note.id)} }, { stockMovementId: { in: cost.ids } }, { sourceDocumentId: { in: cost.ids } }
  ] } })
  if (journalConflict || await tx.salesInvoice.count({ where: { ...scope, id: { not: invoice.id }, OR:[{deliveryNoteId:{in:cost.notes.map(note=>note.id)}},{lines:{some:{deliveryNoteId:{in:cost.notes.map(note=>note.id)}}}}] } })) return blocked('POSTING_JOURNAL_CONFLICT')
  const periods = await tx.accountingPeriod.findMany({ where: { ...scope, status: 'OPEN', startsAt: { lte: now }, endsAt: { gt: now } }, take: 2 })
  const period = periods[0]
  if (periods.length !== 1 || !period || period.type !== 'REGULAR' || !period.allowAutomaticPosting ||
    period.baseCurrencyCode !== baseCurrencyCode || !period.openedAt || !period.openedById || period.openedAt > now ||
    period.expectedEntryCount < period.postedEntryCount || period.postedEntryCount < 0n || period.expectedEntryCount >= MAX_ACCOUNTING_MINOR || period.version >= 2147483647) return blocked('POSTING_PERIOD_REQUIRED')
  if (!await tx.fiscalYear.findFirst({ where: { ...scope, id: period.fiscalYearId, status: 'OPEN', startsAt: { lte: period.startsAt }, endsAt: { gte: period.endsAt } }, select: { id: true } })) return blocked('POSTING_PERIOD_REQUIRED')
  const rules = await tx.postingRule.findMany({ where: { ...scope, sourceType: 'SALES_INVOICE', status: 'ACTIVE', postingPurpose: 'PRIMARY', effectiveFrom: { lte: now },
    AND: [{ OR: [{ branchId: null }, { branchId: invoice.branchId }] }, { OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: now } }] }] }, take: 5 })
  const ar = rules.find(rule => rule.side === 'DEBIT' && rule.amountSource === 'TOTAL_AMOUNT')
  const rev = rules.find(rule => rule.side === 'CREDIT' && rule.amountSource === 'TOTAL_AMOUNT')
  const cogs = rules.find(rule => rule.side === 'DEBIT' && rule.amountSource === 'COST_AMOUNT')
  const inv = rules.find(rule => rule.side === 'CREDIT' && rule.amountSource === 'COST_AMOUNT')
  if (rules.length !== 4 || !ar || !rev || !cogs || !inv || new Set(rules.map(rule => rule.ledgerAccountId)).size !== 4 ||
    new Set(rules.map(rule => rule.lineNumber)).size !== 4 || rules.some(rule => !rule.ledgerAccountId || rule.ruleSetKey !== ar.ruleSetKey ||
      rule.ruleVersion !== ar.ruleVersion || rule.branchId !== ar.branchId || rule.archivedAt || !rule.approvedAt || rule.approvedAt > now ||
      !rule.approvedById || !rule.approvalReference || !rule.activatedAt || rule.activatedAt > now || rule.accountSource !== 'FIXED' ||
      rule.appliesToReturns || rule.appliesToReversals || !rule.requireNonNegativeAmount || rule.requiresPartyAccount !== (rule.id === ar.id) ||
      rule.transactionTypeKey || rule.documentSubtypeKey || rule.taxCategoryCode || rule.paymentMethodCode || rule.productCategoryCode ||
      rule.matchingConditions !== null || rule.calculationSettings !== null || rule.accountResolutionSettings !== null)) return blocked('POSTING_RULES_REQUIRED')
  const [receivable, income, expense, inventory, party] = await Promise.all([
    tx.ledgerAccount.findFirst({ where: { ...scope, id: ar.ledgerAccountId! } }),
    tx.ledgerAccount.findFirst({ where: { ...scope, id: rev.ledgerAccountId! } }),
    tx.ledgerAccount.findFirst({ where: { ...scope, id: cogs.ledgerAccountId! } }),
    tx.ledgerAccount.findFirst({ where: { ...scope, id: inv.ledgerAccountId! } }),
    tx.partyAccount.findMany({ where: { ...scope, partyId: invoice.customerPartyId, currencyCode, accountType: 'RECEIVABLE', status: 'ACTIVE', archivedAt: null }, take: 2 })
  ])
  const account = party[0]
  if (!receivable || !income || !expense || !inventory || party.length !== 1 || !account || account.ledgerAccountId !== receivable.id ||
    account.requireCreditApproval || account.holdReasonCode || account.version >= 2147483647 || !receivable.requiresPartyAccount ||
    receivable.type !== 'ASSET' || receivable.normalBalance !== 'DEBIT' || income.type !== 'REVENUE' || income.normalBalance !== 'CREDIT' ||
    expense.type !== 'COST_OF_GOODS_SOLD' || expense.normalBalance !== 'DEBIT' || inventory.type !== 'ASSET' || inventory.normalBalance !== 'DEBIT' ||
    [income, expense, inventory].some(row => row.requiresPartyAccount) ||
    [receivable, income, expense, inventory].some(row => row.status !== 'ACTIVE' || row.archivedAt || !row.isPostable || !row.allowAutomaticPosting ||
      row.isCashAccount || row.isBankAccount || row.isTaxAccount || row.requiresBankReconciliation || row.version >= 2147483647 ||
      !ledgerSupportsCurrency(row,row.id===receivable.id?currencyCode:baseCurrencyCode,baseCurrencyCode))) return blocked('POSTING_ACCOUNTS_REQUIRED')
  const mismatchedPurchases = await tx.journalLine.count({ where: { ...scope, lineKey: 'INVENTORY', sourceDocumentType: { in: ['PURCHASE_INVOICE', 'OPENING_BALANCE'] },
    ledgerAccountId: { not: inventory.id }, entry: { is: { sourceType: { in: ['PURCHASE_INVOICE', 'OPENING_BALANCE'] }, status: 'POSTED' } } } })
  const matchedPurchases = await tx.journalLine.count({ where: { ...scope, lineKey: 'INVENTORY', sourceDocumentType: { in: ['PURCHASE_INVOICE', 'OPENING_BALANCE'] },
    ledgerAccountId: inventory.id, debitMinor: { gt: 0n }, entry: { is: { sourceType: { in: ['PURCHASE_INVOICE', 'OPENING_BALANCE'] }, status: 'POSTED' } } } })
  if (mismatchedPurchases || !matchedPurchases) return blocked('POSTING_ACCOUNTS_REQUIRED')
  if (await tx.partyCreditTerm.count({ where: { ...scope, partyId: invoice.customerPartyId, accountType: 'RECEIVABLE', status: { in: ['DRAFT','ACTIVE','SUSPENDED'] } } })) return blocked('LOCAL_CREDIT_POLICY_EXISTS')
  const rows = [
    { key: 'RECEIVABLE', account: receivable, rule: ar, party: account, debit: revenue, credit: 0n, currencyCode, baseDebit:baseRevenue,baseCredit:0n },
    { key: 'REVENUE', account: income, rule: rev, party: null, debit: 0n, credit: baseRevenue, currencyCode:baseCurrencyCode,baseDebit:0n,baseCredit:baseRevenue },
    { key: 'COST_OF_GOODS_SOLD', account: expense, rule: cogs, party: null, debit: cost.amount, credit: 0n, currencyCode:baseCurrencyCode,baseDebit:cost.amount,baseCredit:0n },
    { key: 'INVENTORY', account: inventory, rule: inv, party: null, debit: 0n, credit: cost.amount, currencyCode:baseCurrencyCode,baseDebit:0n,baseCredit:cost.amount }
  ]
  return { blocker: null, scope, currencyCode, baseCurrencyCode, baseRevenue, fx, revenue, cost, rows, period, account, ruleSetKey: ar.ruleSetKey, ruleVersion: ar.ruleVersion } as const
}

function journalHash(invoice: Invoice, journal: Journal): string {
  return hash({ invoice: salesInvoiceApprovalDigest(invoice), id: journal.id, entryCode: journal.entryCode, sourceVersion: journal.sourceAggregateVersion,
    period: journal.accountingPeriodId, currency: journal.baseCurrencyCode, date: journal.accountingDate.toISOString(),
    debit: journal.baseDebitMinor.toString(), credit: journal.baseCreditMinor.toString(),
    lines: [...journal.lines].sort((a,b) => a.lineNumber - b.lineNumber).map(row => [row.lineKey, row.lineNumber, row.ledgerAccountId, row.partyAccountId,
      row.currencyCode, row.debitMinor.toString(), row.creditMinor.toString(), row.baseDebitMinor.toString(), row.baseCreditMinor.toString(), row.postingRuleId, ...(row.currencyCode!==journal.baseCurrencyCode?salesFxProof(row):[])]) })
}

export async function verifyPostedSalesJournal(tx: Tx, actor: SalesActor, invoice: Invoice): Promise<string | null> {
  if (invoice.status !== 'POSTED' || !invoice.postedAt || !invoice.postedById || invoice.postedLineCount !== invoice.lines.length ||
    invoice.lines.some(line => line.status !== 'POSTED' || !line.postedAt) || verifySalesInvoiceDraftTax(invoice).issues.length ||
    !await inspectSalesInvoiceApprovalEvidence(tx, actor, invoice)) return null
  const scope = { tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId, branchId: invoice.branchId }
  const journals = await tx.journalEntry.findMany({ where: { ...scope, OR: [{ salesInvoiceId: invoice.id }, { sourceType: 'SALES_INVOICE', sourceDocumentId: invoice.id }] }, include: { lines: true }, take: 2 })
  const journal = journals[0]
  if (journals.length !== 1 || !journal || journal.status !== 'POSTED' || journal.sourceType !== 'SALES_INVOICE' || journal.salesInvoiceId !== invoice.id ||
    journal.sourceDocumentId !== invoice.id || journal.sourceAggregateVersion !== invoice.version || journal.lineCount !== 4 ||
    journal.postedById !== invoice.postedById || journal.calculationHash !== salesInvoiceApprovalDigest(invoice) ||
    journal.postingHash !== journalHash(invoice, journal) || !inspectJournalIntegrityTotals(journal).balanced) return null
  const cost = await verifiedCost(tx, invoice, journal.baseCurrencyCode)
  const revenue = invoice.currencyTotals[0]?.totalAmountMinor
  const ar=journal.lines.find(l=>l.lineKey==='RECEIVABLE')
  const fx=ar?journalSalesFx(ar,journal.baseCurrencyCode):null
  if(!ar||!fx||ar.currencyCode!==invoice.currencyTotals[0]?.currencyCode||
    (fx.reference!==null&&ar.fxRateSource!==SALES_FX_SOURCE))return null
  const baseRevenue=revenue===undefined?0n:convertSalesMinor(revenue,fx)
  if (!cost || invoice.currencyTotals.length !== 1 ||
    revenue === undefined || revenue <= 0n || baseRevenue<=0n || cost.amount <= 0n || journal.baseDebitMinor !== baseRevenue + cost.amount ||
    new Set(journal.lines.map(line => line.ledgerAccountId)).size !== 4) return null
  const expected = new Map<string, readonly [bigint, bigint]>([
    ['RECEIVABLE', [revenue, 0n]], ['REVENUE', [0n, baseRevenue]],
    ['COST_OF_GOODS_SOLD', [cost.amount, 0n]], ['INVENTORY', [0n, cost.amount]]
  ])
  if (journal.lines.some(line => { const amount = expected.get(line.lineKey); return !amount || line.debitMinor !== amount[0] ||
    line.creditMinor !== amount[1] || line.currencyCode!==(line.lineKey==='RECEIVABLE'?ar.currencyCode:journal.baseCurrencyCode) || (line.lineKey === 'RECEIVABLE' ? !line.partyAccountId : line.partyAccountId !== null) })) return null
  const events = await tx.auditEvent.findMany({ where: { ...scope, resourceType: 'SALES_INVOICE', resourceId: invoice.id, actionCode: 'SALES_INVOICE_POST', outcome: 'SUCCESS' }, take: 2 })
  const event = events[0], snapshot = event?.afterSnapshot
  if (events.length !== 1 || !isInventoryRecord(snapshot) || snapshot.journalId !== journal.id || snapshot.postingHash !== journal.postingHash ||
    snapshot.version !== invoice.version || event.resourceVersionAfter !== invoice.version || event.actorUserId !== invoice.postedById || snapshot.status !== 'POSTED' || event.afterStateHash !== hash(snapshot)) return null
  return journal.entryCode
}

async function appendPostingAudit(tx: Tx, actor: SalesActor, invoice: Invoice, journal: Journal, postingHash: string): Promise<void> {
  const chainKey = `sales.invoices.posting.v1:desktop:${actor.deviceId}`, originNodeKey = `desktop:${actor.deviceId}`
  const last = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, chainKey }, select: { chainSequence: true, eventHash: true }, orderBy: { chainSequence: 'desc' } })
  const chainSequence = (last?.chainSequence ?? 0n) + 1n
  if (chainSequence > MAX_ACCOUNTING_MINOR) throw new RpcFault('CONFLICT')
  const eventId = randomUUID(), occurredAt = new Date(), actionCode = 'SALES_INVOICE_POST'
  const beforeSnapshot = { status: 'APPROVED', version: invoice.version - 1 }
  const afterSnapshot = { status: 'POSTED', version: invoice.version, journalId: journal.id, postingHash }
  const changedFieldsSnapshot = { names: ['status','version','postedAt','postedById','accountingDate','journalEntry'] }
  const previousEventHash = last?.eventHash ?? null
  const envelope = { eventId, tenantId: actor.tenantId, chainKey, originNodeKey, chainSequence: chainSequence.toString(), previousEventHash,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId, actionCode, resourceId: invoice.id, occurredAt: occurredAt.toISOString(), beforeSnapshot, afterSnapshot, changedFieldsSnapshot }
  await tx.auditEvent.create({ data: { eventId, tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId, branchId: invoice.branchId,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId, actorKind: 'USER', category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP', actionCode,
    resourceType: 'SALES_INVOICE', resourceId: invoice.id, resourceLegalEntityId: invoice.legalEntityId, resourceBranchId: invoice.branchId,
    resourceVersionBefore: invoice.version - 1, resourceVersionAfter: invoice.version, beforeSnapshot, afterSnapshot, changedFieldsSnapshot,
    hasFieldChanges: true, beforeStateHash: hash(beforeSnapshot), afterStateHash: hash(afterSnapshot), changeSetHash: hash(changedFieldsSnapshot),
    containsPersonalData: false, containsSensitiveData: false, isFinancialEvent: true, sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'sales.invoices.posting.v1', payloadRedacted: true, payloadOmitted: false, originNodeKey, originDeviceId: actor.deviceId,
    chainKey, chainSequence, previousEventHash, eventHash: hash(envelope), hashAlgorithm: 'SHA-256', canonicalizationVersion: 1,
    metadata: { financialPosting: true, stockPosting: false }, occurredAt } })
}

export async function postSalesInvoice(tx: Tx, actor: SalesActor, invoice: Invoice, request: PostSalesInvoiceRequest) {
  if (request.confirmed !== true || request.invoiceId !== invoice.id || request.legalEntityId !== invoice.legalEntityId || request.branchId !== invoice.branchId || invoice.tenantId !== actor.tenantId) throw new RpcFault('INVALID_PAYLOAD')
  if (invoice.status === 'POSTED' && invoice.version === request.version + 1 && invoice.postedById === actor.userId) {
    if (!await verifyPostedSalesJournal(tx, actor, invoice)) throw new RpcFault('CONFLICT')
    return salesInvoiceSummary(invoice)
  }
  if (invoice.version !== request.version) throw new RpcFault('CONFLICT')
  const now = new Date(), plan = await planSalesInvoicePosting(tx, actor, invoice, now)
  if (plan.blocker !== null) {
    const code = plan.blocker === 'POSTING_PERMISSION_REQUIRED' || plan.blocker === 'LOCAL_OWNER_REQUIRED'
      ? 'ACCESS_DENIED' : 'CONFLICT'
    throw new OperationFault(code, plan.blocker)
  }
  const { scope, currencyCode, baseCurrencyCode, baseRevenue, fx, revenue, cost, rows, period, account, ruleSetKey, ruleVersion } = plan
  const total = salesJournalAmounts(baseRevenue, cost.amount)
  const codes = await tx.$queryRaw<{ maximum: string }[]>(Prisma.sql`
    SELECT CAST(COALESCE(MAX(CAST(substr(entryCode, 5) AS INTEGER)), 0) AS TEXT) AS maximum
    FROM JournalEntry WHERE tenantId = ${scope.tenantId} AND legalEntityId = ${scope.legalEntityId}
      AND entryCode GLOB 'SIJ-*' AND length(substr(entryCode, 5)) BETWEEN 1 AND 12
      AND substr(entryCode, 5) NOT GLOB '*[^0-9]*'
  `)
  const maximum = codes[0]?.maximum
  if (typeof maximum !== 'string' || !/^\d{1,12}$/.test(maximum) || BigInt(maximum) >= 999999999999n) throw new RpcFault('CONFLICT')
  const entryCode = `SIJ-${(BigInt(maximum)+1n).toString().padStart(6,'0')}`
  const journal = await tx.journalEntry.create({ data: { ...scope, branchId: invoice.branchId, accountingPeriodId: period.id, baseCurrencyCode, entryCode,
    type: 'AUTOMATIC', status: 'POSTED', sourceType: 'SALES_INVOICE', postingPurpose: 'PRIMARY', postingRevision: 1,
    sourceDocumentId: invoice.id, sourceDocumentNumber: invoice.invoiceCode, sourceAggregateVersion: invoice.version + 1, salesInvoiceId: invoice.id,
    description: invoice.invoiceCode, accountingDate: now, documentDate: invoice.invoiceDate, effectiveAt: now,
    baseDebitMinor: total.debit, baseCreditMinor: total.credit, lineCount: 4, postedLineCount: 4,
    sourceCurrencyTotalsSnapshot: [{ currencyCode, totalMinor: revenue.toString(), costMinor: cost.amount.toString(), ...(fx.reference?{baseCurrencyCode,baseTotalMinor:baseRevenue.toString(),fxRateReference:fx.reference}: {}) }],
    requiresApproval: true, isSystemGenerated: true, postingRuleSetKey: ruleSetKey, postingRuleVersion: ruleVersion,
    calculationHash: salesInvoiceApprovalDigest(invoice), idempotencyKey: `sales-invoice-post:${invoice.id}`, approvedById: invoice.approvedById,
    approvedAt: invoice.approvedAt, approvalReference: invoice.approvalReference, postedById: actor.userId, postedAt: now,
    createdById: actor.userId, updatedById: actor.userId, originDeviceId: actor.deviceId }, select: { id: true } })
  const inserted = await tx.journalLine.createMany({ data: rows.map((row, index) => ({ ...scope, journalEntryId: journal.id, ledgerAccountId: row.account.id,
    partyAccountId: row.party?.id ?? null, currencyCode:row.currencyCode, ...(row.key==='RECEIVABLE'?salesFxFields(fx):{}), lineKey: row.key, lineNumber: index+1, source: 'POSTING_RULE' as const,
    debitMinor: row.debit, creditMinor: row.credit, baseDebitMinor: row.baseDebit, baseCreditMinor: row.baseCredit, accountCodeSnapshot: row.account.code,
    accountNameSnapshot: row.account.name, accountTypeSnapshot: row.account.type, normalBalanceSnapshot: row.account.normalBalance,
    partyAccountCodeSnapshot: row.party?.accountCode ?? null, sourceDocumentType: 'SALES_INVOICE', sourceDocumentId: invoice.id,
    postingRuleId: row.rule.id, postingRuleSetKey: row.rule.ruleSetKey, postingRuleVersion: row.rule.ruleVersion,
    isSystemGenerated: true, originDeviceId: actor.deviceId, createdById: actor.userId })) })
  if (inserted.count !== 4) throw new RpcFault('CONFLICT')
  const branchScope = { ...scope, branchId: invoice.branchId }
  const lines = await tx.salesInvoiceLine.updateMany({ where: { ...branchScope, salesInvoiceId: invoice.id, status: 'APPROVED', version: 2, postedAt: null },
    data: { status: 'POSTED', postedAt: now, updatedById: actor.userId, version: { increment: 1 } } })
  if (lines.count !== invoice.lines.length) throw new RpcFault('CONFLICT')
  const updated = await tx.salesInvoice.updateMany({ where: { ...branchScope, id: invoice.id, status: 'APPROVED', version: request.version, postedAt: null, postedLineCount: 0 },
    data: { status: 'POSTED', postedAt: now, accountingDate: now, postedById: actor.userId, postedLineCount: lines.count, updatedById: actor.userId, version: { increment: 1 } } })
  if (updated.count !== 1) throw new RpcFault('CONFLICT')
  const periodChanged = await tx.accountingPeriod.updateMany({ where: { ...scope, id: period.id, version: period.version, status: 'OPEN', allowAutomaticPosting: true },
    data: { expectedEntryCount: { increment: 1n }, postedEntryCount: { increment: 1n }, lastJournalEntryId: journal.id, lastJournalPostedAt: now, updatedById: actor.userId, version: { increment: 1 } } })
  if (periodChanged.count !== 1) throw new RpcFault('CONFLICT')
  for (const row of rows) {
    const changed = await tx.ledgerAccount.updateMany({ where: { ...scope, id: row.account.id, version: row.account.version, status: 'ACTIVE', allowAutomaticPosting: true },
      data: { lastPostedAt: now, updatedById: actor.userId, version: { increment: 1 } } })
    if (changed.count !== 1) throw new RpcFault('CONFLICT')
  }
  const partyChanged = await tx.partyAccount.updateMany({ where: { ...scope, id: account.id, version: account.version, status: 'ACTIVE', ledgerAccountId: account.ledgerAccountId },
    data: { lastActivityAt: now, updatedById: actor.userId, version: { increment: 1 } } })
  if (partyChanged.count !== 1) throw new RpcFault('CONFLICT')
  const posted = await tx.salesInvoice.findFirst({ where: { ...branchScope, id: invoice.id }, include: { lines: true, currencyTotals: true } })
  const saved = await tx.journalEntry.findFirst({ where: { ...scope, id: journal.id }, include: { lines: true } })
  if (!posted || !saved || salesInvoiceApprovalDigest(posted) !== salesInvoiceApprovalDigest(invoice)) throw new RpcFault('CONFLICT')
  const postingHash = journalHash(posted, saved)
  const hashChanged = await tx.journalEntry.updateMany({ where: { ...scope, id: journal.id, status: 'POSTED', postingHash: null }, data: { postingHash } })
  if (hashChanged.count !== 1) throw new RpcFault('CONFLICT')
  await appendPostingAudit(tx, actor, posted, saved, postingHash)
  if (!await verifyPostedSalesJournal(tx, actor, posted)) throw new RpcFault('CONFLICT')
  return salesInvoiceSummary(posted)
}
