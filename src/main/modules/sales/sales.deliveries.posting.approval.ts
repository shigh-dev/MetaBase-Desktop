// src/main/modules/sales/sales.deliveries.posting.approval.ts
import { createHash, randomUUID } from 'node:crypto'
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { SalesActor } from './sales.permission-definitions'

import { isInventoryRecord } from '../../../shared/contracts/inventory-validation'
import { localSalesOwnerBlocker } from './sales.orders.lifecycle.approval'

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
  if (note.approvalReference?.startsWith('LOCAL-DN:')) {
    const event = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
      branchId: note.branchId, resourceType: 'DELIVERY_NOTE', resourceId: note.id,
      eventId: note.approvalReference.slice(9), actionCode: 'SALES_DELIVERY_CONFIRM_LOCAL', outcome: 'SUCCESS' },
      select: { afterSnapshot: true, afterStateHash: true, resourceVersionAfter: true, actorUserId: true } })
    const version = note.status === 'POSTED' ? note.version - 1 : note.version
    if (!event || !note.requiresApproval || !note.approvedAt || !note.approvedById ||
      !['APPROVED', 'POSTED'].includes(note.status) || event.actorUserId !== note.approvedById ||
      event.resourceVersionAfter !== version || !isInventoryRecord(event.afterSnapshot) ||
      event.afterSnapshot.version !== version || event.afterSnapshot.status !== 'APPROVED' ||
      event.afterSnapshot.digest !== localDeliveryDigest(note) || event.afterSnapshot.physicalConfirmed !== true ||
      event.afterStateHash !== hash(event.afterSnapshot)) throw new RpcFault('ACCESS_DENIED')
    return
  }
  if (!note.requiresApproval || !note.createdById || !note.approvedById ||
    !note.approvedAt || !note.approvalReference ||
    note.createdById === note.approvedById ||
    (note.status === 'APPROVED' && note.approvedById === actor.userId)) throw new RpcFault('ACCESS_DENIED')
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
    request.resultDocumentVersion !== (note.status === 'POSTED' ? note.version - 1 : note.version) ||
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

function hash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex')
}

function localDeliveryDigest(note: Note): string {
  return hash({ tenantId: note.tenantId, legalEntityId: note.legalEntityId, branchId: note.branchId,
    fingerprint: fingerprintSalesDeliveryApproval(note), lines: [...note.lines].sort((a,b) => a.id.localeCompare(b.id)).map(line =>
      [line.id, line.lineKey, line.unitOwnerKey, line.warehouseId, line.condition, line.requiresLotTracking,
        line.requiresSerialTracking, line.requiresExpiryCheck, line.requiresQualityInspection]) })
}

