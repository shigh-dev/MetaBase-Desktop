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

const currencyChecks = new WeakMap<Prisma.TransactionClient, Map<string, Promise<number | undefined>>>()

async function readDashboardCurrencyUnits(tx: Prisma.TransactionClient, codes: readonly string[]): Promise<Map<string, number | undefined>> {
  let checks = currencyChecks.get(tx)
  if (!checks) { checks = new Map(); currencyChecks.set(tx, checks) }
  const cache = checks
  const missing = codes.filter(code => !cache.has(code))
  if (missing.length) {
    const pending = tx.currency.findMany({ where: { code: { in: missing } }, select: { code: true, minorUnits: true } })
      .then(rows => new Map(rows.map(row => [row.code, row.minorUnits])))
    for (const code of missing) cache.set(code, pending.then(rows => rows.get(code)))
  }
  const units = await Promise.all(codes.map(async code => [code, await cache.get(code)] as const))
  return new Map(units)
}

export async function dashboardMoneyFromAmounts(
  tx: Prisma.TransactionClient, amounts: ReadonlyMap<string, bigint>
): Promise<DashboardMoney> {
  if (amounts.size === 0) return dashboardReady([])
  const byCode = await readDashboardCurrencyUnits(tx, [...amounts.keys()])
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

type DateSource = 'salesInvoice' | 'salesReturn' | 'purchaseInvoice' | 'purchaseReturn'

const dateChecks = new WeakMap<Prisma.TransactionClient, Map<string, Promise<boolean>>>()

export function dashboardHasMissingAccountingDate(tx: Prisma.TransactionClient, scope: DashboardReadScope, source: DateSource): Promise<boolean> {
  let checks = dateChecks.get(tx)
  if (!checks) { checks = new Map(); dateChecks.set(tx, checks) }
  const key = JSON.stringify([scope.tenantId, scope.legalEntityId, scope.branchId, source])
  const existing = checks.get(key)
  if (existing) return existing
  const where = { ...scope, status: 'POSTED' as const, accountingDate: null }
  const query = source === 'salesInvoice' ? tx.salesInvoice.findFirst({ where, select: { id: true } })
    : source === 'salesReturn' ? tx.salesReturn.findFirst({ where, select: { id: true } })
      : source === 'purchaseInvoice' ? tx.purchaseInvoice.findFirst({ where, select: { id: true } })
        : tx.purchaseReturn.findFirst({ where, select: { id: true } })
  const pending = query.then(row => row !== null)
  checks.set(key, pending)
  return pending
}

export async function readDashboardSalesCount(
  tx: Prisma.TransactionClient, scope: DashboardReadScope, period: DashboardReadPeriod
): Promise<DashboardCount> {
  if (await dashboardHasMissingAccountingDate(tx, scope, 'salesInvoice')) {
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
    dashboardHasMissingAccountingDate(tx, scope, 'salesInvoice'),
    dashboardHasMissingAccountingDate(tx, scope, 'salesReturn'),
    tx.salesInvoice.findFirst({ select: { id: true }, where: { ...invoiceWhere, OR: [
      { currencyTotals: { none: {} } }, { currencyTotals: { some: { isFinalized: false } } },
      { lines: { none: {} } }, { lines: { some: { status: { not: 'POSTED' } } } }
    ] } }),
    tx.salesReturn.findFirst({ select: { id: true }, where: { ...returnWhere, OR: [
      { lines: { none: {} } }, { lines: { some: { status: { not: 'POSTED' } } } }
    ] } })
  ])
  if (missingInvoice || missingReturn || invalidInvoice || invalidReturn) return dashboardUnavailable('INCOMPLETE_SOURCE')
  const [sales, returns] = await Promise.all([
    tx.salesInvoiceCurrencyTotal.groupBy({ by: ['currencyCode'],
      where: { ...scope, isFinalized: true, invoice: invoiceWhere }, _sum: { taxableAmountMinor: true, laborFeeMinor: true } }),
    tx.salesReturnLine.groupBy({ by: ['currencyCode'],
      where: { ...scope, status: 'POSTED', salesReturn: returnWhere }, _sum: { taxableAmountMinor: true } })
  ])
  const amounts = new Map<string, bigint>()
  for (const row of sales) addDashboardAmount(amounts, row.currencyCode, (row._sum.taxableAmountMinor ?? 0n) + (row._sum.laborFeeMinor ?? 0n))
  for (const row of returns) addDashboardAmount(amounts, row.currencyCode, -(row._sum.taxableAmountMinor ?? 0n))
  return dashboardMoneyFromAmounts(tx, amounts)
}

export async function readDashboardPurchases(
  tx: Prisma.TransactionClient, scope: DashboardReadScope, period: DashboardReadPeriod
): Promise<DashboardMoney> {
  const invoiceWhere = { ...scope, status: 'POSTED' as const, accountingDate: period }
  const returnWhere = { ...scope, status: 'POSTED' as const, accountingDate: period }
  const [missingInvoice, missingReturn, invalidInvoice, invalidReturn] = await Promise.all([
    dashboardHasMissingAccountingDate(tx, scope, 'purchaseInvoice'),
    dashboardHasMissingAccountingDate(tx, scope, 'purchaseReturn'),
    tx.purchaseInvoice.findFirst({ select: { id: true }, where: { ...invoiceWhere, OR: [
      { lines: { none: {} } }, { lines: { some: { status: { not: 'POSTED' } } } }
    ] } }),
    tx.purchaseReturn.findFirst({ select: { id: true }, where: { ...returnWhere, OR: [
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
