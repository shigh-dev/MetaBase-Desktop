// src\main\modules\sales\sales.deliveries.posting.approval.ts
import { createHash } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { SalesActor } from './sales.permission-definitions'

type Tx = Prisma.TransactionClient
type Note = Prisma.DeliveryNoteGetPayload<{ include: { lines: true } }>

export function fingerprintSalesDeliveryApproval(note: Note): string {
  const payload = { id: note.id, orderId: note.salesOrderId,
    warehouseId: note.warehouseId, customerPartyId: note.customerPartyId,
    deliveryCode: note.deliveryCode, deliveryMethod: note.deliveryMethod,
    lines: [...note.lines].sort((a, b) => a.lineKey.localeCompare(b.lineKey)).map((line) => ({
      salesOrderLineId: line.salesOrderLineId, lineKey: line.lineKey,
      productId: line.productId, productVariantId: line.productVariantId,
      unitId: line.unitId, quantityScale: line.quantityScale,
      baseQuantityScale: line.baseQuantityScale,
      requestedQuantityScaled: line.requestedQuantityScaled.toString(),
      requestedBaseQuantityScaled: line.requestedBaseQuantityScaled.toString(),
      conversionNumerator: line.conversionNumerator.toString(),
      conversionDenominator: line.conversionDenominator.toString()
    })) }
  return createHash('sha256').update(JSON.stringify(payload), 'utf8').digest('hex')
}

export async function verifyAppliedSalesDeliveryApproval(
  tx: Tx, actor: SalesActor, note: Note
): Promise<void> {
  if (!note.requiresApproval || !note.createdById || !note.approvedById ||
    !note.approvedAt || !note.approvalReference ||
    note.createdById === note.approvedById ||
    note.approvedById === actor.userId) throw new RpcFault('ACCESS_DENIED')
  const matches = await tx.approvalRequest.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
    branchId: note.branchId, resourceLegalEntityId: note.legalEntityId,
    resourceBranchId: note.branchId, resourceType: 'DELIVERY_NOTE',
    resourceId: note.id, actionCode: 'sales.deliveries.approve',
    category: 'SALE', source: 'WORKFLOW', status: 'APPLIED',
    executionMode: 'ONLINE_REQUIRED', requiresOnlineVerification: true,
    requiresSeparationOfDuties: true, allowRequesterApproval: false,
    requiresFreshResourceVersion: true, requiresRevalidationBeforeApply: true,
    resultDocumentType: 'DELIVERY_NOTE', resultDocumentId: note.id
  }, take: 2 })
  if (matches.length !== 1) throw new RpcFault('ACCESS_DENIED')
  const request = matches[0]
  if (request.resourceFingerprint !== fingerprintSalesDeliveryApproval(note) ||
    request.resourceVersion === null || request.resourceVersion > note.version ||
    request.resultDocumentVersion !== note.version ||
    !request.approvedAt || !request.appliedAt ||
    request.approvedAt > request.appliedAt || request.appliedAt > note.approvedAt ||
    request.policyVersion < 1 || !request.policyKey ||
    request.minimumApproverCount < 1 || request.totalStepCount < 1 ||
    request.totalStepCount > 100 || request.verifiedApprovalCount > 100 ||
    request.verifiedApprovalCount < request.minimumApproverCount ||
    request.verifiedRejectionCount !== 0 ||
    request.expiresAt && request.expiresAt <= new Date() ||
    !request.appliedByMembershipId || !request.requestedByMembershipId ||
    note.approvalReference !== (request.finalApprovalReference ?? request.requestKey)) {
    throw new RpcFault('ACCESS_DENIED')
  }
  const [steps, decisions, requester, applier] = await Promise.all([
    tx.approvalStep.findMany({ where: {
      tenantId: actor.tenantId, approvalRequestId: request.id
    }, select: { status: true, requireDistinctApprovers: true,
      requireOnlineDecision: true, allowSelfApproval: true }, take: 101 }),
    tx.approvalDecision.findMany({ where: {
      tenantId: actor.tenantId, approvalRequestId: request.id
    }, select: { type: true, origin: true, verificationStatus: true,
      decidedByMembershipId: true, decidedByUserId: true, revokesDecisionId: true }, take: 101 }),
    tx.userMembership.findFirst({ where: { tenantId: actor.tenantId,
      id: request.requestedByMembershipId, userId: note.createdById,
      status: 'ACTIVE' }, select: { id: true } }),
    tx.userMembership.findFirst({ where: { tenantId: actor.tenantId,
      id: request.appliedByMembershipId, userId: note.approvedById,
      status: 'ACTIVE' }, select: { id: true } })
  ])
  if (!requester || !applier || steps.length !== request.totalStepCount ||
    steps.some((step) => step.status !== 'APPROVED' ||
      !step.requireDistinctApprovers || !step.requireOnlineDecision || step.allowSelfApproval) ||
    decisions.length !== request.verifiedApprovalCount || decisions.some((decision) =>
      decision.type !== 'APPROVE' || decision.origin !== 'INTERACTIVE' ||
      decision.verificationStatus !== 'VERIFIED' || decision.revokesDecisionId !== null ||
      !decision.decidedByMembershipId || !decision.decidedByUserId ||
      decision.decidedByMembershipId === request.requestedByMembershipId ||
      decision.decidedByUserId === note.createdById) ||
    new Set(decisions.map((decision) => decision.decidedByMembershipId)).size !==
      decisions.length) throw new RpcFault('ACCESS_DENIED')
  const ids = decisions.map((row) => row.decidedByMembershipId)
    .filter((id): id is string => id !== null)
  const membershipRows = await tx.userMembership.findMany({ where: {
    tenantId: actor.tenantId, id: { in: ids }, status: 'ACTIVE'
  }, select: { id: true, userId: true }, take: 101 })
  const verified = new Map(membershipRows.map((row) => [row.id, row.userId]))
  if (membershipRows.length !== decisions.length || decisions.some((row) =>
    !row.decidedByMembershipId ||
    verified.get(row.decidedByMembershipId) !== row.decidedByUserId)) {
    throw new RpcFault('ACCESS_DENIED')
  }
}
