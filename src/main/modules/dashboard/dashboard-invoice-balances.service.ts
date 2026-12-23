// src/main/modules/dashboard/dashboard-invoice-balances.service.ts

import { performance } from 'node:perf_hooks'
import type { Prisma } from '../../../../generated/prisma/client'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { dashboardDenied, dashboardReady, dashboardUnavailable } from '../../../shared/contracts/dashboard/dashboard'
import type { DashboardMetric } from '../../../shared/contracts/dashboard/dashboard'
import { readPartyFinancialAccounts } from '../parties/parties.financial-account.service'
import { readAccountLedger } from '../payments/payments.customer-account-ledger.service'
import { loadInvoice as loadPurchaseInvoice } from '../purchasing/purchasing.settlement.service'
import { addDashboardAmount } from './dashboard-commerce.service'
import type { DashboardReadScope } from './dashboard-commerce.service'

const PAGE_SIZE = 64
const SCAN_BUDGET_MS = 1200

type InvoiceKind = 'receivables' | 'payables'

interface VerifiedInvoiceBalances {
  readonly amounts: ReadonlyMap<string, bigint>
  readonly outstandingCount: number
}

export async function scanDashboardInvoiceBalances(
  tx: Prisma.TransactionClient,
  actor: AuthorizedFeatureActor,
  scope: DashboardReadScope,
  kind: InvoiceKind,
  dueBefore?: Date
): Promise<DashboardMetric<VerifiedInvoiceBalances>> {
  if (actor.tenantId !== scope.tenantId) return dashboardDenied()
  if (dueBefore !== undefined && !Number.isFinite(dueBefore.getTime())) {
    return dashboardUnavailable('INCOMPLETE_SOURCE')
  }

  if (dueBefore === undefined) {
    // Outstanding totals use the same ledger as the party statement. Negative balances
    // represent obligations in the opposite direction, never netted across parties.
    try {
      const accounts=await tx.partyAccount.findMany({where:{tenantId:scope.tenantId,legalEntityId:scope.legalEntityId,journalLines:{some:{entry:{...scope,status:{in:['POSTED','REVERSED']}}}}},select:{partyId:true},take:5001})
      if(accounts.length>5000)return dashboardUnavailable('UNSUPPORTED_SCOPE')
      if(!accounts.length)return dashboardReady({amounts:new Map<string,bigint>(),outstandingCount:0})
      const invalid=await tx.journalLine.findFirst({where:{tenantId:scope.tenantId,legalEntityId:scope.legalEntityId,partyAccountId:{not:null},entry:{...scope,status:{in:['POSTED','REVERSED']}},OR:[{debitMinor:{lt:0n}},{creditMinor:{lt:0n}},{debitMinor:{gt:0n},creditMinor:{gt:0n}},{entry:{postingHash:null}},{entry:{postedAt:null}}]},select:{id:true}})
      if(invalid)return dashboardUnavailable('INCOMPLETE_SOURCE')
      const ledger=await readPartyFinancialAccounts(tx,scope,[...new Set(accounts.map(a=>a.partyId))])
      const amounts=new Map<string,bigint>();let outstandingCount=0
      for(const list of ledger.values())for(const a of list){
        const n=BigInt(a.balanceMinor),receivable=a.accountType==='RECEIVABLE'?n:-n
        const value=kind==='receivables'?receivable:-receivable
        if(value>0n){addDashboardAmount(amounts,a.currencyCode,value);outstandingCount++}
      }
      return dashboardReady({amounts,outstandingCount})
    }catch(e){if(e instanceof RpcFault)return dashboardUnavailable('INCOMPLETE_SOURCE');throw e}
  }
  if (kind === 'receivables') {
    const accounts=await tx.journalLine.groupBy({by:['partyAccountId'],where:{tenantId:scope.tenantId,legalEntityId:scope.legalEntityId,partyAccountId:{not:null},partyAccount:{is:{accountType:'RECEIVABLE'}},entry:{...scope,status:'POSTED'}}})
    const amounts=new Map<string,bigint>()
    let outstandingCount=0, invoiceCount=0
    try {
      for(const row of accounts){
        if(!row.partyAccountId)continue
        const l=await readAccountLedger(tx,actor,{...scope,accountId:row.partyAccountId})
        invoiceCount+=l.states.length
        if(dueBefore!==undefined){
          if(l.rows.length)return dashboardUnavailable('UNSUPPORTED_SCOPE')
          for(const s of l.states)if(s.invoice.dueDate&&s.invoice.dueDate<dueBefore&&s.outstanding>0n){addDashboardAmount(amounts,s.currencyCode,s.outstanding);outstandingCount++}
        }else if(l.balance>0n){addDashboardAmount(amounts,l.account.currencyCode,l.balance);for(const state of l.states)if(state.outstanding>0n)outstandingCount++}
      }
      if(invoiceCount!==await tx.salesInvoice.count({where:{...scope,status:'POSTED'}}))return dashboardUnavailable('INCOMPLETE_SOURCE')
      return dashboardReady({amounts,outstandingCount})
    }catch(error){if(error instanceof RpcFault&&error.code==='ACCESS_DENIED')return dashboardDenied();if(error instanceof RpcFault)return dashboardUnavailable('INCOMPLETE_SOURCE');throw error}
  }
  const deadline = performance.now() + SCAN_BUDGET_MS
  const amounts = new Map<string, bigint>()
  let outstandingCount = 0
  let afterId: string | undefined

  for (;;) {
    if (performance.now() >= deadline) return dashboardUnavailable('UNSUPPORTED_SCOPE')
    const query = {
      where: {
        ...scope,
        status: 'POSTED' as const,
        ...(dueBefore === undefined ? {} : { dueDate: { lt: dueBefore } }),
        ...(afterId === undefined ? {} : { id: { gt: afterId } })
      },
      select: { id: true },
      orderBy: { id: 'asc' as const },
      take: PAGE_SIZE + 1
    }
    const rows: readonly { id: string }[] = await tx.purchaseInvoice.findMany(query)

    const page = rows.slice(0, PAGE_SIZE)
    for (const row of page) {
      if (performance.now() >= deadline) return dashboardUnavailable('UNSUPPORTED_SCOPE')
      const request = { legalEntityId: scope.legalEntityId, branchId: scope.branchId, invoiceId: row.id }
      try {
        const result = await loadPurchaseInvoice(tx, actor, request)
        if (result.outstanding < 0n) return dashboardUnavailable('INCOMPLETE_SOURCE')
        if (performance.now() >= deadline) return dashboardUnavailable('UNSUPPORTED_SCOPE')
        addDashboardAmount(amounts, result.currencyCode, result.outstanding)
        if (result.outstanding > 0n) outstandingCount++
      } catch (error) {
        if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return dashboardDenied()
        if (error instanceof RpcFault && (error.code === 'CONFLICT' || error.code === 'INVALID_REQUEST')) {
          return dashboardUnavailable('INCOMPLETE_SOURCE')
        }
        throw error
      }
    }

    if (performance.now() >= deadline) return dashboardUnavailable('UNSUPPORTED_SCOPE')
    if (rows.length <= PAGE_SIZE) return dashboardReady({ amounts, outstandingCount })
    const nextId = page[page.length - 1]?.id
    if (!nextId || nextId === afterId) return dashboardUnavailable('INCOMPLETE_SOURCE')
    afterId = nextId
  }
}
