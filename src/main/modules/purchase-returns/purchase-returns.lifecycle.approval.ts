// src\main\modules\purchase-returns\purchase-returns.lifecycle.approval.ts
import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import { purchaseReturnCurrencyTotals } from './purchase-returns.data'
import type { PurchaseReturnActor } from './purchase-returns.permission-definitions'
import { appendPurchaseReturnLifecycleAudit } from './purchase-returns.lifecycle.audit'

type ReturnDocument = Prisma.PurchaseReturnGetPayload<{ include: { lines: true } }>

const actionCode = 'purchase-returns.return.approve'
const resourceType = 'PURCHASE_RETURN'

export function fingerprintPurchaseReturnApproval(document: ReturnDocument): string {
  const normalized = {
    id: document.id, invoiceId: document.originalPurchaseInvoiceId,
    supplierPartyId: document.supplierPartyId, returnCode: document.returnCode,
    reason: document.reason, description: document.description,
    currencyTotals: purchaseReturnCurrencyTotals(document.currencyTotalsSnapshot),
    lines: [...document.lines].sort((a, b) => a.lineKey.localeCompare(b.lineKey)).map((line) => ({
      lineKey: line.lineKey, invoiceLineId: line.originalPurchaseInvoiceLineId,
      reason: line.reason, disposition: line.disposition,
      productId: line.productId, productVariantId: line.productVariantId,
      unitId: line.unitId, unitOwnerKey: line.unitOwnerKey,
      warehouseId: line.warehouseId, currencyCode: line.currencyCode,
      returnedQuantityScaled: line.returnedQuantityScaled.toString(),
      returnedBaseQuantityScaled: line.returnedBaseQuantityScaled.toString(),
      quantityScale: line.quantityScale, baseQuantityScale: line.baseQuantityScale,
      conversionNumerator: line.conversionNumerator.toString(),
      conversionDenominator: line.conversionDenominator.toString(),
      originalUnitPriceScaled: line.originalUnitPriceScaled.toString(),
      returnUnitPriceScaled: line.returnUnitPriceScaled.toString(),
      unitPriceScale: line.unitPriceScale,
      totalMinor: line.lineTotalMinor.toString(),
      taxMinor: line.taxMinor.toString(), discountMinor: line.discountMinor.toString()
    }))
  }
  return createHash('sha256').update(JSON.stringify(normalized), 'utf8').digest('hex')
}

export async function verifySubmittedPurchaseReturnApproval(
  tx: Prisma.TransactionClient, actor: PurchaseReturnActor,
  document: ReturnDocument, fingerprint: string
): Promise<void> {
  const requests = await tx.approvalRequest.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: document.legalEntityId,
    branchId: document.branchId, resourceLegalEntityId: document.legalEntityId,
    resourceBranchId: document.branchId, resourceType, resourceId: document.id,
    resourceVersion: document.version + 1, resourceFingerprint: fingerprint,
    actionCode, category: 'PURCHASE', source: 'WORKFLOW',
    executionMode: 'ONLINE_REQUIRED', status: { in: ['SUBMITTED', 'IN_REVIEW'] },
    requestedByMembershipId: actor.membershipId,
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

export async function applyVerifiedPurchaseReturnApproval(
  tx: Prisma.TransactionClient, actor: PurchaseReturnActor,
  document: ReturnDocument, fingerprint: string
): Promise<string> {
  if (!document.requestedById || document.requestedById === actor.userId) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const requests = await tx.approvalRequest.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: document.legalEntityId,
    branchId: document.branchId, resourceLegalEntityId: document.legalEntityId,
    resourceBranchId: document.branchId, resourceType, resourceId: document.id,
    resourceVersion: document.version, resourceFingerprint: fingerprint,
    actionCode, category: 'PURCHASE', source: 'WORKFLOW', status: 'APPROVED',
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
    request.minimumApproverCount < 1 || request.totalStepCount < 1 ||
    request.verifiedApprovalCount < request.minimumApproverCount ||
    request.verifiedRejectionCount !== 0 || !request.requestedByMembershipId ||
    request.requestedByMembershipId === actor.membershipId ||
    !document.submittedAt || request.approvedAt < document.submittedAt) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const requester = await tx.userMembership.findFirst({ where: {
    tenantId: actor.tenantId, id: request.requestedByMembershipId,
    userId: document.requestedById, status: 'ACTIVE'
  }, select: { id: true } })
  if (!requester) throw new RpcFault('ACCESS_DENIED')
  const [steps, decisions] = await Promise.all([
    tx.approvalStep.findMany({ where: {
      tenantId: actor.tenantId, approvalRequestId: request.id
    }, select: { status: true, requireDistinctApprovers: true,
      requireOnlineDecision: true, allowSelfApproval: true } }),
    tx.approvalDecision.findMany({ where: {
      tenantId: actor.tenantId, approvalRequestId: request.id
    }, select: { type: true, origin: true, verificationStatus: true,
      decidedByMembershipId: true, decidedByUserId: true, revokesDecisionId: true } })
  ])
  if (steps.length !== request.totalStepCount || steps.some((step) =>
    step.status !== 'APPROVED' || !step.requireDistinctApprovers ||
    !step.requireOnlineDecision || step.allowSelfApproval) ||
    decisions.length !== request.verifiedApprovalCount || decisions.some((decision) =>
      decision.type !== 'APPROVE' || decision.origin !== 'INTERACTIVE' ||
      decision.verificationStatus !== 'VERIFIED' || decision.revokesDecisionId !== null ||
      !decision.decidedByMembershipId || !decision.decidedByUserId ||
      decision.decidedByMembershipId === request.requestedByMembershipId ||
      decision.decidedByUserId === document.requestedById) ||
    new Set(decisions.map((decision) => decision.decidedByMembershipId)).size !==
      decisions.length) throw new RpcFault('ACCESS_DENIED')
  const decisionMembershipIds = decisions.map((decision) => decision.decidedByMembershipId)
    .filter((id): id is string => id !== null)
  const memberships = await tx.userMembership.findMany({ where: {
    tenantId: actor.tenantId, id: { in: decisionMembershipIds }, status: 'ACTIVE'
  }, select: { id: true, userId: true } })
  const users = new Map(memberships.map((member) => [member.id, member.userId]))
  if (memberships.length !== decisions.length || decisions.some((decision) =>
    !decision.decidedByMembershipId ||
    users.get(decision.decidedByMembershipId) !== decision.decidedByUserId)) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const updated = await tx.approvalRequest.updateMany({ where: {
    tenantId: actor.tenantId, id: request.id,
    version: request.version, status: 'APPROVED'
  }, data: {
    status: 'APPLIED', appliedByMembershipId: actor.membershipId,
    appliedAt: now, resultDocumentType: resourceType,
    resultDocumentId: document.id, resultDocumentVersion: document.version + 1,
    version: { increment: 1 }
  } })
  if (updated.count !== 1) throw new RpcFault('CONFLICT')
  await appendPurchaseReturnLifecycleAudit(tx, actor, {
    legalEntityId: document.legalEntityId, branchId: document.branchId,
    resourceType: 'APPROVAL_REQUEST', resourceId: request.id,
    actionCode: 'PURCHASE_RETURN_APPROVAL_APPLIED',
    beforeStatus: 'APPROVED', afterStatus: 'APPLIED',
    beforeVersion: request.version, afterVersion: request.version + 1,
    sourceInvoiceId: document.originalPurchaseInvoiceId, fingerprint
  })
  return request.finalApprovalReference ?? request.requestKey
}
