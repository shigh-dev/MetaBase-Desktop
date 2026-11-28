// src/main/modules/inventory/inventory.transfers.approval.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'
import { appendInventoryTransferAudit } from './inventory.transfers.audit'


export async function applyApprovedStockTransfer(
  tx: Prisma.TransactionClient,
  actor: AuthorizedInventoryActor,
  transfer: { id: string; legalEntityId: string; fromBranchId: string;
    toBranchId: string; version: number; status: string; requestedById: string | null }
): Promise<string> {
  if (transfer.status !== 'PENDING_APPROVAL' || transfer.requestedById === actor.userId) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const requests = await tx.approvalRequest.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: transfer.legalEntityId,
    branchId: transfer.fromBranchId, resourceLegalEntityId: transfer.legalEntityId,
    resourceBranchId: transfer.fromBranchId,
    resourceType: 'STOCK_TRANSFER', resourceId: transfer.id,
    resourceVersion: transfer.version, actionCode: 'inventory.stock-transfer.approve',
    category: 'STOCK_TRANSFER', status: 'APPROVED',
    executionMode: 'ONLINE_REQUIRED', requiresOnlineVerification: true,
    requiresSeparationOfDuties: true, allowRequesterApproval: false,
    requiresFreshResourceVersion: true, requiresRevalidationBeforeApply: true
  }, take: 2 })
  if (requests.length !== 1) throw new RpcFault('ACCESS_DENIED')
  const request = requests[0]
  const now = new Date()
  if (!request.approvedAt || request.approvedAt > now ||
    request.expiresAt && request.expiresAt <= now ||
    !request.policyKey || request.policyVersion < 1 ||
    request.minimumApproverCount < 1 ||
    request.verifiedApprovalCount < request.minimumApproverCount ||
    request.verifiedRejectionCount !== 0) throw new RpcFault('ACCESS_DENIED')
  const [steps, decisions] = await Promise.all([
    tx.approvalStep.findMany({ where: { tenantId: actor.tenantId,
      approvalRequestId: request.id }, select: { status: true,
        requireDistinctApprovers: true, requireOnlineDecision: true, allowSelfApproval: true } }),
    tx.approvalDecision.findMany({ where: { tenantId: actor.tenantId,
      approvalRequestId: request.id, verificationStatus: 'VERIFIED' },
      select: { type: true, origin: true, decidedByMembershipId: true,
        revokesDecisionId: true } })
  ])
  if (steps.length < 1 || steps.length !== request.totalStepCount ||
    steps.some((step) => step.status !== 'APPROVED' ||
      !step.requireDistinctApprovers || !step.requireOnlineDecision || step.allowSelfApproval) ||
    decisions.some((decision) => decision.type !== 'APPROVE' ||
      decision.origin !== 'INTERACTIVE' || decision.revokesDecisionId !== null ||
      !decision.decidedByMembershipId)) throw new RpcFault('ACCESS_DENIED')
  const memberships: (string | null)[] = decisions.map((decision) => decision.decidedByMembershipId)
  const distinct = new Set(memberships)
  if (memberships.length !== request.verifiedApprovalCount ||
    distinct.size !== memberships.length || distinct.size < request.minimumApproverCount ||
    distinct.has(request.requestedByMembershipId)) throw new RpcFault('ACCESS_DENIED')
  const updated = await tx.approvalRequest.updateMany({ where: {
    id: request.id, tenantId: actor.tenantId, version: request.version,
    status: 'APPROVED'
  }, data: { status: 'APPLIED', appliedByMembershipId: actor.membershipId,
    appliedAt: now, resultDocumentType: 'STOCK_TRANSFER',
    resultDocumentId: transfer.id, resultDocumentVersion: transfer.version + 1,
    version: { increment: 1 } } })
  if (updated.count !== 1) throw new RpcFault('CONFLICT')
  await appendInventoryTransferAudit(tx, actor, {
    legalEntityId: transfer.legalEntityId, branchId: transfer.fromBranchId,
    actionCode: 'APPROVAL_APPLY', resourceType: 'APPROVAL_REQUEST',
    before: { id: request.id, version: request.version, status: request.status },
    after: { id: request.id, version: request.version + 1, status: 'APPLIED' },
    fields: ['status', 'appliedAt', 'resultDocumentId']
  })
  return request.finalApprovalReference ?? request.requestKey
}

export async function assertLocalTransferOwner(
  tx: Prisma.TransactionClient, actor: AuthorizedInventoryActor,
  scope: { legalEntityId: string; fromBranchId: string; toBranchId: string }
): Promise<void> {
  const now = new Date()
  const [member, members, role, settings, branchSettings] = await Promise.all([
    tx.userMembership.findFirst({ where: { tenantId: actor.tenantId, id: actor.membershipId,
      userId: actor.userId, status: 'ACTIVE', archivedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, select: { id: true } }),
    tx.userMembership.findMany({ where: { tenantId: actor.tenantId,
      status: { notIn: ['REVOKED', 'LEFT'] } }, select: { id: true }, take: 2 }),
    tx.role.findFirst({ where: { tenantId: actor.tenantId, ownerKey: actor.tenantId,
      code: 'OWNER', kind: 'TENANT', status: 'ACTIVE', archivedAt: null,
      isSystemProtected: true, isAssignable: false }, select: { id: true } }),
    tx.legalEntitySettings.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: scope.legalEntityId }, select: { allowCrossBranchTransfers: true } }),
    tx.branchSettings.findMany({ where: { tenantId: actor.tenantId, legalEntityId: scope.legalEntityId,
      branchId: { in: [...new Set([scope.fromBranchId, scope.toBranchId])] } },
      select: { branchId: true, allowOfflineStockMovements: true } })
  ])
  if (!member || members.length !== 1 || members[0].id !== member.id || !role || !settings ||
    (scope.fromBranchId !== scope.toBranchId && !settings.allowCrossBranchTransfers) ||
    branchSettings.length !== new Set([scope.fromBranchId, scope.toBranchId]).size ||
    branchSettings.some(row => !row.allowOfflineStockMovements)) throw new RpcFault('ACCESS_DENIED')
  const assignment = await tx.roleAssignment.findFirst({ where: { tenantId: actor.tenantId,
    membershipId: actor.membershipId, roleId: role.id, scope: 'TENANT',
    targetKey: `TENANT:${actor.tenantId}`, status: 'ACTIVE', revokedAt: null,
    validFrom: { lte: now }, OR: [{ validUntil: null }, { validUntil: { gt: now } }] }, select: { id: true } })
  if (!assignment) throw new RpcFault('ACCESS_DENIED')
}
