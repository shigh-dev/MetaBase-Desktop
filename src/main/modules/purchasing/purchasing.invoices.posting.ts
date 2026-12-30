// src/main/modules/purchasing/purchasing.invoices.posting.ts
import { readPurchaseFx, splitPurchaseBase, purchaseFxFields, ledgerSupportsCurrency } from './purchasing.exchange-rate.service'
import { randomUUID } from 'node:crypto'
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { requireAccountingDevice } from '../accounting/accounting.access'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier } from './purchasing.orders.eligibility'
import { canConfirmLocalInvoice } from './purchasing.invoices.workflow'
import { inspectPurchaseInvoiceIntegrity, inspectPurchaseInvoiceIntegrityEvidence, purchaseInvoiceFingerprint, purchaseInvoiceJournalHash,
  verifyPurchaseInvoiceJournal } from './purchasing.invoices.integrity'
import type { Invoice } from './purchasing.invoices.integrity'
import { purchaseInvoiceRecord, invoiceCurrencyTotals } from './purchasing.invoices.data'
import { appendPurchasingDocumentAudit } from './purchasing.documents.audit'
import type { PurchasingActor } from './purchasing.permission-definitions'
import type { PurchaseInvoicePostingBlocker, PostPurchaseInvoiceRequest } from '../../../shared/contracts/purchase-invoices'
import { preparePurchaseLabor } from './purchasing.invoices.accounting-setup'
import { PurchaseStageFault } from './purchasing.policies'
import { MAX_ACCOUNTING_MINOR } from '../../../shared/contracts/accounting/accounting-common'

type Tx = Prisma.TransactionClient
type Blocked = { readonly blocker: PurchaseInvoicePostingBlocker }

function blocked(blocker: PurchaseInvoicePostingBlocker): Blocked { return { blocker } }

