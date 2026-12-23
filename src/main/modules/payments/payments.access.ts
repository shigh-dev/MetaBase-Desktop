// src\main\modules\payments\payments.access.ts
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { Prisma } from '../../../../generated/prisma/client'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { authorizePartiesOperation, PARTIES_PERMISSIONS } from '../parties/parties.permissions'
export const PAYMENTS_PERMISSIONS = {
  METHODS_VIEW: 'payments.methods.view', METHODS_MANAGE: 'payments.methods.manage',
  BANK_VIEW: 'payments.bank.view', BANK_MANAGE: 'payments.bank.manage',
  RECEIPTS_VIEW: 'payments.receipts.view', RECEIPTS_MANAGE: 'payments.receipts.manage',
  DISBURSEMENTS_VIEW: 'payments.disbursements.view',
  DISBURSEMENTS_MANAGE: 'payments.disbursements.manage',
  LIFECYCLE_MANAGE: 'payments.lifecycle.manage',
  ALLOCATIONS_MANAGE: 'payments.allocations.manage',
  CASH_VIEW: 'payments.cash.view', REFUNDS_MANAGE: 'payments.refunds.manage',
  RECONCILIATION_VIEW: 'payments.reconciliation.view',
  INTEGRITY_VIEW: 'payments.integrity.view'
} as const
export type PaymentsPermission = typeof PAYMENTS_PERMISSIONS[keyof typeof PAYMENTS_PERMISSIONS]
export const PAYMENTS_RPC_GATE_PERMISSION = 'payments.rpc.access' as const
export const PAYMENTS_RPC_GATE_DEFINITION = {
  code: PAYMENTS_RPC_GATE_PERMISSION, module: 'payments', resource: 'rpc',
  action: 'access', riskLevel: 'LOW', allowedScope: 'TENANT', canUseOffline: false
} as const
const risks = [
  ['methods', 'view', 'LOW'], ['methods', 'manage', 'HIGH'],
  ['bank', 'view', 'HIGH'], ['bank', 'manage', 'CRITICAL'],
  ['receipts', 'view', 'HIGH'], ['receipts', 'manage', 'CRITICAL'],
  ['disbursements', 'view', 'HIGH'], ['disbursements', 'manage', 'CRITICAL'],
  ['lifecycle', 'manage', 'CRITICAL'], ['allocations', 'manage', 'CRITICAL'],
  ['cash', 'view', 'HIGH'], ['refunds', 'manage', 'CRITICAL'],
  ['reconciliation', 'view', 'HIGH'], ['integrity', 'view', 'HIGH']
] as const
export const PAYMENTS_PERMISSION_DEFINITIONS = Object.values(PAYMENTS_PERMISSIONS)
  .map((code, index) => ({ code, module: 'payments' as const,
    resource: risks[index][0], action: risks[index][1], riskLevel: risks[index][2],
    allowedScope: code === PAYMENTS_PERMISSIONS.METHODS_MANAGE ?
      'TENANT' as const : 'BRANCH' as const, canUseOffline: false }))
export function authorizePaymentMethodManage(context: RpcContext): Promise<AuthorizedFeatureActor> {
  return authorizeFeatureOperation(context, PAYMENTS_PERMISSIONS.METHODS_MANAGE,
    { scope: 'TENANT' })
}
export function authorizePayment(context: RpcContext, permission: PaymentsPermission,
  legalEntityId: string, branchId: string): Promise<AuthorizedFeatureActor> {
  return authorizeFeatureOperation(context, permission,
    { scope: 'BRANCH', legalEntityId, branchId })
}
export async function authorizeSensitivePayment(context: RpcContext,
  permission: PaymentsPermission, legalEntityId: string,
  branchId: string): Promise<AuthorizedFeatureActor> {
  const actor = await authorizePayment(context, permission, legalEntityId, branchId)
  const party=await authorizePartiesOperation(context, PARTIES_PERMISSIONS.SENSITIVE_VIEW)
  if(!samePaymentsActor(actor,party))throw new RpcFault('ACCESS_DENIED')
  return actor
}

export async function requirePaymentsActiveDevice(tx: Prisma.TransactionClient,
  actor: AuthorizedFeatureActor, legalEntityId: string, branchId: string): Promise<void> {
  const [branch, device] = await Promise.all([
    tx.branch.findFirst({ where: { tenantId: actor.tenantId, legalEntityId,
      id: branchId, status: 'ACTIVE', archivedAt: null }, select: { id: true } }),
    tx.device.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId, branchId, id: actor.deviceId, status: 'ACTIVE',
      trustStatus: 'VERIFIED', archivedAt: null }, select: { id: true } })
  ])
  if (!branch || !device) throw new RpcFault('ACCESS_DENIED')
}

export function samePaymentsActor(a:AuthorizedFeatureActor,b:AuthorizedFeatureActor):boolean{
 return a.tenantId===b.tenantId&&a.userId===b.userId&&a.deviceId===b.deviceId&&a.sessionId===b.sessionId&&a.membershipId===b.membershipId
}
