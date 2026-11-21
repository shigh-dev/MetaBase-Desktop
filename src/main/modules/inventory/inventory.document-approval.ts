import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { AuthorizedInventoryActor } from './inventory.permission-definitions'
import { appendInventoryDocumentAudit } from './inventory.documents.audit'

/** Verifies the persisted, online-verified approval, not a renderer-supplied approval flag. */
export async function verifyApprovedInventoryDocument(
  tx: Prisma.TransactionClient,
  actor: AuthorizedInventoryActor,
  resource: {
    readonly legalEntityId: string
    readonly branchId: string
    readonly resourceType: 'STOCK_COUNT' | 'STOCK_ADJUSTMENT'
    readonly resourceId: string
    readonly version: number
    readonly actionCode: 'inventory.stock-count.approve' | 'inventory.stock-adjustment.approve'
  }
): Promise<string> {
  const category = resource.resourceType === 'STOCK_COUNT' ? 'GENERAL' : 'STOCK_ADJUSTMENT'
  const requests = await tx.approvalRequest.findMany({
    where: {
      tenantId: actor.tenantId, legalEntityId: resource.legalEntityId,
      branchId: resource.branchId, resourceLegalEntityId: resource.legalEntityId,
      resourceBranchId: resource.branchId, resourceType: resource.resourceType,
      resourceId: resource.resourceId, resourceVersion: resource.version,
      actionCode: resource.actionCode, category, status: 'APPROVED',
      executionMode: 'ONLINE_REQUIRED', requiresOnlineVerification: true,
      requiresSeparationOfDuties: true, allowRequesterApproval: false,
      requiresFreshResourceVersion: true, requiresRevalidationBeforeApply: true
    }, take: 2
  })
  if (requests.length !== 1) throw new RpcFault('ACCESS_DENIED')
  const request = requests[0]
  const now = new Date()
  if (!request.approvedAt || request.approvedAt > now ||
    (request.expiresAt !== null && request.expiresAt <= now) ||
    !request.policyKey || request.policyVersion < 1 ||
    request.minimumApproverCount < 1 ||
    request.verifiedApprovalCount < request.minimumApproverCount ||
    request.verifiedRejectionCount !== 0 ||
    !request.requestedByMembershipId || !request.requiresRevalidationBeforeApply) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const [steps, decisions] = await Promise.all([
    tx.approvalStep.findMany({ where: { tenantId: actor.tenantId,
      approvalRequestId: request.id }, select: { status: true, requireDistinctApprovers: true,
      requireOnlineDecision: true, allowSelfApproval: true } }),
    tx.approvalDecision.findMany({ where: { tenantId: actor.tenantId,
      approvalRequestId: request.id, verificationStatus: 'VERIFIED' },
      select: { type: true, origin: true, decidedByMembershipId: true, revokesDecisionId: true } })
  ])
  if (steps.length === 0 || steps.length !== request.totalStepCount ||
    steps.some((step) => step.status !== 'APPROVED' || !step.requireDistinctApprovers ||
      !step.requireOnlineDecision || step.allowSelfApproval)) throw new RpcFault('ACCESS_DENIED')
  if (decisions.some((decision) => decision.type !== 'APPROVE' ||
    decision.origin !== 'INTERACTIVE' ||
    decision.revokesDecisionId !== null || !decision.decidedByMembershipId)) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const approvers = decisions.map((decision) => decision.decidedByMembershipId)
  const distinct = new Set(approvers)
  if (approvers.length !== request.verifiedApprovalCount ||
    distinct.size !== approvers.length || distinct.size < request.minimumApproverCount ||
    distinct.has(request.requestedByMembershipId) ||
    !approvers.every((membership) => membership !== null)) throw new RpcFault('ACCESS_DENIED')
  return request.finalApprovalReference ?? request.requestKey
}

/** Applies the already-verified approval in the SAME source document transaction.
 * Source document updates roll back with this CAS transition and its AuditEvent. */
export async function applyApprovedInventoryDocument(
  tx: Prisma.TransactionClient,
  actor: AuthorizedInventoryActor,
  resource: {
    readonly legalEntityId: string
    readonly branchId: string
    readonly resourceType: 'STOCK_COUNT' | 'STOCK_ADJUSTMENT'
    readonly resourceId: string
    readonly version: number
    readonly actionCode: 'inventory.stock-count.approve' | 'inventory.stock-adjustment.approve'
  }
): Promise<string> {
  const reference = await verifyApprovedInventoryDocument(tx, actor, resource)
  const matches = await tx.approvalRequest.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: resource.legalEntityId,
    branchId: resource.branchId, resourceLegalEntityId: resource.legalEntityId,
    resourceBranchId: resource.branchId, resourceType: resource.resourceType,
    resourceId: resource.resourceId, resourceVersion: resource.version,
    actionCode: resource.actionCode, status: 'APPROVED'
  }, select: { id: true, status: true, version: true }, take: 2 })
  if (matches.length !== 1) throw new RpcFault('CONFLICT')
  const request = matches[0]
  const changed = await tx.approvalRequest.updateMany({ where: {
    tenantId: actor.tenantId, id: request.id, version: request.version,
    status: 'APPROVED'
  }, data: {
    status: 'APPLIED', appliedByMembershipId: actor.membershipId,
    appliedAt: new Date(), resultDocumentType: resource.resourceType,
    resultDocumentId: resource.resourceId, resultDocumentVersion: resource.version + 1,
    version: { increment: 1 }
  } })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  await appendInventoryDocumentAudit(tx, actor, {
    legalEntityId: resource.legalEntityId, branchId: resource.branchId,
    actionCode: 'APPROVAL_APPLY', resourceType: 'APPROVAL_REQUEST',
    before: request, after: { id: request.id, status: 'APPLIED',
      version: request.version + 1 },
    fields: ['status', 'appliedAt', 'appliedByMembershipId', 'resultDocumentId']
  })
  return reference
}
