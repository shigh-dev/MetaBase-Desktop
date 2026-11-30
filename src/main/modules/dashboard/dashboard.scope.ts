// src/main/modules/dashboard/dashboard.scope.ts

import type { Prisma } from '../../../../generated/prisma/client'
import type { DashboardBranchScope } from '../../../shared/contracts/dashboard/dashboard'
import { authorizeFeatureOperation } from '../../platform/authorization/feature.authorization'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authSessionService } from '../auth/auth.session'
import { DASHBOARD_PERMISSIONS } from './dashboard.permissions'

export async function authorizeDashboardBranch(
  context: RpcContext,
  scope: DashboardBranchScope
): Promise<AuthorizedFeatureActor> {
  return authorizeFeatureOperation(context, DASHBOARD_PERMISSIONS.OVERVIEW_VIEW, {
    scope: 'BRANCH', legalEntityId: scope.legalEntityId, branchId: scope.branchId
  })
}

export async function requireDashboardActiveBranch(
  tx: Prisma.TransactionClient,
  actor: AuthorizedFeatureActor,
  scope: DashboardBranchScope
): Promise<{ readonly timeZone: string }> {
  const where = { tenantId: actor.tenantId, legalEntityId: scope.legalEntityId }
  const [entity, branch, device] = await Promise.all([
    tx.legalEntity.findFirst({
      where: { tenantId: actor.tenantId, id: scope.legalEntityId, status: 'ACTIVE', archivedAt: null },
      select: { id: true }
    }),
    tx.branch.findFirst({
      where: { ...where, id: scope.branchId, status: 'ACTIVE', archivedAt: null },
      select: { timeZone: true }
    }),
    tx.device.findFirst({
      where: {
        ...where, id: actor.deviceId, branchId: scope.branchId,
        status: 'ACTIVE', trustStatus: 'VERIFIED', archivedAt: null,
        revokedAt: null, requiresReauthentication: false
      },
      select: { id: true }
    })
  ])

  if (!entity || !branch || !device) throw new RpcFault('ACCESS_DENIED')
  return branch
}

export async function requireDashboardCurrentSession(
  context: RpcContext,
  actor: AuthorizedFeatureActor
): Promise<void> {
  const current = await authSessionService.requireAuthenticated(context.senderId)
    .catch(() => { throw new RpcFault('ACCESS_DENIED') })

  if (current.sessionId !== actor.sessionId || current.userId !== actor.userId ||
    current.tenantId !== actor.tenantId || current.deviceId !== actor.deviceId ||
    current.membershipId !== actor.membershipId) {
    throw new RpcFault('ACCESS_DENIED')
  }
}
