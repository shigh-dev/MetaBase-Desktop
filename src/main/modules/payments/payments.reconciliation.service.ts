// src\main\modules\payments\payments.reconciliation.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isPaymentCurrencySummaryRequest,
  isPaymentReconciliationPaymentRequest } from
  '../../../shared/contracts/payments/payment-reconciliation'
import type { PaymentCurrencySummaryRequest, PaymentCurrencySummary,
  PaymentReconciliationPaymentRequest, PaymentIntegrityResult } from
  '../../../shared/contracts/payments/payment-reconciliation'
import { authorizeSensitivePayment, PAYMENTS_PERMISSIONS } from './payments.access'
import { paymentFailure } from './payments.methods.service'
import { inspectPaymentIntegrity } from './payments.integrity.service'
const MAX = 9223372036854775807n
export const paymentReconciliationService = {
  async summary(context: RpcContext, input: PaymentCurrencySummaryRequest):
    Promise<PaymentCurrencySummary> {
    if (!isPaymentCurrencySummaryRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context,
      PAYMENTS_PERMISSIONS.RECONCILIATION_VIEW, input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        const currency = await tx.currency.findFirst({ where: {
          code: input.currencyCode, status: 'ACTIVE' }, select: { code: true } })
        if (!currency) throw new RpcFault('INVALID_REQUEST')
        const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, currencyCode: input.currencyCode }
        const [payments, refunds] = await Promise.all([
          tx.payment.findMany({ where, select: { amountMinor: true, direction: true,
            status: true, postedAt: true, postedById: true }, take: 10001 }),
          tx.refund.findMany({ where: { ...where, status: 'POSTED' },
            select: { amountMinor: true, postedAt: true, postedById: true }, take: 10001 })
        ])
        if (payments.length > 10000 || refunds.length > 10000) throw new RpcFault('CONFLICT')
        let drafts = 0
        let posted = 0
        let other = 0
        let receipts = 0n
        let disbursements = 0n
        let refundTotal = 0n
        for (const p of payments) {
          if (p.amountMinor <= 0n || p.amountMinor > MAX ||
            (p.status === 'POSTED' ? !p.postedAt || !p.postedById :
              Boolean(p.postedAt || p.postedById))) {
            throw new RpcFault('CONFLICT')
          }
          if (p.status === 'DRAFT') drafts += 1
          else if (p.status === 'POSTED') {
            posted += 1
            if (p.direction === 'RECEIPT') receipts += p.amountMinor
            else disbursements += p.amountMinor
          } else other += 1
          if (receipts > MAX || disbursements > MAX) throw new RpcFault('CONFLICT')
        }
        for (const r of refunds) {
          if (!r.postedAt || !r.postedById || r.amountMinor <= 0n ||
            r.amountMinor > MAX) throw new RpcFault('CONFLICT')
          refundTotal += r.amountMinor
          if (refundTotal > MAX) throw new RpcFault('CONFLICT')
        }
        return { currencyCode: input.currencyCode, totalPaymentRecords: payments.length,
          draftRecords: drafts, postedRecords: posted, otherStatusRecords: other,
          postedReceiptsMinor: receipts.toString(),
          postedDisbursementsMinor: disbursements.toString(),
          postedRefundRecords: refunds.length, postedRefundsMinor: refundTotal.toString(),
          sumsAreLedgerBalances: false, settlementVerified: false,
          accountingVerified: false,
          blockers: ['CURRENCY_TOTALS_ARE_DOCUMENT_RECORDS_NOT_CASH_BALANCES',
            'BANK_STATEMENT_AND_CASH_ACCOUNT_RECONCILIATION_UNAVAILABLE',
            'ACCOUNTING_POSTING_NOT_VERIFIED'] }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return paymentFailure(error) }
  },
  async payment(context: RpcContext, input: PaymentReconciliationPaymentRequest):
    Promise<PaymentIntegrityResult> {
    if (!isPaymentReconciliationPaymentRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context,
      PAYMENTS_PERMISSIONS.RECONCILIATION_VIEW, input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(tx => inspectPaymentIntegrity(tx, actor.tenantId, input),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return paymentFailure(error) }
  }
}