export async function planPurchaseInvoicePosting(tx: Tx, actor: PurchasingActor, invoice: Invoice, now: Date, allowLaborSetup = false) {
  if (invoice.status !== 'APPROVED' || invoice.version !== 2 ||
    invoice.tenantId !== actor.tenantId || invoice.approvedById !== actor.userId ||
    invoice.lines.some(line => line.version !== 2) || invoice.accountingDate !== null ||
    invoice.cancelledAt || invoice.voidedAt || invoice.rejectedAt || invoice.invoiceDate > now) return blocked('INVOICE_INVALID')
  if (!await canConfirmLocalInvoice(tx, actor, invoice)) return blocked('ACCESS_DENIED')
  const { report, receiptMovementIds } = await inspectPurchaseInvoiceIntegrityEvidence(tx, actor, invoice)
  if (!report.valid) return blocked(report.issues.includes('INVOICE_ACCOUNT_NOT_READY') ? 'ACCOUNTS_NOT_READY' : 'INVOICE_INVALID')
  const scope = { tenantId: actor.tenantId, legalEntityId: invoice.legalEntityId }
  const settings = await tx.legalEntitySettings.findFirst({ where: scope, select: { functionalCurrencyCode: true } })
  const currency = report.currencyTotals[0]
  if (!settings || report.currencyTotals.length !== 1 || !currency)
    return blocked('BASE_CURRENCY_REQUIRED')
  const fx = await readPurchaseFx(tx, scope, currency.currencyCode, now)
  const baseCurrencyCode = fx.baseCurrencyCode
  const stored = invoiceCurrencyTotals(invoice.currencyTotalsSnapshot)[0]
  const tax = BigInt(stored.taxMinor)
  const amount = BigInt(currency.totalMinor)
  const labor = invoice.laborFeeMinor
  if (labor < 0n || (labor > 0n && !allowLaborSetup)) return blocked('ACCESS_DENIED')
  const net = amount - tax - labor
  if (net <= 0n) return blocked('INVOICE_INVALID')
  if (amount <= 0n || amount > MAX_ACCOUNTING_MINOR) return blocked('INVOICE_INVALID')
  const base = splitPurchaseBase(net,tax,labor,fx)
  const periods = await tx.accountingPeriod.findMany({ where: { ...scope, status: 'OPEN',
    startsAt: { lte: now }, endsAt: { gt: now } }, take: 2 })
  const period = periods[0]
  if (periods.length !== 1 || !period || period.type !== 'REGULAR' || !period.allowAutomaticPosting ||
    period.baseCurrencyCode !== baseCurrencyCode || !period.openedAt || !period.openedById ||
    period.openedAt > now || period.expectedEntryCount < period.postedEntryCount ||
    period.postedEntryCount < 0n || period.expectedEntryCount >= MAX_ACCOUNTING_MINOR) return blocked('PERIOD_NOT_READY')
  const fiscal = await tx.fiscalYear.findFirst({ where: { ...scope, id: period.fiscalYearId, status: 'OPEN',
    startsAt: { lte: period.startsAt }, endsAt: { gte: period.endsAt } }, select: { id: true } })
  if (!fiscal) return blocked('PERIOD_NOT_READY')
  const rules = await tx.postingRule.findMany({ where: { ...scope, sourceType: 'PURCHASE_INVOICE',
    status: 'ACTIVE', postingPurpose: 'PRIMARY', effectiveFrom: { lte: now },
    AND: [{ OR: [{ branchId: null }, { branchId: invoice.branchId }] },
      { OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: now } }] }] }, take: 4 })
  const dr = rules.find(r => r.side === 'DEBIT' && r.amountSource !== 'TAX_AMOUNT')
  const tr = rules.find(r => r.side === 'DEBIT' && r.amountSource === 'TAX_AMOUNT')
  const cr = rules.find(r => r.side === 'CREDIT')
  if ((rules.length !== 2 && rules.length !== 3) || (rules.length === 3) !== !!tr || (tax > 0n && !tr) || !dr || !cr || !dr.ledgerAccountId || !cr.ledgerAccountId ||
    dr.ledgerAccountId === cr.ledgerAccountId || dr.ruleSetKey !== cr.ruleSetKey ||
    dr.ruleVersion !== cr.ruleVersion || dr.branchId !== cr.branchId ||
    dr.lineNumber === cr.lineNumber || dr.requiresPartyAccount ||
    (tr ? dr.amountSource !== 'NET_AMOUNT' || !tr.ledgerAccountId || tr.requiresPartyAccount ||
      tr.ledgerAccountId === dr.ledgerAccountId || tr.ledgerAccountId === cr.ledgerAccountId : dr.amountSource !== 'TOTAL_AMOUNT') ||
    cr.amountSource !== 'TOTAL_AMOUNT' ||
    new Set(rules.map(r => r.lineNumber)).size !== rules.length ||
    rules.some(r => r.archivedAt || !r.approvedAt || r.approvedAt > now || !r.approvedById ||
      !r.approvalReference || !r.activatedAt || r.activatedAt > now ||
      r.ruleSetKey !== dr.ruleSetKey || r.ruleVersion !== dr.ruleVersion || r.branchId !== dr.branchId ||
      r.currencyBasis !== 'BASE_CURRENCY' ||
      (r === tr ? r.accountSource !== 'TAX_RECOVERABLE' : r.accountSource !== 'FIXED') ||
      r.appliesToReturns || r.appliesToReversals || !r.requireNonNegativeAmount ||
      r.transactionTypeKey || r.documentSubtypeKey || r.taxCategoryCode || r.paymentMethodCode || r.productCategoryCode ||
      r.matchingConditions !== null || r.calculationSettings !== null || r.accountResolutionSettings !== null))
    return blocked('RULES_NOT_READY')
  const accountIds = [dr.ledgerAccountId, cr.ledgerAccountId, ...(tr?.ledgerAccountId ? [tr.ledgerAccountId] : [])]
  const [accounts, payable] = await Promise.all([
    tx.ledgerAccount.findMany({ where: { ...scope, id: { in: accountIds } } }),
    tx.partyAccount.findFirst({ where: { ...scope, partyId: invoice.supplierPartyId,
      currencyCode: currency.currencyCode, accountType: 'PAYABLE', status: 'ACTIVE', archivedAt: null } })
  ])
  const accountsById = new Map(accounts.map(row => [row.id, row]))
  const debit = accountsById.get(dr.ledgerAccountId)
  const credit = accountsById.get(cr.ledgerAccountId)
  const taxAccount = tr?.ledgerAccountId ? accountsById.get(tr.ledgerAccountId) ?? null : null
  if (!debit || !credit || !payable || payable.ledgerAccountId !== credit.id || payable.requireCreditApproval ||
    debit.type !== 'ASSET' || debit.normalBalance !== 'DEBIT' || debit.requiresPartyAccount ||
    credit.type !== 'LIABILITY' || credit.normalBalance !== 'CREDIT' ||
    [debit, credit].some(a => a.status !== 'ACTIVE' || a.archivedAt || !a.isPostable || !a.allowAutomaticPosting ||
      a.isCashAccount || a.isBankAccount || a.isTaxAccount || a.requiresBankReconciliation ||
      !ledgerSupportsCurrency(a, a.id === credit.id ? currency.currencyCode : baseCurrencyCode, baseCurrencyCode))) return blocked('ACCOUNTS_NOT_READY')
  if (tr && (!taxAccount || taxAccount.type !== 'ASSET' || taxAccount.normalBalance !== 'DEBIT' ||
    !taxAccount.isTaxAccount || taxAccount.status !== 'ACTIVE' || taxAccount.archivedAt || !taxAccount.isPostable ||
    !taxAccount.allowAutomaticPosting || taxAccount.requiresPartyAccount || taxAccount.isCashAccount || taxAccount.isBankAccount ||
    taxAccount.requiresBankReconciliation || !ledgerSupportsCurrency(taxAccount, baseCurrencyCode, baseCurrencyCode)))
    return blocked('ACCOUNTS_NOT_READY')
  if (receiptMovementIds.length !== invoice.lines.length) return blocked('INVOICE_INVALID')
  const journal = await tx.journalEntry.findFirst({ where: { ...scope, OR: [
    { sourceType: 'PURCHASE_INVOICE', sourceDocumentId: invoice.id },
    { purchaseInvoiceId: invoice.id },
    { sourceDocumentId: {in:[...new Set(invoice.lines.flatMap(line=>line.goodsReceiptId?[line.goodsReceiptId]:[]))]} },
    { stockMovementId: { in: receiptMovementIds } },
    { sourceType: 'STOCK_MOVEMENT', sourceDocumentId: { in: receiptMovementIds } }
  ] }, select: { id: true } })
  if (journal) return blocked('RECEIPT_ALREADY_ACCOUNTED')
  return { blocker: null, scope, period, debit, credit, payable, dr, cr, tr, taxAccount, tax, net, labor, currencyCode: currency.currencyCode, amount, fx, base, baseCurrencyCode } as const
}