export async function approveLocalSalesDelivery(tx: Tx, actor: SalesActor, note: Note): Promise<Note> {
  if (await localSalesOwnerBlocker(tx, actor, note.legalEntityId, note.branchId)) throw new RpcFault('ACCESS_DENIED')
  const branch = await tx.branchSettings.findFirst({ where: { tenantId: actor.tenantId,
    legalEntityId: note.legalEntityId, branchId: note.branchId }, select: { allowOfflineStockMovements: true } })
  if (!branch?.allowOfflineStockMovements || note.status !== 'DRAFT' || note.createdById !== actor.userId ||
    note.deliveryMethod !== 'CUSTOMER_PICKUP' || note.requiresProofOfDelivery || note.allowSubstitution ||
    note.approvedAt || note.approvalReference || note.postedAt || note.firstPostedAt || note.pickedAt || note.packedAt ||
    note.pickedLineCount !== 0 || note.packedLineCount !== 0 || note.postedLineCount !== 0 ||
    note.lines.some(line => line.status !== 'DRAFT' || line.condition !== 'GOOD' || line.requiresLotTracking ||
      line.requiresSerialTracking || line.requiresExpiryCheck || line.requiresQualityInspection || line.lotId || line.serialNumberId ||
      line.storageLocationId || line.storageBinId || line.pickedQuantityScaled !== 0n || line.packedQuantityScaled !== 0n ||
      line.pickedBaseQuantityScaled !== 0n || line.postedQuantityScaled !== 0n || line.postedBaseQuantityScaled !== 0n ||
      line.sourceStockMovementId || line.sourceStockMovementEventId || line.approvedAt || line.postedAt)) throw new RpcFault('CONFLICT')
  const requests = await tx.approvalRequest.count({ where: { tenantId: actor.tenantId, legalEntityId: note.legalEntityId,
    branchId: note.branchId, resourceType: 'DELIVERY_NOTE', resourceId: note.id,
    status: { in: ['DRAFT','SUBMITTED','IN_REVIEW','APPROVED','APPLIED'] } } })
  if (requests) throw new RpcFault('CONFLICT')
  const occurredAt = new Date(), eventId = randomUUID()
  const originNodeKey = `desktop:${actor.deviceId}`, chainKey = `sales.deliveries.local.v1:${originNodeKey}`
  const previous = await tx.auditEvent.findFirst({ where: { tenantId: actor.tenantId, chainKey },
    select: { chainSequence: true, eventHash: true }, orderBy: { chainSequence: 'desc' } })
  const chainSequence = (previous?.chainSequence ?? 0n) + 1n
  if (chainSequence > 9223372036854775807n) throw new RpcFault('CONFLICT')
  const digest = localDeliveryDigest(note)
  const beforeSnapshot = { status: 'DRAFT', version: note.version, digest }
  const afterSnapshot = { status: 'APPROVED', version: note.version + 1, digest, physicalConfirmed: true }
  const changedFieldsSnapshot = { names: ['status','version','approvalReference','pickedAt','packedAt','approvedAt','lines'] }
  const previousEventHash = previous?.eventHash ?? null
  const eventHash = hash({ eventId, tenantId: actor.tenantId, chainKey, originNodeKey, chainSequence: chainSequence.toString(),
    previousEventHash, actorUserId: actor.userId, actorMembershipId: actor.membershipId, resourceId: note.id,
    actionCode: 'SALES_DELIVERY_CONFIRM_LOCAL', occurredAt: occurredAt.toISOString(), beforeSnapshot, afterSnapshot, changedFieldsSnapshot })
  await tx.auditEvent.create({ data: { eventId, tenantId: actor.tenantId, legalEntityId: note.legalEntityId, branchId: note.branchId,
    actorUserId: actor.userId, actorMembershipId: actor.membershipId, actorDeviceId: actor.deviceId, actorKind: 'USER',
    category: 'BUSINESS_OPERATION', outcome: 'SUCCESS', origin: 'DESKTOP', actionCode: 'SALES_DELIVERY_CONFIRM_LOCAL',
    resourceType: 'DELIVERY_NOTE', resourceId: note.id, resourceLegalEntityId: note.legalEntityId, resourceBranchId: note.branchId,
    resourceVersionBefore: note.version, resourceVersionAfter: note.version + 1, beforeSnapshot, afterSnapshot, changedFieldsSnapshot,
    hasFieldChanges: true, beforeStateHash: hash(beforeSnapshot), afterStateHash: hash(afterSnapshot), changeSetHash: hash(changedFieldsSnapshot),
    containsPersonalData: false, containsSensitiveData: false, sensitivity: 'INTERNAL', retentionClass: 'BUSINESS',
    redactionPolicyKey: 'sales.deliveries.local.v1', payloadRedacted: true, payloadOmitted: false,
    originNodeKey, originDeviceId: actor.deviceId, chainKey, chainSequence, previousEventHash, eventHash, hashAlgorithm: 'SHA-256',
    canonicalizationVersion: 1, metadata: { version: 1, financialPosting: false, localConfirmation: true }, occurredAt }, select: { id: true } })
  const scope = { tenantId: actor.tenantId, legalEntityId: note.legalEntityId, branchId: note.branchId }
  for (const line of note.lines) {
    const changed = await tx.deliveryNoteLine.updateMany({ where: { ...scope, deliveryNoteId: note.id, id: line.id, status: 'DRAFT', version: line.version },
      data: { status: 'APPROVED', pickedQuantityScaled: line.requestedQuantityScaled, packedQuantityScaled: line.requestedQuantityScaled,
        pickedBaseQuantityScaled: line.requestedBaseQuantityScaled, pickedById: actor.userId, packedById: actor.userId,
        approvedById: actor.userId, firstPickedAt: occurredAt, lastPickedAt: occurredAt, packedAt: occurredAt,
        approvedAt: occurredAt, updatedById: actor.userId, version: { increment: 1 } } })
    if (changed.count !== 1) throw new RpcFault('CONFLICT')
  }
  const changed = await tx.deliveryNote.updateMany({ where: { ...scope, id: note.id, version: note.version, status: 'DRAFT' },
    data: { status: 'APPROVED', pickedLineCount: note.lines.length, packedLineCount: note.lines.length,
      pickedAt: occurredAt, packedAt: occurredAt, approvedAt: occurredAt, pickedById: actor.userId,
      packedById: actor.userId, approvedById: actor.userId, approvalReference: `LOCAL-DN:${eventId}`,
      updatedById: actor.userId, version: { increment: 1 } } })
  if (changed.count !== 1) throw new RpcFault('CONFLICT')
  const approved = await tx.deliveryNote.findFirst({ where: { ...scope, id: note.id }, include: { lines: true } })
  if (!approved) throw new RpcFault('CONFLICT')
  return approved
}
