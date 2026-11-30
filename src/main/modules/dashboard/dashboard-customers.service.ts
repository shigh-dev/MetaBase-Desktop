// src/main/modules/dashboard/dashboard-customers.service.ts

import type { Prisma } from '../../../../generated/prisma/client'
import { dashboardReady } from '../../../shared/contracts/dashboard/dashboard'
import type { DashboardCustomerCounts, DashboardMetric } from '../../../shared/contracts/dashboard/dashboard'
import type { DashboardReadPeriod } from './dashboard-commerce.service'

function customerWhere(tenantId: string, canReadSensitive: boolean): Prisma.PartyWhereInput {
  return {
    tenantId, archivedAt: null, mergedIntoPartyId: null,
    status: { notIn: ['DRAFT', 'MERGED', 'ARCHIVED'] },
    ...(canReadSensitive ? {} : { privacyLevel: 'TENANT', isSensitive: false }),
    roles: { some: { tenantId, roleType: 'CUSTOMER', status: { not: 'ARCHIVED' }, archivedAt: null } }
  }
}

export async function readDashboardNewCustomers(
  tx: Prisma.TransactionClient, tenantId: string, period: DashboardReadPeriod, canReadSensitive: boolean
): Promise<number> {
  return tx.party.count({ where: { ...customerWhere(tenantId, canReadSensitive), roles: { some: {
    tenantId, roleType: 'CUSTOMER', status: { not: 'ARCHIVED' }, archivedAt: null, createdAt: period
  } } } })
}

export async function readDashboardCustomers(
  tx: Prisma.TransactionClient, tenantId: string, period: DashboardReadPeriod, canReadSensitive: boolean
): Promise<DashboardMetric<DashboardCustomerCounts>> {
  const where = customerWhere(tenantId, canReadSensitive)
  const [total, active, newInPeriod] = await Promise.all([
    tx.party.count({ where }),
    tx.party.count({ where: { ...where, status: 'ACTIVE',
      roles: { some: { tenantId, roleType: 'CUSTOMER', status: 'ACTIVE', archivedAt: null } } } }),
    readDashboardNewCustomers(tx, tenantId, period, canReadSensitive)
  ])
  return dashboardReady({ scope: 'TENANT', total, active, newInPeriod })
}

export async function readDashboardNewCustomerTrend(
  tx: Prisma.TransactionClient, tenantId: string, periods: readonly DashboardReadPeriod[], canReadSensitive: boolean
): Promise<number[]> {
  if (periods.length <= 1) return Promise.all(periods.map(period => readDashboardNewCustomers(tx, tenantId, period, canReadSensitive)))
  const limit = 2000
  const eligible = periods.filter(period => period.gte < period.lt)
  if (!eligible.length) return periods.map(() => 0)
  const gte = new Date(Math.min(...eligible.map(period => period.gte.getTime())))
  const lt = new Date(Math.max(...eligible.map(period => period.lt.getTime())))
  const { roles: _roles, ...party } = customerWhere(tenantId, canReadSensitive)
  const rows = await tx.partyRole.findMany({ where: { tenantId, roleType: 'CUSTOMER', status: { not: 'ARCHIVED' },
    archivedAt: null, createdAt: { gte, lt }, party }, select: { partyId: true, createdAt: true }, take: limit + 1 })
  if (rows.length > limit) {
    const counts: number[] = []
    for (const period of periods) counts.push(await readDashboardNewCustomers(tx, tenantId, period, canReadSensitive))
    return counts
  }
  const buckets = periods.map(() => new Set<string>())
  for (const row of rows) {
    for (let index = 0; index < periods.length; index++) {
      if (row.createdAt >= periods[index].gte && row.createdAt < periods[index].lt) buckets[index].add(row.partyId)
    }
  }
  return buckets.map(bucket => bucket.size)
}
