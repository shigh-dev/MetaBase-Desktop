// src\main\modules\payments\payments.receipts.service.ts
import { authorizeSalesOperation, SALES_PERMISSIONS } from '../sales/sales.permission-definitions'
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { isPaymentReceiptListRequest, isPaymentReceiptIdRequest, isPaymentReceiptDraftRequest
} from '../../../shared/contracts/payments/payment-receipts'
import type { PaymentReceiptListRequest, PaymentReceiptIdRequest,
  PaymentReceiptDraftRequest, PaymentReceiptRecord, PaymentReceiptListResult
} from '../../../shared/contracts/payments/payment-receipts'
import { authorizeSensitivePayment, PAYMENTS_PERMISSIONS, requirePaymentsActiveDevice, samePaymentsActor } from './payments.access'
import { appendPaymentAudit } from './payments.audit'
import { receiptSelect, receiptRecord } from './payments.read-model'
import { requireReceiptSource } from './payments.source-eligibility'
import { paymentFailure } from './payments.methods.service'
const source = { direction: 'RECEIPT' as const, source: 'SALES_INVOICE' as const,
  sourceDocumentType: 'SALES_INVOICE' }
export const paymentReceiptsService = {
  async list(context: RpcContext, input: PaymentReceiptListRequest): Promise<PaymentReceiptListResult> {
    if (!isPaymentReceiptListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context, PAYMENTS_PERMISSIONS.RECEIPTS_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, ...source, ...(input.status ? { status: input.status } : {}) }
    return db.$transaction(async tx=>{
      await requirePaymentsActiveDevice(tx,actor,input.legalEntityId,input.branchId)
      const [total, rows] = await Promise.all([
      tx.payment.count({ where }), tx.payment.findMany({ where, select: receiptSelect,
        orderBy: [{ paymentDate: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return { items: rows.map(receiptRecord), total, page: input.page, pageSize: input.pageSize }
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
  },
  async get(context: RpcContext, input: PaymentReceiptIdRequest): Promise<PaymentReceiptRecord | null> {
    if (!isPaymentReceiptIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context, PAYMENTS_PERMISSIONS.RECEIPTS_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    return db.$transaction(async tx=>{
      await requirePaymentsActiveDevice(tx,actor,input.legalEntityId,input.branchId)
      const row = await tx.payment.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId, branchId: input.branchId,
      id: input.paymentId, ...source }, select: receiptSelect })
    return row ? receiptRecord(row) : null
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
  },
  async createDraft(context: RpcContext,
    input: PaymentReceiptDraftRequest): Promise<PaymentReceiptRecord> {
    if (!isPaymentReceiptDraftRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context, PAYMENTS_PERMISSIONS.RECEIPTS_MANAGE,
      input.legalEntityId, input.branchId)
    if(!samePaymentsActor(actor,await authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_VIEW,
      input.legalEntityId, input.branchId)))throw new RpcFault('ACCESS_DENIED')
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        await requirePaymentsActiveDevice(tx, actor, input.legalEntityId, input.branchId)
        const replay = await tx.payment.findFirst({ where: {
          tenantId: actor.tenantId, branchId: input.branchId,
          idempotencyKey: input.idempotencyKey
        }, select: { ...receiptSelect, createdById: true,
          originDeviceId: true, idempotencyKey: true } })
        if (replay) {
          if (replay.direction!=='RECEIPT'||replay.source!=='SALES_INVOICE'||replay.sourceDocumentType!=='SALES_INVOICE'||replay.legalEntityId !== input.legalEntityId ||
            replay.paymentMethodId !== input.paymentMethodId ||
            replay.partyAccountId !== input.partyAccountId ||
            replay.sourceDocumentId !== input.invoiceId ||
            replay.paymentCode !== input.paymentCode ||
            replay.amountMinor.toString() !== input.amountMinor ||
            replay.createdById !== actor.userId || replay.originDeviceId !== actor.deviceId ||
            replay.status !== 'DRAFT') throw new RpcFault('CONFLICT')
          return receiptRecord(replay)
        }
        const evidence = await requireReceiptSource(tx, actor, input)
        const amount = BigInt(input.amountMinor)
        const row = await tx.payment.create({ data: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, partyId: evidence.customerPartyId,
          partyAccountId: evidence.partyAccountId, paymentMethodId: input.paymentMethodId,
          currencyCode: evidence.currencyCode, paymentCode: input.paymentCode,
          direction: 'RECEIPT', status: 'DRAFT', source: 'SALES_INVOICE',
          settlementStatus: 'NOT_REQUIRED', amountMinor: amount,
          feeAmountMinor: 0n, allocatedAmountMinor: 0n, unallocatedAmountMinor: amount,
          isAdvancePayment: false, isOfflineCaptured: false,
          isSystemGenerated: false, requiresApproval: false, requiresClearance: false,
          partyCodeSnapshot: evidence.partyCode, partyNameSnapshot: evidence.partyName,
          partyAccountCodeSnapshot: evidence.partyAccountCode,
          paymentMethodCodeSnapshot: evidence.paymentMethodCode,
          paymentMethodNameSnapshot: evidence.paymentMethodName,
          sourceDocumentType: 'SALES_INVOICE', sourceDocumentId: input.invoiceId,
          idempotencyKey: input.idempotencyKey, createdById: actor.userId,
          updatedById: actor.userId, originDeviceId: actor.deviceId
        }, select: receiptSelect })
        await appendPaymentAudit(tx, actor, {
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          actionCode: 'PAYMENT_RECEIPT_DRAFT', resourceType: 'PAYMENT',
          resourceId: row.id, beforeVersion: null, beforeStatus: null,
          afterVersion: row.version, afterStatus: row.status,
          fields: ['amountMinor', 'direction', 'status', 'sourceDocumentId', 'idempotencyKey']
        })
        return receiptRecord(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return paymentFailure(error) }
  }
}
