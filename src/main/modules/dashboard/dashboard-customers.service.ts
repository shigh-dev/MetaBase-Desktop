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
