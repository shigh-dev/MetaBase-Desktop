// src/main/modules/dashboard/dashboard-finance.service.ts

import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import {verifyPaperReturn} from '../trade-returns/trade-returns.integrity'
import {verifyPaperCorrection} from '../trade-returns/trade-returns.correction.integrity'
import { scanDashboardInvoiceBalances } from './dashboard-invoice-balances.service'

import { verifyOpeningReversalCost, OPENING_CORRECTION } from '../inventory/inventory.opening.valuation'
import type { Prisma } from '../../../../generated/prisma/client'
import { dashboardUnavailable } from '../../../shared/contracts/dashboard/dashboard'
import type { DashboardMoney } from '../../../shared/contracts/dashboard/dashboard'
import { addDashboardAmount, dashboardMoneyFromAmounts, dashboardHasMissingAccountingDate } from './dashboard-commerce.service'
import type { DashboardReadScope, DashboardReadPeriod } from './dashboard-commerce.service'

export async function readDashboardGrossProfit(
  tx: Prisma.TransactionClient, scope: DashboardReadScope, period: DashboardReadPeriod
): Promise<DashboardMoney> {
  const journalWhere = { ...scope, status: 'POSTED' as const, accountingDate: period,
    sourceType: { in: ['SALES_INVOICE', 'SALES_RETURN'] as ('SALES_INVOICE' | 'SALES_RETURN')[] } }
  const [invoices, returns, journalCount, missingInvoices, missingReturns, invalidJournals, reversed] = await Promise.all([
    tx.salesInvoice.count({ where: { ...scope, status: 'POSTED', accountingDate: period } }),
    tx.salesReturn.count({ where: { ...scope, status: 'POSTED', accountingDate: period } }),
    tx.journalEntry.count({ where: journalWhere }),
    tx.salesInvoice.findFirst({ select: { id: true }, where: { ...scope, status: 'POSTED', accountingDate: period,
      journalEntries: { none: { ...journalWhere, sourceType: 'SALES_INVOICE' } } } }),
    tx.salesReturn.findFirst({ select: { id: true }, where: { ...scope, status: 'POSTED', accountingDate: period,
      journalEntries: { none: { ...journalWhere, sourceType: 'SALES_RETURN' } } } }),
    tx.journalEntry.findFirst({ select: { id: true }, where: { ...journalWhere, OR: [
      { postingHash: null }, { lines: { none: { accountTypeSnapshot: 'REVENUE' } } },
      { lines: { none: { accountTypeSnapshot: 'COST_OF_GOODS_SOLD' } } },
      { lines: { some: { accountTypeSnapshot: null } } },
      { reversedAt: { not: null } }, { reversesJournalEntryId: { not: null } }
    ] } }),
    tx.journalEntry.findMany({ where: { ...scope, accountingDate: period, OR: [
      { status: 'REVERSED' }, { type: 'REVERSAL', status: 'POSTED' }
    ] }, take: 201 })
  ])
  if (missingInvoices || missingReturns || invalidJournals || reversed.length > 200 || journalCount !== invoices + returns) {
    return dashboardUnavailable('INCOMPLETE_SOURCE')
  }
  const paper=await tx.legacyTradeReturn.findMany({where:{evidence:{opening:scope},OR:[{postedAt:period},{correction:{is:{postedAt:period}}}]},include:{correction:true,evidence:{include:{opening:true}}},take:201})
  if(paper.length>200)return dashboardUnavailable('UNSUPPORTED_SCOPE')
  const paperAmounts=new Map<string,bigint>(),paperJournalIds=new Set<string>()
  const inPeriod=(d:Date)=>d>=period.gte&&d<period.lt
  try{
    for(const r of paper){
      const e=r.evidence,o=e.opening,proof=await verifyPaperReturn(tx,r,e,o)
      if(inPeriod(proof.j.accountingDate)){paperJournalIds.add(proof.j.id);if(o.accountType==='RECEIVABLE')addDashboardAmount(paperAmounts,o.currencyCode,r.costMinor-r.amountMinor)}
      if(r.correction){const c=await verifyPaperCorrection(tx,r.correction,r,e,o);if(inPeriod(c.j.accountingDate)){paperJournalIds.add(c.j.id);if(o.accountType==='RECEIVABLE')addDashboardAmount(paperAmounts,o.currencyCode,r.amountMinor-r.costMinor)}}
    }
  }catch{return dashboardUnavailable('INCOMPLETE_SOURCE')}
  const paperJournalCount=await tx.journalEntry.count({where:{...scope,accountingDate:period,sourceType:'OTHER',OR:[{approvalReference:{startsWith:'PAPER_TRADE_RETURN_V1:'}},{approvalReference:{startsWith:'PAPER_TRADE_CORRECTION_V1:'}}]}})
  if(paperJournalCount!==paperJournalIds.size)return dashboardUnavailable('INCOMPLETE_SOURCE')
  // Exclude only independently verified corrections from the reversal guard.
  for (const entry of reversed) {
    if(paperJournalIds.has(entry.id))continue
    if (entry.sourceType !== 'OPENING_BALANCE' || entry.reversalReasonCode !== OPENING_CORRECTION || !entry.sourceDocumentId)
      return dashboardUnavailable('INCOMPLETE_SOURCE')
    try {
      const move = await tx.stockMovement.findFirst({ where: { ...scope, id: entry.sourceDocumentId } })
      if (!move) return dashboardUnavailable('INCOMPLETE_SOURCE')
      const opening = move.movementType === 'OPENING' ? move : await tx.stockMovement.findFirst({
        where: { ...scope, id: move.reversesMovementId ?? '' } })
      const reversal = move.movementType === 'REVERSAL' ? move : await tx.stockMovement.findFirst({
        where: { ...scope, reversesMovementId: move.id } })
      if (!opening || !reversal || !opening.costCurrencyCode) return dashboardUnavailable('INCOMPLETE_SOURCE')
      await verifyOpeningReversalCost(tx, opening, reversal, opening.costCurrencyCode, Date.now())
    } catch {
      return dashboardUnavailable('INCOMPLETE_SOURCE')
    }
  }
  const [missingInvoiceDate, missingReturnDate] = await Promise.all([
    dashboardHasMissingAccountingDate(tx, scope, 'salesInvoice'),
    dashboardHasMissingAccountingDate(tx, scope, 'salesReturn')
  ])
  if (missingInvoiceDate || missingReturnDate) return dashboardUnavailable('INCOMPLETE_SOURCE')
  const rows = await tx.journalLine.groupBy({ by: ['currencyCode', 'accountTypeSnapshot'],
    where: { tenantId: scope.tenantId, legalEntityId: scope.legalEntityId, entry: journalWhere,
      accountTypeSnapshot: { in: ['REVENUE', 'COST_OF_GOODS_SOLD'] } },
    _sum: { debitMinor: true, creditMinor: true } })
  const amounts = new Map<string, bigint>(paperAmounts)
  for (const row of rows) {
    addDashboardAmount(amounts, row.currencyCode, (row._sum.creditMinor ?? 0n) - (row._sum.debitMinor ?? 0n))
  }
  return dashboardMoneyFromAmounts(tx, amounts)
}

