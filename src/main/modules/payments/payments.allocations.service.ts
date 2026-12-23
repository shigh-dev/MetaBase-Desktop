// src\main\modules\payments\payments.allocations.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizeSalesOperation, SALES_PERMISSIONS } from
  '../sales/sales.permission-definitions'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from
  '../purchasing/purchasing.permission-definitions'
import { isPaymentAllocationListRequest, isPaymentAllocationPreviewRequest,
  isPaymentAllocationDraftRequest } from
  '../../../shared/contracts/payments/payment-allocations'
import type { PaymentAllocationListRequest, PaymentAllocationPreviewRequest,
  PaymentAllocationDraftRequest, PaymentAllocationListResult,
  PaymentAllocationPreview, PaymentAllocationRecord } from
  '../../../shared/contracts/payments/payment-allocations'
import { authorizeSensitivePayment, PAYMENTS_PERMISSIONS,
  requirePaymentsActiveDevice } from './payments.access'
import { appendPaymentWorkflowAudit } from './payments.workflow.audit'
import { requireAllocationPreview } from './payments.allocations.integrity'
import { paymentFailure } from './payments.methods.service'
import { PARTY_SETTLEMENT_SOURCE } from '../../../shared/contracts/payments/party-settlements'
import { partyProofInclude,verifyPartySettlement } from './payments.party-settlements.integrity'
import { verifiedCorrection } from './payments.party-allocation.service'
const selected = { id: true, paymentId: true, targetType: true,
  salesInvoiceId: true, purchaseInvoiceId: true, partyOpeningId:true,partyPaymentId:true,currencyCode: true,
  allocationKey: true, allocationNumber: true, kind: true, status: true,
  amountMinor: true, version: true, allocatedAt: true, postedAt: true
} as const satisfies Prisma.PaymentAllocationSelect
type Row = Prisma.PaymentAllocationGetPayload<{ select: typeof selected }>
function view(row: Row): PaymentAllocationRecord {
  if (!['APPLY','REVERSE'].includes(row.kind) ||
    (row.targetType !== 'SALES_INVOICE' && row.targetType !== 'PURCHASE_INVOICE' && row.targetType!=='PARTY_OPENING' && row.targetType!=='PARTY_PAYMENT')) {
    throw new RpcFault('CONFLICT')
  }
  const targetId = row.targetType === 'SALES_INVOICE' ?
    row.salesInvoiceId : row.targetType==='PURCHASE_INVOICE'?row.purchaseInvoiceId:row.targetType==='PARTY_OPENING'?row.partyOpeningId:row.partyPaymentId
  if (!targetId) throw new RpcFault('CONFLICT')
  return { id: row.id, paymentId: row.paymentId, targetType: row.targetType,
    targetId, currencyCode: row.currencyCode, allocationKey: row.allocationKey,
    allocationNumber: row.allocationNumber, kind: row.kind, status: row.status,
    amountMinor: row.amountMinor.toString(), version: row.version,
    allocatedAt: row.allocatedAt.toISOString(),
    postedAt: row.postedAt?.toISOString() ?? null,
    postingPerformed: row.status === 'POSTED' && Boolean(row.postedAt) }
}
async function requireSourceAccess(context: RpcContext, targetType: string,
  legalEntityId: string, branchId: string): Promise<void> {
  if (targetType === 'SALES_INVOICE') {
    await authorizeSalesOperation(context, SALES_PERMISSIONS.INVOICES_VIEW,
      legalEntityId, branchId)
  } else if (targetType === 'PURCHASE_INVOICE') {
    await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_VIEW,
      legalEntityId, branchId)
  } else throw new RpcFault('CONFLICT')
}
export const paymentAllocationsService = {
  async list(context: RpcContext, input: PaymentAllocationListRequest):
    Promise<PaymentAllocationListResult> {
    if (!isPaymentAllocationListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context,
      PAYMENTS_PERMISSIONS.ALLOCATIONS_MANAGE, input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    const payment = await db.payment.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId, branchId: input.branchId,
      id: input.paymentId }, select: { source: true, sourceDocumentType: true } })
    if(payment?.sourceDocumentType===PARTY_SETTLEMENT_SOURCE){
      const {authorizePartySettlementRead}=await import('./payments.party-settlements.service')
      await authorizePartySettlementRead(context,input)
      return await db.$transaction(async tx=>{
        await requirePaymentsActiveDevice(tx,actor,input.legalEntityId,input.branchId)
        const scope={tenantId:actor.tenantId,legalEntityId:input.legalEntityId,branchId:input.branchId}
        const p=await tx.payment.findFirst({where:{...scope,id:input.paymentId},include:partyProofInclude})
        if(!p)throw new RpcFault('INVALID_REQUEST')
        await verifyPartySettlement(tx,p)
        if(p.reversesPaymentId){
          const account=await tx.partyAccount.findFirst({where:{tenantId:scope.tenantId,legalEntityId:scope.legalEntityId,id:p.partyAccountId??''}})
          if(!account)throw new RpcFault('CONFLICT')
          await verifiedCorrection(tx,scope,p,account)
        }
        const where={...scope,paymentId:p.id},total=await tx.paymentAllocation.count({where})
        const rows=await tx.paymentAllocation.findMany({where,select:selected,orderBy:{allocationNumber:'asc'},skip:(input.page-1)*input.pageSize,take:input.pageSize})
        return {items:rows.map(view),page:input.page,pageSize:input.pageSize,total}
      },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
    }
    if (!payment || payment.source !== payment.sourceDocumentType) {
      throw new RpcFault('INVALID_REQUEST')
    }
    await requireSourceAccess(context, payment.source,
      input.legalEntityId, input.branchId)
    const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, paymentId: input.paymentId,
      kind: 'APPLY' as const, targetType: payment.source as
        'SALES_INVOICE' | 'PURCHASE_INVOICE' }
    const [total, rows] = await Promise.all([
      db.paymentAllocation.count({ where }), db.paymentAllocation.findMany({ where,
        select: selected, orderBy: [{ allocationNumber: 'asc' }, { id: 'asc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return { items: rows.map(view), page: input.page, pageSize: input.pageSize, total }
  },
  async preview(context: RpcContext, input: PaymentAllocationPreviewRequest):
    Promise<PaymentAllocationPreview> {
    if (!isPaymentAllocationPreviewRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context,
      PAYMENTS_PERMISSIONS.ALLOCATIONS_MANAGE, input.legalEntityId, input.branchId)
    await requireSourceAccess(context, input.targetType, input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    return requireAllocationPreview(db, actor.tenantId, input)
  },
  async createDraft(context: RpcContext, input: PaymentAllocationDraftRequest):
    Promise<PaymentAllocationRecord> {
    if (!isPaymentAllocationDraftRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context,
      PAYMENTS_PERMISSIONS.ALLOCATIONS_MANAGE, input.legalEntityId, input.branchId)
    await requireSourceAccess(context, input.targetType, input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        await requirePaymentsActiveDevice(tx, actor, input.legalEntityId, input.branchId)
        const replay = await tx.paymentAllocation.findFirst({ where: {
          tenantId: actor.tenantId, branchId: input.branchId,
          idempotencyKey: input.idempotencyKey
        }, select: { ...selected, legalEntityId: true, partyAccountId: true,
          idempotencyKey: true, createdById: true, originDeviceId: true } })
        if (replay) {
          const target = input.targetType === 'SALES_INVOICE' ?
            replay.salesInvoiceId : replay.purchaseInvoiceId
          if (replay.legalEntityId !== input.legalEntityId ||
            replay.paymentId !== input.paymentId || target !== input.targetId ||
            replay.targetType !== input.targetType || replay.kind !== 'APPLY' ||
            replay.status !== 'DRAFT' || replay.allocationKey !== input.allocationKey ||
            replay.amountMinor.toString() !== input.amountMinor ||
            replay.createdById !== actor.userId || replay.originDeviceId !== actor.deviceId) {
            throw new RpcFault('CONFLICT')
          }
          return view(replay)
        }
        const preview = await requireAllocationPreview(tx, actor.tenantId, input)
        const payment = await tx.payment.findFirst({ where: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, id: input.paymentId, version: input.paymentVersion,
          status: 'POSTED'
        }, select: { amountMinor: true, partyAccountId: true } })
        if (!payment || !payment.partyAccountId) throw new RpcFault('CONFLICT')
        const last = await tx.paymentAllocation.aggregate({ where: {
          tenantId: actor.tenantId, paymentId: input.paymentId
        }, _max: { allocationNumber: true } })
        const next = (last._max.allocationNumber ?? 0) + 1
        if (!Number.isSafeInteger(next) || next > 2147483647) throw new RpcFault('CONFLICT')
        const requested = BigInt(input.amountMinor)
        const row = await tx.paymentAllocation.create({ data: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, paymentId: input.paymentId,
          partyAccountId: payment.partyAccountId,
          currencyCode: preview.currencyCode, allocationKey: input.allocationKey,
          allocationNumber: next, kind: 'APPLY', status: 'DRAFT',
          targetType: input.targetType,
          ...(input.targetType === 'SALES_INVOICE' ? { salesInvoiceId: input.targetId } :
            { purchaseInvoiceId: input.targetId }),
          amountMinor: requested,
          targetCurrencyCodeSnapshot: preview.currencyCode,
          targetOutstandingBeforeMinor: BigInt(preview.targetOutstandingMinor),
          targetOutstandingAfterMinor: BigInt(preview.targetOutstandingMinor) - requested,
          paymentAmountMinorSnapshot: payment.amountMinor,
          paymentUnallocatedBeforeMinor: BigInt(preview.paymentAvailableMinor),
          paymentUnallocatedAfterMinor: BigInt(preview.paymentAvailableMinor) - requested,
          sourceDocumentType: input.targetType, sourceDocumentId: input.targetId,
          idempotencyKey: input.idempotencyKey, createdById: actor.userId,
          updatedById: actor.userId, originDeviceId: actor.deviceId
        }, select: selected })
        await appendPaymentWorkflowAudit(tx, actor, {
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          actionCode: 'PAYMENT_ALLOCATION_DRAFT', resourceType: 'PAYMENT_ALLOCATION',
          resourceId: row.id, beforeVersion: null, beforeStatus: null,
          afterVersion: row.version, afterStatus: row.status,
          fields: ['paymentId', 'targetType', 'amountMinor', 'status', 'idempotencyKey']
        })
        return view(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return paymentFailure(error) }
  }
}
