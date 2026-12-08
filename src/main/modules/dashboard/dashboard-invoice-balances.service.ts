// src/main/modules/dashboard/dashboard-invoice-balances.service.ts

import { performance } from 'node:perf_hooks'
import type { Prisma } from '../../../../generated/prisma/client'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { dashboardDenied, dashboardReady, dashboardUnavailable } from '../../../shared/contracts/dashboard/dashboard'
import type { DashboardMetric } from '../../../shared/contracts/dashboard/dashboard'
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

  if (kind === 'receivables') {
    const accounts=await tx.journalLine.findMany({where:{tenantId:scope.tenantId,legalEntityId:scope.legalEntityId,partyAccountId:{not:null},partyAccount:{is:{accountType:'RECEIVABLE'}},entry:{...scope,status:'POSTED'}},select:{partyAccountId:true},distinct:['partyAccountId']})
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
        }else if(l.balance>0n){addDashboardAmount(amounts,l.account.currencyCode,l.balance);outstandingCount+=l.states.filter(s=>s.outstanding>0n).length}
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
