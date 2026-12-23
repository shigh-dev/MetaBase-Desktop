// src\main\modules\payments\payments.reversals.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isPaymentReversalReviewRequest } from
  '../../../shared/contracts/payments/payment-reversals'
import type { PaymentReversalReviewRequest, PaymentReversalReview } from
  '../../../shared/contracts/payments/payment-reversals'
import { authorizeSensitivePayment, PAYMENTS_PERMISSIONS } from './payments.access'
import { PARTY_SETTLEMENT_SOURCE } from '../../../shared/contracts/payments/party-settlements'
import { partyProofInclude,verifyPartySettlement } from './payments.party-settlements.integrity'
import { paymentFailure } from './payments.methods.service'
export const paymentReversalsService = {
  async review(context: RpcContext, input: PaymentReversalReviewRequest):
    Promise<PaymentReversalReview> {
    if (!isPaymentReversalReviewRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context, PAYMENTS_PERMISSIONS.REFUNDS_MANAGE,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        const scope = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId }
        const payment = await tx.payment.findFirst({ where: { ...scope,
          id: input.paymentId }, select: {
            id: true, version: true, status: true, currencyCode: true,
            amountMinor: true, postedAt: true, postedById: true,
            posSessionId: true, posTerminalId: true, reversesPaymentId: true,
            bankAccountId: true,sourceDocumentType:true
          } })
        if (!payment) throw new RpcFault('INVALID_REQUEST')
        const [existingReversalCount, refundCount, postedAllocationCount] = await Promise.all([
          tx.payment.count({ where: { ...scope, reversesPaymentId: payment.id,
            status: { notIn: ['CANCELLED', 'VOIDED', 'FAILED'] } } }),
          tx.refund.count({ where: { ...scope, originalPaymentId: payment.id,
            status: { notIn: ['CANCELLED', 'FAILED', 'REJECTED'] } } }),
          tx.paymentAllocation.count({ where: { ...scope, paymentId: payment.id,
            status: 'POSTED' } })
        ])
        if(payment.sourceDocumentType===PARTY_SETTLEMENT_SOURCE){
          const p=await tx.payment.findFirst({where:{...scope,id:payment.id},include:partyProofInclude})
          if(!p)throw new RpcFault('CONFLICT')
          const s=await verifyPartySettlement(tx,p)
          return {paymentId:p.id,paymentStatus:p.status,paymentVersion:p.version,currencyCode:p.currencyCode,amountMinor:p.amountMinor.toString(),existingReversalCount,refundCount,postedAllocationCount,posBound:false,canReverseNow:false,reversalPerformed:false,canRequestPartyCorrection:s.purpose!=='REVERSAL'&&existingReversalCount===0&&refundCount===0,blockers:['PARTY_SETTLEMENT_CORRECTION_REQUIRES_CONFIRMED_REQUEST']}
        }
        const posBound = Boolean(payment.posSessionId || payment.posTerminalId)
        const blockers = ['REVERSAL_POSTING_WORKFLOW_NOT_IMPLEMENTED',
          'ORIGINAL_JOURNAL_AND_CLEARANCE_NOT_VERIFIED']
        if (payment.status !== 'POSTED' || !payment.postedAt || !payment.postedById) {
          blockers.push('ORIGINAL_PAYMENT_NOT_VERIFIED_POSTED')
        }
        if (payment.reversesPaymentId || existingReversalCount > 0) {
          blockers.push('PAYMENT_REVERSAL_ALREADY_LINKED')
        }
        if (refundCount > 0) blockers.push('PAYMENT_HAS_REFUND_RESERVATION')
        if (postedAllocationCount > 0) blockers.push('POSTED_ALLOCATIONS_REQUIRE_REVERSAL')
        if (posBound || payment.bankAccountId) {
          blockers.push('POS_OR_BANK_SETTLEMENT_SOURCE_REQUIRED')
        }
        return { paymentId: payment.id, paymentStatus: payment.status,
          paymentVersion: payment.version, currencyCode: payment.currencyCode,
          amountMinor: payment.amountMinor.toString(), existingReversalCount,
          refundCount, postedAllocationCount, posBound,
          canReverseNow: false, reversalPerformed: false, blockers }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return paymentFailure(error) }
  }
}