export async function readDashboardInvoiceBalances(
  tx: Prisma.TransactionClient, actor: AuthorizedFeatureActor, scope: DashboardReadScope,
  kind: 'receivables' | 'payables'
): Promise<DashboardMoney> {
  const result = await scanDashboardInvoiceBalances(tx, actor, scope, kind)
  if (result.status !== 'READY') return result
  return dashboardMoneyFromAmounts(tx, result.value.amounts)
}

export async function readDashboardCashLedger(
  tx: Prisma.TransactionClient, scope: DashboardReadScope, now: Date
): Promise<DashboardMoney> {
  const entity = { tenantId: scope.tenantId, legalEntityId: scope.legalEntityId }
  const accounts = await tx.ledgerAccount.findMany({
    where: { ...entity, isCashAccount: true }, select: { id: true, type: true, normalBalance: true, isBankAccount: true, requiresPartyAccount: true }, take: 201
  })
  if (accounts.length === 0) return dashboardUnavailable('SOURCE_NOT_VERIFIED')
  if (accounts.length > 200) return dashboardUnavailable('UNSUPPORTED_SCOPE')
  if (accounts.some(account => account.type !== 'ASSET' || account.normalBalance !== 'DEBIT' || account.isBankAccount || account.requiresPartyAccount)) return dashboardUnavailable('INCOMPLETE_SOURCE')
  const accountWhere = { ...entity, ledgerAccountId: { in: accounts.map(account => account.id) } }
  const branchEntry = { ...scope, status: 'POSTED' as const }
  const [unassigned, reversed, invalid] = await Promise.all([
    tx.journalLine.findFirst({ select: { id: true }, where: { ...accountWhere, entry: { ...entity, branchId: null, status: { in: ['POSTED', 'REVERSED'] } } } }),
    tx.journalLine.findFirst({ select: { id: true }, where: { ...accountWhere, entry: { ...scope, OR: [{ status: 'REVERSED' }, { status: 'POSTED', type: 'REVERSAL' }] } } }),
    tx.journalLine.findFirst({ select: { id: true }, where: { ...accountWhere, entry: branchEntry, OR: [
      { accountTypeSnapshot: null }, { accountTypeSnapshot: { not: 'ASSET' } }, { normalBalanceSnapshot: null }, { normalBalanceSnapshot: { not: 'DEBIT' } },
      { debitMinor: { lt: 0n } }, { creditMinor: { lt: 0n } }, { debitMinor: { gt: 0n }, creditMinor: { gt: 0n } },
      { entry: { OR: [{ postingHash: null }, { postedAt: null }, { postedById: null }, { accountingDate: { gt: now } }, { postedAt: { gt: now } }, { reversedAt: { not: null } }, { reversesJournalEntryId: { not: null } }] } }
    ] } })
  ])
  if (unassigned || reversed || invalid) return dashboardUnavailable('INCOMPLETE_SOURCE')
  const rows = await tx.journalLine.groupBy({ by: ['currencyCode'], where: { ...accountWhere, entry: branchEntry }, _sum: { debitMinor: true, creditMinor: true } })
  const amounts = new Map<string, bigint>()
  for (const row of rows) addDashboardAmount(amounts, row.currencyCode, (row._sum.debitMinor ?? 0n) - (row._sum.creditMinor ?? 0n))
  return dashboardMoneyFromAmounts(tx, amounts)
}
