// src\main\modules\reporting\reporting.scope.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { ReportingBranchScope } from '../../../shared/contracts/reporting/reporting-common'

export async function requireReportingActiveScope(
  tx: Prisma.TransactionClient,
  actor: AuthorizedFeatureActor,
  scope: ReportingBranchScope
): Promise<void> {
  const where = { tenantId: actor.tenantId, legalEntityId: scope.legalEntityId }
  const [entity, branch, device] = await Promise.all([
    tx.legalEntity.findFirst({ where: { tenantId: actor.tenantId,
      id: scope.legalEntityId, status: 'ACTIVE', archivedAt: null }, select: { id: true } }),
    tx.branch.findFirst({ where: { ...where, id: scope.branchId, status: 'ACTIVE',
      archivedAt: null }, select: { id: true } }),
    tx.device.findFirst({ where: { ...where, branchId: scope.branchId,
      id: actor.deviceId, status: 'ACTIVE',
      trustStatus: 'VERIFIED', archivedAt: null }, select: { id: true } })
  ])
  if (!entity || !branch || !device) throw new RpcFault('ACCESS_DENIED')
}
