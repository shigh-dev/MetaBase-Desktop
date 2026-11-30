// src/main/modules/dashboard/dashboard-operations.access.ts

import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import type { FeatureScope, AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { DashboardContextRequest } from '../../../shared/contracts/dashboard/dashboard'
import { resolveDashboardReadAccess } from './dashboard.service'
import { INVENTORY_PERMISSIONS } from '../inventory/inventory.permission-definitions'
import { INVENTORY_RPC_GATE_PERMISSION } from '../inventory/inventory.rpc-policy'
import { POS_PERMISSIONS, POS_RPC_GATE_PERMISSION } from '../pos/pos.access'
import { SALES_PERMISSIONS } from '../sales/sales.permission-definitions'
import { PURCHASING_PERMISSIONS } from '../purchasing/purchasing.permission-definitions'
import { PARTIES_PERMISSIONS } from '../parties/parties.permissions'
import { PRODUCT_PERMISSIONS } from '../products/products.permissions'
import { PAYMENTS_PERMISSIONS } from '../payments/payments.access'
import { REPORTING_RPC_GATE_PERMISSION, REPORTING_PERMISSIONS } from '../reporting/reporting.access'

export async function resolveDashboardOperationsAccess(context: RpcContext, input: DashboardContextRequest) {
  const base = await resolveDashboardReadAccess(context, input)
  const tenant: FeatureScope = { scope: 'TENANT' }
  const branch: FeatureScope = { scope: 'BRANCH', legalEntityId: input.legalEntityId, branchId: input.branchId }
  const check = async (code: string, scope: FeatureScope): Promise<boolean> => {
    try {
      const actor = await authorizeFeatureOperation(context, code, scope)
      return actor.sessionId === base.actor.sessionId && actor.userId === base.actor.userId && actor.tenantId === base.actor.tenantId && actor.deviceId === base.actor.deviceId && actor.membershipId === base.actor.membershipId
    } catch (error) {
      if (error instanceof RpcFault && error.code === 'ACCESS_DENIED') return false
      throw error
    }
  }
  const inventoryGate = base.inventory || await check(INVENTORY_RPC_GATE_PERMISSION, tenant)
  const inventoryView = base.inventory || (inventoryGate && await check(INVENTORY_PERMISSIONS.VIEW, branch))
  const balances = base.inventory || (inventoryView && await check(INVENTORY_PERMISSIONS.BALANCES_VIEW, branch))
  const tracking = balances && await check(INVENTORY_PERMISSIONS.TRACKING_VIEW, branch)
  const movements = base.inventory || (inventoryView && await check(INVENTORY_PERMISSIONS.MOVEMENTS_VIEW, branch))
  const posGate = await check(POS_RPC_GATE_PERMISSION, tenant)
  const terminals = posGate && await check(POS_PERMISSIONS.TERMINALS_VIEW, branch)
  const sessions = terminals && await check(POS_PERMISSIONS.SESSIONS_VIEW, branch)
  const newSale = base.sales && await check(SALES_PERMISSIONS.INVOICES_MANAGE, branch)
  const newPurchase = base.purchases && await check(PURCHASING_PERMISSIONS.INVOICES_MANAGE, branch)
  const newProduct = await check(PRODUCT_PERMISSIONS.VIEW, tenant) && await check(PRODUCT_PERMISSIONS.MANAGE, tenant)
  const newCustomer = base.customers && await check(PARTIES_PERMISSIONS.MANAGE, tenant)
  const receivePayment = base.receipts && await check(PAYMENTS_PERMISSIONS.RECEIPTS_MANAGE, branch)
  const makePayment = base.receipts && base.disbursements && base.purchases && await check(PAYMENTS_PERMISSIONS.DISBURSEMENTS_MANAGE, branch)
  const reports = base.sales && await check(REPORTING_RPC_GATE_PERMISSION, tenant) && await check(REPORTING_PERMISSIONS.SALES_VIEW, branch)
  return { ...base, inventoryView, balances, tracking, movements, terminals, sessions, newSale, newPurchase, newProduct, newCustomer, receivePayment, makePayment, reports }
}

export function requireUnchangedOperationsAccess(before: Awaited<ReturnType<typeof resolveDashboardOperationsAccess>>, after: Awaited<ReturnType<typeof resolveDashboardOperationsAccess>>): void {
  const sameActor = (a: AuthorizedFeatureActor, b: AuthorizedFeatureActor): boolean => a.sessionId === b.sessionId && a.userId === b.userId && a.tenantId === b.tenantId && a.deviceId === b.deviceId && a.membershipId === b.membershipId
  if (!sameActor(before.actor, after.actor) || Object.keys(before).some(key => key !== 'actor' && before[key as keyof typeof before] !== after[key as keyof typeof after])) throw new RpcFault('ACCESS_DENIED')
}
