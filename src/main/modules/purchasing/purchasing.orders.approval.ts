// src\main\modules\purchasing\purchasing.orders.approval.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { appendPurchasingDocumentAudit } from './purchasing.documents.audit'

const actionCode = 'purchasing.purchase-order.approve'
const resourceType = 'PURCHASE_ORDER'

export async function verifySubmittedPurchaseApproval(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  order: { id: string; legalEntityId: string; branchId: string; version: number },
  lineFingerprint: string
): Promise<void> {
  const requests = await tx.approvalRequest.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: order.legalEntityId, branchId: order.branchId,
    resourceLegalEntityId: order.legalEntityId, resourceBranchId: order.branchId,
    resourceType, resourceId: order.id, resourceVersion: order.version + 1,
    resourceFingerprint: lineFingerprint, actionCode, category: 'PURCHASE',
    status: { in: ['SUBMITTED', 'IN_REVIEW'] }, source: 'WORKFLOW',
    requestedByMembershipId: actor.membershipId, executionMode: 'ONLINE_REQUIRED',
    requiresOnlineVerification: true, requiresSeparationOfDuties: true,
    allowRequesterApproval: false, requiresFreshResourceVersion: true,
    requiresRevalidationBeforeApply: true
  }, take: 2 })
  if (requests.length !== 1 || !requests[0].policyKey ||
    requests[0].policyVersion < 1 || requests[0].totalStepCount < 1 ||
    requests[0].minimumApproverCount < 1 ||
    requests[0].expiresAt && requests[0].expiresAt <= new Date()) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const steps = await tx.approvalStep.findMany({ where: {
    tenantId: actor.tenantId, approvalRequestId: requests[0].id
  }, select: { id: true, requireDistinctApprovers: true,
    requireOnlineDecision: true, allowSelfApproval: true } })
  if (steps.length !== requests[0].totalStepCount || steps.some((step) =>
    !step.requireDistinctApprovers || !step.requireOnlineDecision || step.allowSelfApproval)) {
    throw new RpcFault('ACCESS_DENIED')
  }
}

export async function applyVerifiedPurchaseApproval(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  order: { id: string; legalEntityId: string; branchId: string; version: number;
    requestedById: string | null }, lineFingerprint: string
): Promise<string> {
  if (actor.userId === order.requestedById) throw new RpcFault('ACCESS_DENIED')
  const requests = await tx.approvalRequest.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: order.legalEntityId, branchId: order.branchId,
    resourceLegalEntityId: order.legalEntityId, resourceBranchId: order.branchId,
    resourceType, resourceId: order.id, resourceVersion: order.version,
    resourceFingerprint: lineFingerprint, actionCode, category: 'PURCHASE',
    source: 'WORKFLOW', status: 'APPROVED', executionMode: 'ONLINE_REQUIRED',
    requiresOnlineVerification: true, requiresSeparationOfDuties: true,
    allowRequesterApproval: false, requiresFreshResourceVersion: true,
    requiresRevalidationBeforeApply: true
  }, take: 2 })
  if (requests.length !== 1) throw new RpcFault('ACCESS_DENIED')
  const request = requests[0]
  const now = new Date()
  if (!request.approvedAt || request.approvedAt > now ||
    request.expiresAt && request.expiresAt <= now ||
    !request.policyKey || request.policyVersion < 1 ||
    request.minimumApproverCount < 1 || request.totalStepCount < 1 ||
    request.verifiedApprovalCount < request.minimumApproverCount ||
    request.verifiedRejectionCount !== 0 ||
    !request.requestedByMembershipId ||
    request.requestedByMembershipId === actor.membershipId) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const [steps, decisions] = await Promise.all([
    tx.approvalStep.findMany({ where: { tenantId: actor.tenantId,
      approvalRequestId: request.id }, select: { status: true, requireDistinctApprovers: true,
      requireOnlineDecision: true, allowSelfApproval: true } }),
    tx.approvalDecision.findMany({ where: { tenantId: actor.tenantId,
      approvalRequestId: request.id }, select: { type: true, origin: true,
      verificationStatus: true, decidedByMembershipId: true, revokesDecisionId: true } })
  ])
  if (steps.length !== request.totalStepCount || steps.some((step) =>
    step.status !== 'APPROVED' || !step.requireDistinctApprovers ||
    !step.requireOnlineDecision || step.allowSelfApproval)) throw new RpcFault('ACCESS_DENIED')
  if (decisions.length !== request.verifiedApprovalCount || decisions.some((decision) =>
    decision.type !== 'APPROVE' || decision.origin !== 'INTERACTIVE' ||
    decision.verificationStatus !== 'VERIFIED' || decision.revokesDecisionId !== null ||
    !decision.decidedByMembershipId ||
    decision.decidedByMembershipId === request.requestedByMembershipId)) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const members = decisions.map((decision) => decision.decidedByMembershipId)
  if (new Set(members).size !== members.length ||
    members.length < request.minimumApproverCount) throw new RpcFault('ACCESS_DENIED')
  const updated = await tx.approvalRequest.updateMany({ where: {
    tenantId: actor.tenantId, id: request.id,
    version: request.version, status: 'APPROVED'
  }, data: { status: 'APPLIED', appliedByMembershipId: actor.membershipId,
    appliedAt: now, resultDocumentType: resourceType, resultDocumentId: order.id,
    resultDocumentVersion: order.version + 1, version: { increment: 1 } } })
  if (updated.count !== 1) throw new RpcFault('CONFLICT')
  await appendPurchasingDocumentAudit(tx, actor, {
    legalEntityId: order.legalEntityId, branchId: order.branchId,
    actionCode: 'PURCHASE_APPROVAL_APPLY', resourceType: 'APPROVAL_REQUEST',
    before: { id: request.id, version: request.version, status: 'APPROVED' },
    after: { id: request.id, version: request.version + 1, status: 'APPLIED' },
    changedFields: ['status', 'appliedAt', 'resultDocumentId']
  })
  return request.finalApprovalReference ?? request.requestKey
}

export async function verifyAppliedPurchaseApproval(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  order: { id: string; legalEntityId: string; branchId: string;
    approvalReference: string | null; approvedById: string | null;
    approvedAt: Date | null }
): Promise<void> {
  if (!order.approvedAt || !order.approvedById || !order.approvalReference) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const requests = await tx.approvalRequest.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: order.legalEntityId, branchId: order.branchId,
    resourceLegalEntityId: order.legalEntityId, resourceBranchId: order.branchId,
    resourceType, resourceId: order.id, actionCode, category: 'PURCHASE',
    status: 'APPLIED', executionMode: 'ONLINE_REQUIRED', source: 'WORKFLOW',
    requiresOnlineVerification: true, requiresSeparationOfDuties: true,
    allowRequesterApproval: false, requiresFreshResourceVersion: true,
    requiresRevalidationBeforeApply: true
  }, take: 2 })
  if (requests.length !== 1 || requests[0].resultDocumentId !== order.id ||
    !requests[0].appliedAt || !requests[0].approvedAt ||
    requests[0].approvedAt > order.approvedAt ||
    requests[0].appliedAt > order.approvedAt ||
    (requests[0].finalApprovalReference ?? requests[0].requestKey) !== order.approvalReference ||
    !requests[0].policyKey || requests[0].policyVersion < 1) {
    throw new RpcFault('ACCESS_DENIED')
  }
}
