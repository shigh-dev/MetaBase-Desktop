// src/main/modules/purchasing/purchasing.orders.approval.ts
import { createHash } from 'node:crypto'
import { fingerprintPurchaseOrderLines } from './purchasing.orders.audit'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { PurchasingActor } from './purchasing.permission-definitions'
import { appendPurchasingDocumentAudit } from './purchasing.documents.audit'

const actionCode = 'purchasing.purchase-order.approve'
const resourceType = 'PURCHASE_ORDER'

type LocalOrder = Prisma.PurchaseOrderGetPayload<{ include: { lines: true } }>

const localPrefix = 'LOCAL_OWNER_ORDER:'

export function localOrderFingerprint(order: LocalOrder): string {
  return createHash('sha256').update(JSON.stringify([
    'local-purchase-order-v1', order.tenantId, order.legalEntityId,
    order.branchId, order.id, order.orderCode, order.supplierPartyId,
    order.receivingWarehouseId, order.orderDate.toISOString(),
    order.expectedDeliveryAt?.toISOString() ?? null, order.description, order.allowPartialDelivery,
    order.requireApproval, order.allowOverReceiving, order.allowDirectInvoicing,
    fingerprintPurchaseOrderLines(order.lines),
    order.lines.slice().sort((a,b) => a.lineNumber-b.lineNumber).map(line => [
      line.requiresLotTracking, line.requiresSerialTracking, line.requiresExpiryDate,
      line.requiresQualityInspection, line.allowPartialReceipt, line.allowOverReceiving,
      line.discountMinor.toString(), line.taxMinor.toString(), line.taxIncluded
    ])
  ])).digest('hex')
}

export async function canConfirmLocalOrder(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  scope: { legalEntityId: string; branchId: string; id: string }
): Promise<boolean> {
  const now = new Date()
  const [members, role, tenantSettings, branchSettings, existing] = await Promise.all([
    tx.userMembership.findMany({ where: { tenantId: actor.tenantId,
      status: { notIn: ['REVOKED', 'LEFT'] } }, take: 2,
      select: { id: true, userId: true, status: true, archivedAt: true, expiresAt: true } }),
    tx.role.findFirst({ where: { tenantId: actor.tenantId, ownerKey: actor.tenantId,
      code: 'OWNER', kind: 'TENANT', status: 'ACTIVE', archivedAt: null,
      isSystemProtected: true, isAssignable: false }, select: { id: true } }),
    tx.tenantSettings.findFirst({ where: { tenantId: actor.tenantId },
      select: { allowOfflineOperation: true } }),
    tx.branchSettings.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: scope.legalEntityId, branchId: scope.branchId },
      select: { allowOfflinePurchases: true } }),
    tx.approvalRequest.findFirst({ where: { tenantId: actor.tenantId,
      resourceType, resourceId: scope.id }, select: { id: true } })
  ])
  const member = members[0]
  if (members.length !== 1 || !member || member.id !== actor.membershipId ||
    member.userId !== actor.userId || member.status !== 'ACTIVE' || member.archivedAt !== null ||
    (member.expiresAt !== null && member.expiresAt <= now) || !role ||
    !tenantSettings?.allowOfflineOperation || !branchSettings?.allowOfflinePurchases || existing) return false
  const assignment = await tx.roleAssignment.findFirst({ where: {
    tenantId: actor.tenantId, membershipId: actor.membershipId, roleId: role.id,
    scope: 'TENANT', targetKey: `TENANT:${actor.tenantId}`, status: 'ACTIVE', revokedAt: null,
    validFrom: { lte: now }, OR: [{ validUntil: null }, { validUntil: { gt: now } }]
  }, select: { id: true } })
  return assignment !== null
}

export async function localPurchaseApproval(
  tx: Prisma.TransactionClient, actor: PurchasingActor, order: LocalOrder
): Promise<string> {
  if (!await canConfirmLocalOrder(tx, actor, order)) throw new RpcFault('ACCESS_DENIED')
  return localPrefix + localOrderFingerprint(order)
}

async function verifyLocalPurchaseApproval(
  tx: Prisma.TransactionClient, actor: PurchasingActor,
  scope: { id: string; legalEntityId: string; branchId: string;
    approvalReference: string | null; approvedById: string | null; approvedAt: Date | null }
): Promise<void> {
  const order = await tx.purchaseOrder.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: scope.legalEntityId,
    branchId: scope.branchId, id: scope.id
  }, include: { lines: true } })
  if (!order || !order.approvedAt || !scope.approvedAt ||
    order.approvedAt.getTime() !== scope.approvedAt.getTime() ||
    order.approvedById !== scope.approvedById || !order.approvedById ||
    order.approvedAt > new Date() || order.requestedById !== order.approvedById ||
    order.approvalReference !== scope.approvalReference ||
    !['APPROVED','SENT','PARTIALLY_RECEIVED','RECEIVED','CLOSED'].includes(order.status) ||
    order.expectedLineCount < 1 || order.expectedLineCount > 100 ||
    order.lines.length !== order.expectedLineCount || order.approvedLineCount !== order.expectedLineCount ||
    order.lines.some(line => line.approvedQuantityScaled !== line.orderedQuantityScaled ||
      line.approvedBaseQuantityScaled !== line.orderedBaseQuantityScaled || !line.approvedAt ||
      line.approvedAt.getTime() !== order.approvedAt!.getTime())) throw new RpcFault('ACCESS_DENIED')
  const fingerprint = localOrderFingerprint(order)
  if (order.approvalReference !== localPrefix + fingerprint) throw new RpcFault('ACCESS_DENIED')
  const events = await tx.auditEvent.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: order.legalEntityId, branchId: order.branchId,
    resourceType, resourceId: order.id, resourceLegalEntityId: order.legalEntityId,
    resourceBranchId: order.branchId, actionCode: 'PURCHASE_ORDER_CONFIRM_LOCAL',
    actorUserId: order.approvedById, actorKind: 'USER', outcome: 'SUCCESS', origin: 'DESKTOP',
    category: 'BUSINESS_OPERATION', redactionPolicyKey: 'purchasing.documents.status-only.v1',
    occurredAt: { gte: order.approvedAt }
  }, select: { resourceVersionBefore: true, resourceVersionAfter: true,
    afterStateHash: true, actorMembershipId: true }, take: 2 })
  const event = events[0]
  const version = event?.resourceVersionAfter
  if (events.length !== 1 || !event?.actorMembershipId || version == null ||
    version < 2 || version > order.version || event.resourceVersionBefore !== version - 1 ||
    event.afterStateHash !== createHash('sha256').update(JSON.stringify({
      lineFingerprint: fingerprint, status: 'APPROVED', version
    })).digest('hex')) throw new RpcFault('ACCESS_DENIED')
}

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
  if (order.approvalReference.startsWith(localPrefix)) {
    await verifyLocalPurchaseApproval(tx, actor, order)
    return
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
