// src\main\modules\purchasing\purchasing.receipts.posting.approval.ts
import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { appendPurchasingDocumentAudit } from './purchasing.documents.audit'

export interface ReceiptApprovalLine {
  readonly id: string
  readonly version: number
  readonly acceptedQuantityScaled: bigint
  readonly acceptedBaseQuantityScaled: bigint
  readonly rejectedQuantityScaled: bigint
  readonly damagedQuantityScaled: bigint
  readonly quarantinedQuantityScaled: bigint
  readonly qualityInspectionReference: string | null
  readonly storageLocationId: string | null
  readonly storageBinId: string | null
}

export function fingerprintInspectedReceipt(lines: readonly ReceiptApprovalLine[]): string {
  const normalized = [...lines].sort((a, b) => a.id.localeCompare(b.id)).map((line) => ({
    id: line.id, version: line.version,
    accepted: line.acceptedQuantityScaled.toString(),
    acceptedBase: line.acceptedBaseQuantityScaled.toString(),
    rejected: line.rejectedQuantityScaled.toString(),
    damaged: line.damagedQuantityScaled.toString(),
    quarantined: line.quarantinedQuantityScaled.toString(),
    inspectionReference: line.qualityInspectionReference,
    storageLocationId: line.storageLocationId, storageBinId: line.storageBinId
  }))
  return createHash('sha256').update(JSON.stringify(normalized), 'utf8').digest('hex')
}

export async function applyVerifiedGoodsReceiptApproval(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  receipt: { id: string; legalEntityId: string; branchId: string; version: number;
    createdById: string | null; inspectedById: string | null },
  fingerprint: string
): Promise<string> {
  if (!receipt.createdById || !receipt.inspectedById ||
    actor.userId === receipt.createdById || actor.userId === receipt.inspectedById) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const requests = await tx.approvalRequest.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: receipt.legalEntityId,
    branchId: receipt.branchId, resourceLegalEntityId: receipt.legalEntityId,
    resourceBranchId: receipt.branchId, resourceType: 'GOODS_RECEIPT',
    resourceId: receipt.id, resourceVersion: receipt.version,
    resourceFingerprint: fingerprint, sourceDocumentType: 'GOODS_RECEIPT',
    sourceDocumentId: receipt.id, actionCode: 'purchasing.goods-receipt.post',
    category: 'PURCHASE', source: 'WORKFLOW', status: 'APPROVED',
    executionMode: 'ONLINE_REQUIRED', requiresOnlineVerification: true,
    requiresSeparationOfDuties: true, allowRequesterApproval: false,
    requiresFreshResourceVersion: true, requiresRevalidationBeforeApply: true
  }, take: 2 })
  if (requests.length !== 1) throw new RpcFault('ACCESS_DENIED')
  const request = requests[0]
  const now = new Date()
  if (!request.approvedAt || request.approvedAt > now ||
    (request.expiresAt !== null && request.expiresAt <= now) ||
    !request.policyKey || request.policyVersion < 1 ||
    request.minimumApproverCount < 1 || request.totalStepCount < 1 ||
    request.verifiedApprovalCount < request.minimumApproverCount ||
    request.verifiedRejectionCount !== 0 || !request.requestedByMembershipId ||
    request.requestedByMembershipId === actor.membershipId) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const [steps, decisions] = await Promise.all([
    tx.approvalStep.findMany({ where: { tenantId: actor.tenantId,
      approvalRequestId: request.id }, select: { status: true,
      requireDistinctApprovers: true, requireOnlineDecision: true,
      allowSelfApproval: true } }),
    tx.approvalDecision.findMany({ where: { tenantId: actor.tenantId,
      approvalRequestId: request.id }, select: { type: true, origin: true,
      verificationStatus: true, decidedByMembershipId: true,
      decidedByUserId: true, revokesDecisionId: true } })
  ])
  if (steps.length !== request.totalStepCount || steps.some((step) =>
    step.status !== 'APPROVED' || !step.requireDistinctApprovers ||
    !step.requireOnlineDecision || step.allowSelfApproval)) throw new RpcFault('ACCESS_DENIED')
  if (decisions.length !== request.verifiedApprovalCount || decisions.some((decision) =>
    decision.type !== 'APPROVE' || decision.origin !== 'INTERACTIVE' ||
    decision.verificationStatus !== 'VERIFIED' || decision.revokesDecisionId !== null ||
    !decision.decidedByMembershipId || !decision.decidedByUserId ||
    decision.decidedByUserId === receipt.createdById ||
    decision.decidedByUserId === receipt.inspectedById ||
    decision.decidedByMembershipId === request.requestedByMembershipId)) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const memberships = decisions.map((decision) => decision.decidedByMembershipId)
  if (new Set(memberships).size !== memberships.length ||
    memberships.length < request.minimumApproverCount) throw new RpcFault('ACCESS_DENIED')
  const changed = await tx.approvalRequest.updateMany({ where: {
    tenantId: actor.tenantId, id: request.id,
    version: request.version, status: 'APPROVED'
  }, data: { status: 'APPLIED', appliedByMembershipId: actor.membershipId,
    appliedAt: now, resultDocumentType: 'GOODS_RECEIPT',
    resultDocumentId: receipt.id, resultDocumentVersion: receipt.version + 1,
    version: { increment: 1 } } })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  await appendPurchasingDocumentAudit(tx, actor, {
    legalEntityId: receipt.legalEntityId, branchId: receipt.branchId,
    actionCode: 'GOODS_RECEIPT_APPROVAL_APPLY', resourceType: 'APPROVAL_REQUEST',
    before: { id: request.id, status: 'APPROVED', version: request.version },
    after: { id: request.id, status: 'APPLIED', version: request.version + 1 },
    changedFields: ['status', 'appliedAt', 'resultDocumentId']
  })
  return request.finalApprovalReference ?? request.requestKey
}
