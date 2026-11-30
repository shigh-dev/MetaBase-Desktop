// src/main/modules/dashboard/dashboard-commerce.service.ts

import type { Prisma } from '../../../../generated/prisma/client'
import { dashboardReady, dashboardUnavailable } from '../../../shared/contracts/dashboard/dashboard'
import type { DashboardMoney, DashboardCount, DashboardCurrencyAmount } from '../../../shared/contracts/dashboard/dashboard'

export interface DashboardReadScope {
  readonly tenantId: string
  readonly legalEntityId: string
  readonly branchId: string
}

export interface DashboardReadPeriod {
  readonly gte: Date
  readonly lt: Date
}

export function addDashboardAmount(target: Map<string, bigint>, currency: string, value: bigint): void {
  target.set(currency, (target.get(currency) ?? 0n) + value)
}

export async function dashboardMoneyFromAmounts(
  tx: Prisma.TransactionClient, amounts: ReadonlyMap<string, bigint>
): Promise<DashboardMoney> {
  if (amounts.size === 0) return dashboardReady([])
  const currencies = await tx.currency.findMany({
    where: { code: { in: [...amounts.keys()] } }, select: { code: true, minorUnits: true }
  })
  const byCode = new Map(currencies.map(currency => [currency.code, currency.minorUnits]))
  const result: DashboardCurrencyAmount[] = []
  for (const [currencyCode, amount] of [...amounts.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const minorUnits = byCode.get(currencyCode)
    if (minorUnits === undefined || !Number.isInteger(minorUnits) || minorUnits < 0 || minorUnits > 9) {
      return dashboardUnavailable('INCOMPLETE_SOURCE')
    }
    result.push({ currencyCode, minorUnits, amountMinor: amount.toString() })
  }
  return dashboardReady(result)
}

export async function readDashboardSalesCount(
  tx: Prisma.TransactionClient, scope: DashboardReadScope, period: DashboardReadPeriod
): Promise<DashboardCount> {
  if (await tx.salesInvoice.count({ where: { ...scope, status: 'POSTED', accountingDate: null } })) {
    return dashboardUnavailable('INCOMPLETE_SOURCE')
  }
  return dashboardReady(await tx.salesInvoice.count({
    where: { ...scope, status: 'POSTED', accountingDate: period }
  }))
}

export async function readDashboardNetSales(
  tx: Prisma.TransactionClient, scope: DashboardReadScope, period: DashboardReadPeriod
): Promise<DashboardMoney> {
  const invoiceWhere = { ...scope, status: 'POSTED' as const, accountingDate: period }
  const returnWhere = { ...scope, status: 'POSTED' as const, accountingDate: period }
  const [missingInvoice, missingReturn, invalidInvoice, invalidReturn] = await Promise.all([
    tx.salesInvoice.count({ where: { ...scope, status: 'POSTED', accountingDate: null } }),
    tx.salesReturn.count({ where: { ...scope, status: 'POSTED', accountingDate: null } }),
    tx.salesInvoice.count({ where: { ...invoiceWhere, OR: [
      { currencyTotals: { none: {} } }, { currencyTotals: { some: { isFinalized: false } } },
      { lines: { none: {} } }, { lines: { some: { status: { not: 'POSTED' } } } }
    ] } }),
    tx.salesReturn.count({ where: { ...returnWhere, OR: [
      { lines: { none: {} } }, { lines: { some: { status: { not: 'POSTED' } } } }
    ] } })
  ])
  if (missingInvoice || missingReturn || invalidInvoice || invalidReturn) return dashboardUnavailable('INCOMPLETE_SOURCE')
  const [sales, returns] = await Promise.all([
    tx.salesInvoiceCurrencyTotal.groupBy({ by: ['currencyCode'],
      where: { ...scope, isFinalized: true, invoice: invoiceWhere }, _sum: { taxableAmountMinor: true } }),
    tx.salesReturnLine.groupBy({ by: ['currencyCode'],
      where: { ...scope, status: 'POSTED', salesReturn: returnWhere }, _sum: { taxableAmountMinor: true } })
  ])
  const amounts = new Map<string, bigint>()
  for (const row of sales) addDashboardAmount(amounts, row.currencyCode, row._sum.taxableAmountMinor ?? 0n)
  for (const row of returns) addDashboardAmount(amounts, row.currencyCode, -(row._sum.taxableAmountMinor ?? 0n))
  return dashboardMoneyFromAmounts(tx, amounts)
}

export async function readDashboardPurchases(
  tx: Prisma.TransactionClient, scope: DashboardReadScope, period: DashboardReadPeriod
): Promise<DashboardMoney> {
  const invoiceWhere = { ...scope, status: 'POSTED' as const, accountingDate: period }
  const returnWhere = { ...scope, status: 'POSTED' as const, accountingDate: period }
  const [missingInvoice, missingReturn, invalidInvoice, invalidReturn] = await Promise.all([
    tx.purchaseInvoice.count({ where: { ...scope, status: 'POSTED', accountingDate: null } }),
    tx.purchaseReturn.count({ where: { ...scope, status: 'POSTED', accountingDate: null } }),
    tx.purchaseInvoice.count({ where: { ...invoiceWhere, OR: [
      { lines: { none: {} } }, { lines: { some: { status: { not: 'POSTED' } } } }
    ] } }),
    tx.purchaseReturn.count({ where: { ...returnWhere, OR: [
      { lines: { none: {} } }, { lines: { some: { status: { not: 'POSTED' } } } }
    ] } })
  ])
  if (missingInvoice || missingReturn || invalidInvoice || invalidReturn) return dashboardUnavailable('INCOMPLETE_SOURCE')
  const [purchases, returns] = await Promise.all([
    tx.purchaseInvoiceLine.groupBy({ by: ['currencyCode'],
      where: { ...scope, status: 'POSTED', invoice: invoiceWhere }, _sum: { taxableAmountMinor: true } }),
    tx.purchaseReturnLine.groupBy({ by: ['currencyCode'],
      where: { ...scope, status: 'POSTED', purchaseReturn: returnWhere }, _sum: { taxableAmountMinor: true } })
  ])
  const amounts = new Map<string, bigint>()
  for (const row of purchases) addDashboardAmount(amounts, row.currencyCode, row._sum.taxableAmountMinor ?? 0n)
  for (const row of returns) addDashboardAmount(amounts, row.currencyCode, -(row._sum.taxableAmountMinor ?? 0n))
  return dashboardMoneyFromAmounts(tx, amounts)
}