export async function postPurchaseInvoice(tx: Tx, actor: PurchasingActor, request: PostPurchaseInvoiceRequest, sensitiveRead: boolean, allowLaborSetup = false) {
  await verifyPurchaseOrderScope(tx, actor, request.legalEntityId, request.branchId)
  await requireAccountingDevice(tx, actor, request.legalEntityId, request.branchId)
  const where = { tenantId: actor.tenantId, legalEntityId: request.legalEntityId,
    branchId: request.branchId, id: request.invoiceId }
  const invoice = await tx.purchaseInvoice.findFirst({ where, include: { lines: true } })
  if (!invoice) throw new RpcFault('INVALID_REQUEST')
  await verifyPurchaseSupplier(tx, actor, invoice.supplierPartyId, sensitiveRead)
  if (request.confirmed !== true) throw new RpcFault('INVALID_PAYLOAD')
  if (invoice.status === 'POSTED' && invoice.version === request.version + 1 && invoice.postedById === actor.userId) {
    if (!await verifyPurchaseInvoiceJournal(tx, actor, invoice)) throw new RpcFault('CONFLICT')
    return purchaseInvoiceRecord(invoice)
  }
  if (invoice.version !== request.version) throw new RpcFault('CONFLICT')
  const now = new Date()
  const plan = await planPurchaseInvoicePosting(tx, actor, invoice, now, allowLaborSetup)
  if (plan.blocker !== null) throw new PurchaseStageFault(plan.blocker === 'ACCESS_DENIED' ? 'ACCESS_DENIED' : ['BASE_CURRENCY_REQUIRED','PERIOD_NOT_READY','RULES_NOT_READY','ACCOUNTS_NOT_READY'].includes(plan.blocker) ? 'SETUP_REQUIRED' : 'CONFLICT', plan.blocker)
  const { scope, period, debit, credit, payable, dr, cr, tr, taxAccount, tax, amount, labor, currencyCode, fx, base, baseCurrencyCode } = plan
  const fee = labor > 0n ? await preparePurchaseLabor(tx, actor, invoice.legalEntityId, dr, now) : null
  if (fee && [debit.id, credit.id, taxAccount?.id].includes(fee.account.id)) throw new RpcFault('CONFLICT')
  const lineCount = (tax > 0n ? 3 : 2) + (fee ? 1 : 0)
  const entries = [
    { account: debit, rule: dr, party: null, d: base.inventory, c: 0n, bd:base.inventory, bc:0n, currency:baseCurrencyCode, key: 'INVENTORY' },
    { account: credit, rule: cr, party: payable, d: 0n, c: amount, bd:0n, bc:base.total, currency:currencyCode, key: 'PAYABLE' },
    ...(tax > 0n && tr && taxAccount ? [{ account: taxAccount, rule: tr, party: null, d: base.tax, c: 0n, bd:base.tax, bc:0n, currency:baseCurrencyCode, key: 'RECOVERABLE_TAX' }] : []),
    ...(fee ? [{ account: fee.account, rule: fee.rule, party: null, d: base.labor, c: 0n, bd:base.labor, bc:0n, currency:baseCurrencyCode, key: 'LABOR_EXPENSE' }] : [])
  ]
  if (entries.length !== lineCount) throw new RpcFault('CONFLICT')
  const journalId = randomUUID()
  const codes = await tx.$queryRaw<{ maximum: string }[]>(Prisma.sql`
    SELECT CAST(COALESCE(MAX(CAST(substr(entryCode, 5) AS INTEGER)), 0) AS TEXT) AS maximum
    FROM JournalEntry WHERE tenantId = ${scope.tenantId} AND legalEntityId = ${scope.legalEntityId}
      AND entryCode GLOB 'PIJ-*' AND length(substr(entryCode, 5)) BETWEEN 1 AND 12
      AND substr(entryCode, 5) NOT GLOB '*[^0-9]*'
  `)
  const maximum = codes[0]?.maximum
  if (typeof maximum !== 'string' || !/^\d{1,12}$/.test(maximum)) throw new RpcFault('CONFLICT')
  const next = BigInt(maximum) + 1n
  if (next > 999999999999n) throw new RpcFault('CONFLICT')
  const entryCode = `PIJ-${next.toString().padStart(6, '0')}`
  const fingerprint = purchaseInvoiceFingerprint(invoice)
  const journal = await tx.journalEntry.create({ data: {
    ...scope, id: journalId, branchId: invoice.branchId, accountingPeriodId: period.id,
    baseCurrencyCode, entryCode, type: 'AUTOMATIC', status: 'POSTED',
    sourceType: 'PURCHASE_INVOICE', postingPurpose: 'PRIMARY', postingRevision: 1,
    sourceDocumentId: invoice.id, sourceDocumentNumber: invoice.invoiceCode,
    sourceAggregateVersion: invoice.version + 1, purchaseInvoiceId: invoice.id,
    description: invoice.invoiceCode, accountingDate: now, documentDate: invoice.invoiceDate,
    effectiveAt: now, baseDebitMinor: base.total, baseCreditMinor: base.total, lineCount, postedLineCount: lineCount,
    sourceCurrencyTotalsSnapshot: [{ currencyCode, totalMinor: amount.toString() }],
    requiresApproval: true, isSystemGenerated: true, postingRuleSetKey: dr.ruleSetKey,
    postingRuleVersion: dr.ruleVersion, calculationHash: fingerprint,
    idempotencyKey: `purchase-invoice-post:${invoice.id}`, approvedById: invoice.approvedById,
    approvedAt: invoice.approvedAt, approvalReference: invoice.approvalReference,
    postedById: actor.userId, postedAt: now, createdById: actor.userId, updatedById: actor.userId,
    originDeviceId: actor.deviceId
  }, select: { id: true } })
  const journalLines = await tx.journalLine.createMany({ data: entries.map((entry, index) => ({ ...scope, journalEntryId: journal.id, ledgerAccountId: entry.account.id,
    partyAccountId: entry.party?.id ?? null, currencyCode:entry.currency, ...(entry.key==='PAYABLE'?purchaseFxFields(fx):{}), lineKey: entry.key,
    lineNumber: index + 1, source: 'POSTING_RULE' as const, debitMinor: entry.d, creditMinor: entry.c,
    baseDebitMinor: entry.bd, baseCreditMinor: entry.bc, accountCodeSnapshot: entry.account.code,
    accountNameSnapshot: entry.account.name, accountTypeSnapshot: entry.account.type,
    normalBalanceSnapshot: entry.account.normalBalance, partyAccountCodeSnapshot: entry.party?.accountCode ?? null,
    sourceDocumentType: 'PURCHASE_INVOICE', sourceDocumentId: invoice.id, postingRuleId: entry.rule.id,
    postingRuleSetKey: entry.rule.ruleSetKey, postingRuleVersion: entry.rule.ruleVersion,
    isSystemGenerated: true, originDeviceId: actor.deviceId, createdById: actor.userId })) })
  if (journalLines.count !== lineCount) throw new RpcFault('CONFLICT')
  const rows = await tx.purchaseInvoiceLine.updateMany({ where: { ...scope, branchId: invoice.branchId,
    purchaseInvoiceId: invoice.id, status: 'APPROVED', version: 2, postedAt: null },
    data: { status: 'POSTED', postedAt: now, updatedById: actor.userId, version: { increment: 1 } } })
  if (rows.count !== invoice.expectedLineCount) throw new RpcFault('CONFLICT')
  const updated = await tx.purchaseInvoice.updateMany({ where: { ...where, status: 'APPROVED',
    version: invoice.version, postedAt: null, postedLineCount: 0 }, data: { status: 'POSTED',
    postedAt: now, accountingDate: now, postedById: actor.userId, postedLineCount: rows.count,
    updatedById: actor.userId, version: { increment: 1 } } })
  if (updated.count !== 1) throw new RpcFault('CONFLICT')
  const periodChanged = await tx.accountingPeriod.updateMany({ where: { ...scope, id: period.id,
    version: period.version, status: 'OPEN', allowAutomaticPosting: true }, data: {
    expectedEntryCount: { increment: 1n }, postedEntryCount: { increment: 1n },
    lastJournalEntryId: journal.id, lastJournalPostedAt: now, updatedById: actor.userId, version: { increment: 1 }
  } })
  if (periodChanged.count !== 1) throw new RpcFault('CONFLICT')
  const accountChanged = await tx.ledgerAccount.updateMany({ where: { ...scope,
    OR: entries.map(entry => ({ id: entry.account.id, version: entry.account.version })), status: 'ACTIVE', allowAutomaticPosting: true },
    data: { lastPostedAt: now, updatedById: actor.userId, version: { increment: 1 } } })
  const payableChanged = await tx.partyAccount.updateMany({ where: { ...scope, id: payable.id,
    version: payable.version, status: 'ACTIVE', ledgerAccountId: credit.id }, data: {
    lastActivityAt: now, updatedById: actor.userId, version: { increment: 1 } } })
  if (accountChanged.count !== lineCount || payableChanged.count !== 1) throw new RpcFault('CONFLICT')
  const posted = await tx.purchaseInvoice.findFirst({ where, include: { lines: true } })
  const recorded = await tx.journalEntry.findFirst({ where: { ...scope, id: journal.id }, include: { lines: true } })
  if (!posted || !recorded || purchaseInvoiceFingerprint(posted) !== fingerprint) throw new RpcFault('CONFLICT')
  const digest = purchaseInvoiceJournalHash(posted, recorded)
  const hashUpdate = await tx.journalEntry.updateMany({ where: { ...scope, id: journal.id,
    postingHash: null, status: 'POSTED' }, data: { postingHash: digest } })
  if (hashUpdate.count !== 1) throw new RpcFault('CONFLICT')
  await appendPurchasingDocumentAudit(tx, actor, { legalEntityId: invoice.legalEntityId, branchId: invoice.branchId,
    resourceType: 'JOURNAL_ENTRY', actionCode: 'PURCHASE_INVOICE_JOURNAL_POST', before: null,
    after: { id: journal.id, status: 'POSTED', version: 1 }, financialPosting: true,
    changedFields: ['status', 'lines', 'postingHash', 'purchaseInvoiceId'], lineFingerprint: digest })
  await appendPurchasingDocumentAudit(tx, actor, { legalEntityId: invoice.legalEntityId, branchId: invoice.branchId,
    resourceType: 'PURCHASE_INVOICE', actionCode: 'PURCHASE_INVOICE_POST',
    before: { id: invoice.id, status: 'APPROVED', version: invoice.version },
    after: { id: invoice.id, status: 'POSTED', version: invoice.version + 1 }, financialPosting: true,
    changedFields: ['status', 'version', 'postedAt', 'postedById', 'postedLineCount', 'accountingDate'], lineFingerprint: digest })
  const verified = await inspectPurchaseInvoiceIntegrity(tx, actor, posted)
  if (!verified.valid) throw new PurchaseStageFault('CONFLICT', verified.issues.join(','))
  return { ...purchaseInvoiceRecord(posted), journalCode: recorded.entryCode }
}
