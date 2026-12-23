import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { FeaturePermissionManifest } from '../../platform/permissions/feature-permissions.registry'

export const PARTIES_PERMISSIONS = {
  VIEW: 'parties.view',
  MANAGE: 'parties.manage',
  STATUS_MANAGE: 'parties.status.manage',
  SENSITIVE_VIEW: 'parties.sensitive.view',
  SENSITIVE_MANAGE: 'parties.sensitive.manage'
} as const

export const PARTIES_PERMISSION_DEFINITIONS = [
  {
    code: PARTIES_PERMISSIONS.VIEW,
    module: 'parties',
    resource: 'parties',
    action: 'view',
    riskLevel: 'LOW',
    allowedScope: 'TENANT',
    canUseOffline: true
  },
  {
    code: PARTIES_PERMISSIONS.MANAGE,
    module: 'parties',
    resource: 'parties',
    action: 'manage',
    riskLevel: 'HIGH',
    allowedScope: 'TENANT',
    canUseOffline: true
  },
  {
    code: PARTIES_PERMISSIONS.STATUS_MANAGE,
    module: 'parties',
    resource: 'status',
    action: 'manage',
    riskLevel: 'HIGH',
    allowedScope: 'TENANT',
    canUseOffline: true
  },
  {
    code: PARTIES_PERMISSIONS.SENSITIVE_VIEW,
    module: 'parties',
    resource: 'sensitive',
    action: 'view',
    riskLevel: 'HIGH',
    allowedScope: 'TENANT',
    canUseOffline: true
  },
  {
    code: PARTIES_PERMISSIONS.SENSITIVE_MANAGE,
    module: 'parties',
    resource: 'sensitive',
    action: 'manage',
    riskLevel: 'CRITICAL',
    allowedScope: 'TENANT',
    canUseOffline: true
  }
] as const

export type PartiesPermissionCode =
  (typeof PARTIES_PERMISSIONS)[keyof typeof PARTIES_PERMISSIONS]

const manifest = {
  id: 'parties',
  definitions: PARTIES_PERMISSION_DEFINITIONS
} satisfies FeaturePermissionManifest

export default manifest

export interface PartiesActor {
  readonly userId: string
  readonly tenantId: string
  readonly deviceId: string
  readonly sessionId: string
  readonly membershipId: string
}

export async function authorizePartiesOperation(
  context: RpcContext,
  permissionCode: PartiesPermissionCode
): Promise<PartiesActor> {
  const { authorizeFeatureOperation } = await import(
    '../../platform/authorization/feature.authorization'
  )
  return authorizeFeatureOperation(context, permissionCode, { scope: 'TENANT' })
}

// Both read and write require explicit financial-data permissions; roles do not imply money access.
export async function authorizePartyFinancialOperation(context: RpcContext, write: boolean): Promise<PartiesActor> {
  const codes=write?[PARTIES_PERMISSIONS.SENSITIVE_MANAGE,PARTIES_PERMISSIONS.MANAGE,PARTIES_PERMISSIONS.SENSITIVE_VIEW]:[PARTIES_PERMISSIONS.SENSITIVE_VIEW,PARTIES_PERMISSIONS.VIEW]
  const actors=await Promise.all(codes.map(code=>authorizePartiesOperation(context,code)))
  const actor=actors[0]
  if(actors.some(a=>a.tenantId!==actor.tenantId||a.userId!==actor.userId||a.sessionId!==actor.sessionId||a.deviceId!==actor.deviceId||a.membershipId!==actor.membershipId)){
    const {RpcFault}=await import('../../platform/ipc/rpc-router')
    throw new RpcFault('ACCESS_DENIED')
  }
  return actor
}
