// src\main\modules\payments\payments.lifecycle.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { authorizeSalesOperation, SALES_PERMISSIONS } from
  '../sales/sales.permission-definitions'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from
  '../purchasing/purchasing.permission-definitions'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isPaymentLifecycleReadinessRequest, isPaymentCancelDraftRequest } from
  '../../../shared/contracts/payments/payment-lifecycle'
import type { PaymentLifecycleReadinessRequest, PaymentCancelDraftRequest,
  PaymentLifecycleReadiness, PaymentLifecycleCancelResult } from
  '../../../shared/contracts/payments/payment-lifecycle'
import { authorizeSensitivePayment, PAYMENTS_PERMISSIONS,
  requirePaymentsActiveDevice } from './payments.access'
import { appendPaymentWorkflowAudit } from './payments.workflow.audit'
import { paymentFailure } from './payments.methods.service'
const supportedSources = ['SALES_INVOICE', 'PURCHASE_INVOICE'] as const
async function requireLifecycleSourceAuthorization(context: RpcContext, source: string,
  legalEntityId: string, branchId: string): Promise<void> {
  if (source === 'SALES_INVOICE') {
    await authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_VIEW,
      legalEntityId, branchId)
  } else if (source === 'PURCHASE_INVOICE') {
    await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_VIEW,
      legalEntityId, branchId)
  } else throw new RpcFault('CONFLICT')
}
export const paymentLifecycleService = {
  async readiness(context: RpcContext, input: PaymentLifecycleReadinessRequest):
    Promise<PaymentLifecycleReadiness> {
    if (!isPaymentLifecycleReadinessRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context,
      PAYMENTS_PERMISSIONS.LIFECYCLE_MANAGE, input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const payment = await db.payment.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId, branchId: input.branchId,
      id: input.paymentId }, select: {
        id: true, status: true, direction: true, version: true, source: true,
        createdById: true, originDeviceId: true, clearedAt: true,
        posSessionId: true, bankAccountId: true, postedAt: true,
        allocations: { select: { id: true }, take: 1 },
        refundsAsOriginal: { select: { id: true }, take: 1 },
        refundsAsExecution: { select: { id: true }, take: 1 },
        journalEntries: { select: { id: true }, take: 1 }
      } })
    if (!payment) throw new RpcFault('INVALID_REQUEST')
    await requireLifecycleSourceAuthorization(context, payment.source,
      input.legalEntityId, input.branchId)
    const canCancelDraft = payment.status === 'DRAFT' &&
      supportedSources.some(s => s === payment.source) && !payment.posSessionId &&
      !payment.bankAccountId && !payment.postedAt && !payment.clearedAt &&
      payment.createdById === actor.userId && payment.originDeviceId === actor.deviceId &&
      payment.allocations.length === 0 && payment.refundsAsOriginal.length === 0 &&
      payment.refundsAsExecution.length === 0 && payment.journalEntries.length === 0
    return { paymentId: payment.id, status: payment.status,
      direction: payment.direction, version: payment.version, canCancelDraft,
      canPostNow: false, postingPerformed: false,
      blockers: ['SOURCE_OWNED_PAYMENT_POSTING_UNAVAILABLE',
        'ACCOUNTING_JOURNAL_POSTING_UNAVAILABLE',
        ...(canCancelDraft ? [] : ['DRAFT_CANCELLATION_NOT_ELIGIBLE'])] }
  },
  async cancelDraft(context: RpcContext, input: PaymentCancelDraftRequest):
    Promise<PaymentLifecycleCancelResult> {
    if (!isPaymentCancelDraftRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context,
      PAYMENTS_PERMISSIONS.LIFECYCLE_MANAGE, input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const scoped = await db.payment.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId, branchId: input.branchId,
      id: input.paymentId }, select: { source: true } })
    if (!scoped) throw new RpcFault('INVALID_REQUEST')
    await requireLifecycleSourceAuthorization(context, scoped.source,
      input.legalEntityId, input.branchId)
    try {
      return await db.$transaction(async tx => {
        await requirePaymentsActiveDevice(tx, actor, input.legalEntityId, input.branchId)
        const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, id: input.paymentId }
        const before = await tx.payment.findFirst({ where, select: {
          id: true, status: true, version: true, source: true,
          postedAt: true, clearedAt: true, posSessionId: true,
          bankAccountId: true, createdById: true, originDeviceId: true,
          cancelledAt: true, updatedById: true, cancellationReasonCode: true,
          allocatedAmountMinor: true, amountMinor: true, unallocatedAmountMinor: true
        } })
        if (before?.status === 'CANCELLED' && before.version === input.version + 1 &&
          before.updatedById === actor.userId &&
          before.originDeviceId === actor.deviceId &&
          before.cancellationReasonCode === input.reasonCode && before.cancelledAt) {
          return { paymentId: before.id, status: 'CANCELLED', version: before.version,
            cancelledAt: before.cancelledAt.toISOString(), postingPerformed: false }
        }
        if (!before || before.source !== scoped.source || before.status !== 'DRAFT' ||
          before.version !== input.version ||
          before.createdById !== actor.userId || before.originDeviceId !== actor.deviceId ||
          !supportedSources.some(s => s === before.source) || before.postedAt ||
          before.clearedAt || before.posSessionId || before.bankAccountId ||
          before.allocatedAmountMinor !== 0n ||
          before.unallocatedAmountMinor !== before.amountMinor) {
          throw new RpcFault('CONFLICT')
        }
        const [allocations, refundsOriginal, refundsExecution, journals] = await Promise.all([
          tx.paymentAllocation.count({ where: { tenantId: actor.tenantId,
            paymentId: before.id } }),
          tx.refund.count({ where: { tenantId: actor.tenantId,
            originalPaymentId: before.id } }),
          tx.refund.count({ where: { tenantId: actor.tenantId,
            executionPaymentId: before.id } }),
          tx.journalEntry.count({ where: { tenantId: actor.tenantId,
            paymentId: before.id } })
        ])
        if (allocations || refundsOriginal || refundsExecution || journals) {
          throw new RpcFault('CONFLICT')
        }
        const now = new Date()
        const changed = await tx.payment.updateMany({ where: {
          ...where, version: input.version, status: 'DRAFT',
          allocatedAmountMinor: 0n, unallocatedAmountMinor: before.amountMinor
        }, data: { status: 'CANCELLED', cancelledAt: now,
          cancellationReasonCode: input.reasonCode,
          updatedById: actor.userId, version: { increment: 1 } } })
        if (changed.count !== 1) throw new RpcFault('CONFLICT')
        await appendPaymentWorkflowAudit(tx, actor, {
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          actionCode: 'PAYMENT_DRAFT_CANCEL', resourceType: 'PAYMENT',
          resourceId: before.id, beforeVersion: before.version,
          afterVersion: before.version + 1, beforeStatus: before.status,
          afterStatus: 'CANCELLED', fields: ['status', 'cancelledAt',
            'cancellationReasonCode', 'updatedById', 'version']
        })
        return { paymentId: before.id, status: 'CANCELLED',
          version: before.version + 1, cancelledAt: now.toISOString(),
          postingPerformed: false }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return paymentFailure(error) }
  }
}
