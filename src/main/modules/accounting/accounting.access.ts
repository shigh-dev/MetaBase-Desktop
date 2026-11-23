// src\main\modules\accounting\accounting.access.ts
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
export const ACCOUNTING_PERMISSIONS = {
  ACCOUNTS_VIEW: 'accounting.accounts.view', ACCOUNTS_MANAGE: 'accounting.accounts.manage',
  PERIODS_VIEW: 'accounting.periods.view', PERIODS_MANAGE: 'accounting.periods.manage',
  JOURNALS_VIEW: 'accounting.journals.view', JOURNALS_MANAGE: 'accounting.journals.manage',
  POSTING_MANAGE: 'accounting.posting.manage', INTEGRITY_VIEW: 'accounting.integrity.view'
} as const
export type AccountingPermission = typeof ACCOUNTING_PERMISSIONS[keyof typeof ACCOUNTING_PERMISSIONS]
export const ACCOUNTING_RPC_GATE_PERMISSION = 'accounting.rpc.access' as const
export const ACCOUNTING_RPC_GATE_DEFINITION = {
  code: ACCOUNTING_RPC_GATE_PERMISSION, module: 'accounting', resource: 'rpc', action: 'access',
  riskLevel: 'LOW', allowedScope: 'TENANT', canUseOffline: false
} as const
const permissionMeta = [
  ['accounts','view','LOW'], ['accounts','manage','HIGH'],
  ['periods','view','LOW'], ['periods','manage','CRITICAL'],
  ['journals','view','HIGH'], ['journals','manage','CRITICAL'],
  ['posting','manage','CRITICAL'], ['integrity','view','HIGH']
] as const
export const ACCOUNTING_PERMISSION_DEFINITIONS = Object.values(ACCOUNTING_PERMISSIONS).map((code,i) => ({
  code, module: 'accounting' as const, resource: permissionMeta[i][0],
  action: permissionMeta[i][1], riskLevel: permissionMeta[i][2],
  allowedScope: 'LEGAL_ENTITY' as const, canUseOffline: false
}))
export function authorizeAccounting(ctx: RpcContext, code: AccountingPermission,
  legalEntityId: string): Promise<AuthorizedFeatureActor> {
  return authorizeFeatureOperation(ctx, code, { scope: 'LEGAL_ENTITY', legalEntityId })
}
export async function requireAccountingDevice(tx: Prisma.TransactionClient,
  actor: AuthorizedFeatureActor, legalEntityId: string, branchId?: string): Promise<void> {
  const [entity, device] = await Promise.all([
    tx.legalEntity.findFirst({ where: { tenantId: actor.tenantId, id: legalEntityId,
      status: 'ACTIVE', archivedAt: null }, select: { id: true } }),
    tx.device.findFirst({ where: { tenantId: actor.tenantId, id: actor.deviceId,
      legalEntityId, status: 'ACTIVE', trustStatus: 'VERIFIED', archivedAt: null,
      ...(branchId ? { branchId } : {}) }, select: { id: true } })
  ])
  if (!entity || !device) throw new RpcFault('ACCESS_DENIED')
  if (branchId) {
    const branch = await tx.branch.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId, id: branchId, status: 'ACTIVE', archivedAt: null }, select: { id: true } })
    if (!branch) throw new RpcFault('ACCESS_DENIED')
  }
}
export function accountingFailure(error: unknown): never {
  if (error instanceof RpcFault) throw error
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002' || error.code === 'P2034') throw new RpcFault('CONFLICT')
    if (error.code === 'P2003' || error.code === 'P2025') throw new RpcFault('INVALID_REQUEST')
  }
  throw error
}
