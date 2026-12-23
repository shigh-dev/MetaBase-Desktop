// src/main/modules/purchase-returns/purchase-returns.lifecycle.workflow.ts
import type { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { PurchaseReturnLifecycleRequest } from
  '../../../shared/contracts/purchase-return-lifecycle-requests'
import type { PurchaseReturnActor } from './purchase-returns.permission-definitions'
import { verifyPurchaseOrderScope, verifyPurchaseSupplier } from
  '../purchasing/purchasing.orders.eligibility'
import { isPurchaseReturnStatusTransitionAllowed } from
  '../../../shared/contracts/purchase-return-lifecycle'
import { assertPurchaseReturnLinesMatchOriginalInvoice } from
  './purchase-returns.lines.revalidate'
import { fingerprintPurchaseReturnApproval,
  verifySubmittedPurchaseReturnApproval,
  applyVerifiedPurchaseReturnApproval } from './purchase-returns.lifecycle.approval'
import { appendPurchaseReturnLifecycleAudit } from './purchase-returns.lifecycle.audit'
import { completePurchaseReturnCredit } from './purchase-returns.credit.service'
import { purchaseReturnRecord } from './purchase-returns.data'
import { assertLocalReturnOwner, localReturnApprovalReference, postPurchaseReturnStock } from
  './purchase-returns.posting.workflow'

export async function transitionPurchaseReturn(
  tx: Prisma.TransactionClient, actor: PurchaseReturnActor,
  input: PurchaseReturnLifecycleRequest, sensitiveRead: boolean
) {
  await verifyPurchaseOrderScope(tx, actor, input.legalEntityId, input.branchId)
  const document = await tx.purchaseReturn.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: input.returnId
  }, include: { lines: { take: 101 } } })
  if (!document) throw new RpcFault('INVALID_REQUEST')
  await verifyPurchaseSupplier(tx, actor, document.supplierPartyId, sensitiveRead)
  const local = input.action === 'CONFIRM_LOCAL'
  if (local && input.confirmed !== true) throw new RpcFault('INVALID_PAYLOAD')
  if (local && document.status === 'POSTED' && document.version === input.version + 2) {
    await postPurchaseReturnStock(tx, actor, { legalEntityId: input.legalEntityId,
      branchId: input.branchId, returnId: document.id, version: input.version + 1 }, sensitiveRead, true)
    await completePurchaseReturnCredit(tx,actor,input,sensitiveRead)
    return purchaseReturnRecord(document)
  }
  if (document.version !== input.version) throw new RpcFault('CONFLICT')
  if (document.expectedLineCount < 1 || document.expectedLineCount > 100 ||
    document.lines.length !== document.expectedLineCount ||
    document.postedLineCount !== 0 || !document.requiresApproval ||
    !document.requiresStockIssue || document.voidedAt !== null ||
    document.postedAt !== null || document.cancelledAt !== null ||
    document.lines.some((line) => line.tenantId !== actor.tenantId || line.legalEntityId !== input.legalEntityId ||
      line.branchId !== input.branchId || line.purchaseReturnId !== document.id ||
      line.originalPurchaseInvoiceId !== document.originalPurchaseInvoiceId || line.status !== (document.status === 'APPROVED' ?
      'APPROVED' : 'DRAFT') || line.postedAt !== null || line.reversedAt !== null)) {
    throw new RpcFault('CONFLICT')
  }
  const nextStatus = input.action === 'SUBMIT' ? 'PENDING_APPROVAL' :
    input.action === 'APPLY_APPROVAL' || local ? 'APPROVED' : 'CANCELLED'
  if (local ? document.status !== 'DRAFT' : !isPurchaseReturnStatusTransitionAllowed(document.status, nextStatus)) {
    throw new RpcFault('CONFLICT')
  }
  const now = new Date()
  let approvalReference: string | null = null
  if (input.action === 'CANCEL_DRAFT') {
    if (document.status !== 'DRAFT' || document.submittedAt !== null ||
      document.approvedAt !== null || document.approvalReference !== null) {
      throw new RpcFault('CONFLICT')
    }
    const activeApprovals = await tx.approvalRequest.findFirst({ where: {
      tenantId: actor.tenantId, resourceType: 'PURCHASE_RETURN',
      resourceId: document.id,
      status: { in: ['DRAFT', 'SUBMITTED', 'IN_REVIEW', 'APPROVED', 'APPLIED'] }
    }, select: { id: true } })
    if (activeApprovals) throw new RpcFault('CONFLICT')
  } else {
    await assertPurchaseReturnLinesMatchOriginalInvoice(tx, actor, document, sensitiveRead)
    const fingerprint = fingerprintPurchaseReturnApproval(document)
    if (local) {
      if (document.submittedAt !== null || document.approvedAt !== null ||
        document.approvedById !== null || document.approvalReference !== null ||
        document.lines.some(line => line.approvedAt !== null)) throw new RpcFault('CONFLICT')
      await assertLocalReturnOwner(tx, actor, document)
      approvalReference = localReturnApprovalReference(document)
    } else if (input.action === 'SUBMIT') {
      if (document.status !== 'DRAFT' || document.submittedAt !== null ||
        document.lines.some((line) => line.approvedAt !== null)) throw new RpcFault('CONFLICT')
      await verifySubmittedPurchaseReturnApproval(tx, actor, document, fingerprint)
    } else if (input.action === 'APPLY_APPROVAL') {
      if (document.status !== 'PENDING_APPROVAL' || !document.submittedAt ||
        document.lines.some((line) => line.approvedAt !== null)) throw new RpcFault('CONFLICT')
      approvalReference = await applyVerifiedPurchaseReturnApproval(
        tx, actor, document, fingerprint
      )
    } else throw new RpcFault('INVALID_PAYLOAD')
  }
  const fingerprint = fingerprintPurchaseReturnApproval(document)
  const updated = await tx.purchaseReturn.updateMany({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: document.id, version: input.version,
    status: document.status, postedLineCount: 0
  }, data: {
    status: nextStatus, version: { increment: 1 }, updatedById: actor.userId,
    ...(nextStatus === 'PENDING_APPROVAL' || local ? {
      requestedById: actor.userId, submittedAt: now
    } : {}),
    ...(nextStatus === 'APPROVED' ? {
      approvedById: actor.userId, approvedAt: now, approvalReference
    } : {}),
    ...(nextStatus === 'CANCELLED' ? {
      cancellationReasonCode: input.reasonCode, cancelledAt: now
    } : {})
  } })
  if (updated.count !== 1) throw new RpcFault('CONFLICT')
  if (nextStatus === 'APPROVED') {
    const changed = await tx.purchaseReturnLine.updateMany({ where: {
        tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
        branchId: input.branchId, purchaseReturnId: document.id,
        OR: document.lines.map(line => ({ id: line.id, version: line.version })), status: 'DRAFT'
      }, data: { status: 'APPROVED', approvedAt: now,
        updatedById: actor.userId, version: { increment: 1 } } })
    if (changed.count !== document.lines.length) throw new RpcFault('CONFLICT')
  }
  const after = await tx.purchaseReturn.findFirst({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, id: document.id
  }, include: { lines: { take: 101 } } })
  if (!after || after.version !== document.version + 1 ||
    after.status !== nextStatus || after.lines.length !== document.lines.length ||
    (nextStatus === 'APPROVED' && after.lines.some((line) => line.status !== 'APPROVED'))) {
    throw new RpcFault('CONFLICT')
  }
  await appendPurchaseReturnLifecycleAudit(tx, actor, {
    legalEntityId: input.legalEntityId, branchId: input.branchId,
    resourceType: 'PURCHASE_RETURN', resourceId: document.id,
    actionCode: `PURCHASE_RETURN_${input.action}`,
    beforeStatus: document.status, afterStatus: nextStatus,
    beforeVersion: document.version, afterVersion: after.version,
    sourceInvoiceId: document.originalPurchaseInvoiceId, fingerprint
  })
  if (local) {
    const result = await postPurchaseReturnStock(tx, actor, { legalEntityId: input.legalEntityId,
      branchId: input.branchId, returnId: document.id, version: after.version }, sensitiveRead, true)
    await completePurchaseReturnCredit(tx,actor,input,sensitiveRead)
    const posted = await tx.purchaseReturn.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId, branchId: input.branchId, id: document.id }, include: { lines: { take: 101 } } })
    if (!posted || posted.status !== 'POSTED' || posted.version !== result.version ||
      posted.postedLineCount !== document.lines.length) throw new RpcFault('CONFLICT')
    return purchaseReturnRecord(posted)
  }
  return purchaseReturnRecord(after)
}
