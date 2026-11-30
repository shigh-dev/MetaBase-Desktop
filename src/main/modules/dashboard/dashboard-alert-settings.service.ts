// src/main/modules/dashboard/dashboard-alert-settings.service.ts

import type { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { isDashboardAlertSettings, isDashboardAlertSettingsRequest } from '../../../shared/contracts/dashboard/dashboard'
import type { DashboardAlertConfiguration, DashboardAlertSettingsRequest, DashboardAlertSettingsResult } from '../../../shared/contracts/dashboard/dashboard'
import { authorizeDashboardBranch, requireDashboardActiveBranch, requireDashboardCurrentSession } from './dashboard.scope'
import type { DashboardReadScope } from './dashboard-commerce.service'

const KEY = 'stockAlerts'

function isObject(value: Prisma.JsonValue | null): value is Prisma.JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function configuration(value: Prisma.JsonValue | null, version: number): DashboardAlertConfiguration | null {
  if (!Number.isSafeInteger(version) || version < 1 || version >= 2_147_483_647) return null
  if (value === null || (isObject(value) && !Object.hasOwn(value, KEY))) {
    return { version, lowStockUnits: null, expiryWarningDays: null }
  }
  if (!isObject(value)) return null
  const settings: unknown = value[KEY]
  if (!isDashboardAlertSettings(settings)) return null
  return { version, lowStockUnits: settings.lowStockUnits, expiryWarningDays: settings.expiryWarningDays }
}

export async function readDashboardAlertConfiguration(tx: Prisma.TransactionClient, scope: DashboardReadScope): Promise<DashboardAlertConfiguration | null> {
  const row = await tx.branchSettings.findFirst({ where: scope, select: { dashboardSettings: true, dashboardSettingsVersion: true } })
  return row ? configuration(row.dashboardSettings, row.dashboardSettingsVersion) : null
}

export async function canConfigureDashboardAlerts(context: RpcContext, actor: AuthorizedFeatureActor): Promise<boolean> {
  try {
    const manager = await authorizeFeatureOperation(context, 'settings.manage', { scope: 'TENANT' })
    return manager.tenantId === actor.tenantId && manager.userId === actor.userId && manager.sessionId === actor.sessionId &&
      manager.membershipId === actor.membershipId && manager.deviceId === actor.deviceId
  } catch (error) {
    if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
    throw error
  }
}

export async function updateDashboardAlertConfiguration(context: RpcContext, input: DashboardAlertSettingsRequest): Promise<DashboardAlertSettingsResult> {
  if (!isDashboardAlertSettingsRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
  const actor = await authorizeDashboardBranch(context, input)
  if (!await canConfigureDashboardAlerts(context, actor)) throw new RpcFault('ACCESS_DENIED')
  const db = await connectDatabase()
  const scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId }
  const result = await db.$transaction(async tx => {
    await requireDashboardActiveBranch(tx, actor, input)
    const row = await tx.branchSettings.findFirst({ where: scope, select: { id: true, version: true, dashboardSettingsVersion: true, dashboardSettings: true } })
    if (!row) throw new RpcFault('UNAVAILABLE')
    const current = configuration(row.dashboardSettings, row.dashboardSettingsVersion)
    if (!current || current.version !== input.version) throw new RpcFault('CONFLICT')
    const next = { lowStockUnits: input.lowStockUnits, expiryWarningDays: input.expiryWarningDays }
    const response = { legalEntityId: input.legalEntityId, branchId: input.branchId }
    if (current.lowStockUnits === next.lowStockUnits && current.expiryWarningDays === next.expiryWarningDays) {
      return { ...response, configuration: current, changed: false }
    }
    const previous = isObject(row.dashboardSettings) ? row.dashboardSettings : {}
    const updated = await tx.branchSettings.updateMany({
      where: { ...scope, id: row.id, version: row.version, dashboardSettingsVersion: input.version },
      data: { dashboardSettings: { ...previous, [KEY]: next }, dashboardSettingsVersion: { increment: 1 }, version: { increment: 1 } }
    })
    if (updated.count !== 1) throw new RpcFault('CONFLICT')
    return { ...response, configuration: { ...next, version: current.version + 1 }, changed: true }
  })
  await requireDashboardCurrentSession(context, actor)
  if (!await canConfigureDashboardAlerts(context, actor)) throw new RpcFault('ACCESS_DENIED')
  return result
}
