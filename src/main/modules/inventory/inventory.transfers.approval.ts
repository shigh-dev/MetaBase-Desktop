import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'
import { appendInventoryTransferAudit } from './inventory.transfers.audit'

/** Exact, verified ONLINE_APPROVAL of the current StockTransfer version. No UI boolean. */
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
