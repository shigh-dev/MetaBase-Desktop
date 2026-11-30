// src/main/modules/dashboard/dashboard-invoice-balances.service.ts

import { performance } from 'node:perf_hooks'
import type { Prisma } from '../../../../generated/prisma/client'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { dashboardDenied, dashboardReady, dashboardUnavailable } from '../../../shared/contracts/dashboard/dashboard'
import type { DashboardMetric } from '../../../shared/contracts/dashboard/dashboard'
import { loadInvoice as loadSalesInvoice } from '../sales/sales.settlement.service'
import { loadInvoice as loadPurchaseInvoice } from '../purchasing/purchasing.settlement.service'
import { readVerifiedSalesReturnCredits } from '../sales-returns/sales-returns.posting'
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
    const rows: readonly { id: string }[] = kind === 'receivables'
      ? await tx.salesInvoice.findMany(query)
      : await tx.purchaseInvoice.findMany(query)

    const page = rows.slice(0, PAGE_SIZE)
    for (const row of page) {
      if (performance.now() >= deadline) return dashboardUnavailable('UNSUPPORTED_SCOPE')
      const request = { legalEntityId: scope.legalEntityId, branchId: scope.branchId, invoiceId: row.id }
      try {
        const result = kind === 'receivables'
          ? await loadSalesInvoice(tx, actor, request, readVerifiedSalesReturnCredits)
          : await loadPurchaseInvoice(tx, actor, request)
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
