// src\main\modules\payments\payments.integrity.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { PaymentReconciliationPaymentRequest, PaymentIntegrityResult } from
  '../../../shared/contracts/payments/payment-reconciliation'
import { isPaymentReconciliationPaymentRequest } from
  '../../../shared/contracts/payments/payment-reconciliation'
import { authorizeSensitivePayment, PAYMENTS_PERMISSIONS } from './payments.access'
import { paymentFailure } from './payments.methods.service'
import { PARTY_SETTLEMENT_SOURCE } from '../../../shared/contracts/payments/party-settlements'
import { partyProofInclude,verifyPartySettlement } from './payments.party-settlements.integrity'
import { verifiedCorrection } from './payments.party-allocation.service'
const MAX = 9223372036854775807n
type Tx = Prisma.TransactionClient
export async function inspectPaymentIntegrity(tx: Tx, tenantId: string,
  input: PaymentReconciliationPaymentRequest): Promise<PaymentIntegrityResult> {
  const scope = { tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId }
  const p = await tx.payment.findFirst({ where: { ...scope, id: input.paymentId },
    select: { id: true, status: true, direction: true, version: true,
      currencyCode: true, amountMinor: true, allocatedAmountMinor: true,
      unallocatedAmountMinor: true, postedAt: true, postedById: true,
      reversesPaymentId: true, posSessionId: true, bankAccountId: true, sourceDocumentType:true } })
  if (!p) throw new RpcFault('INVALID_REQUEST')
  if(p.sourceDocumentType===PARTY_SETTLEMENT_SOURCE){
    const row=await tx.payment.findFirst({where:{...scope,id:p.id},include:partyProofInclude})
    if(!row||!row.partyAccountId)throw new RpcFault('CONFLICT')
    const account=await tx.partyAccount.findFirst({where:{tenantId,legalEntityId:scope.legalEntityId,id:row.partyAccountId}})
    if(!account)throw new RpcFault('CONFLICT')
    const s=await verifyPartySettlement(tx,row,account)
    if(row.reversesPaymentId)await verifiedCorrection(tx,scope,row,account)
    if(await tx.refund.count({where:{...scope,originalPaymentId:p.id,status:{notIn:['CANCELLED','FAILED','REJECTED']}}}))throw new RpcFault('CONFLICT')
    return {paymentId:row.id,status:row.status,version:row.version,currencyCode:row.currencyCode,direction:row.direction,amountMinor:row.amountMinor.toString(),allocatedAmountMinor:row.allocatedAmountMinor.toString(),unallocatedAmountMinor:row.unallocatedAmountMinor.toString(),postedAllocationNetMinor:((s.purpose==='REVERSAL'?-1n:1n)*row.allocatedAmountMinor).toString(),postedRefundMinor:'0',pendingRefundMinor:'0',auditEvidencePresent:true,journalEntryCount:1,postedAt:row.postedAt?.toISOString()??null,integrityVerified:true,accountingPostingVerified:true,settlementVerified:true,financialPostingPerformed:false,blockers:[]}
  }
  const [allocations, refunds, journalEntryCount, event] = await Promise.all([
    tx.paymentAllocation.findMany({ where: { ...scope, paymentId: p.id,
      status: 'POSTED' }, select: { amountMinor: true, kind: true,
      currencyCode: true, postedAt: true }, take: 10001 }),
    tx.refund.findMany({ where: { ...scope, originalPaymentId: p.id },
      select: { amountMinor: true, status: true, postedAt: true,
        postedById: true, currencyCode: true }, take: 10001 }),
    tx.journalEntry.count({ where: { tenantId, paymentId: p.id } }),
    tx.auditEvent.findFirst({ where: { ...scope, resourceType: 'PAYMENT',
      resourceId: p.id, actionCode: { in: [
        'PAYMENT_RECEIPT_DRAFT', 'PAYMENT_DISBURSEMENT_DRAFT', 'SALES_RECEIPT_POST', 'PURCHASE_PAYMENT_POST'
      ] }, outcome: 'SUCCESS' }, select: { id: true, eventHash: true } })
  ])
  if (allocations.length > 10000 || refunds.length > 10000) throw new RpcFault('CONFLICT')
  const blockers: string[] = []
  if (p.amountMinor <= 0n || p.amountMinor > MAX) blockers.push('INVALID_PAYMENT_AMOUNT')
  if (p.allocatedAmountMinor < 0n || p.unallocatedAmountMinor < 0n ||
    p.allocatedAmountMinor > p.amountMinor ||
    p.unallocatedAmountMinor !== p.amountMinor - p.allocatedAmountMinor) {
    blockers.push('PAYMENT_BALANCE_FIELDS_INCONSISTENT')
  }
  let allocated = 0n
  for (const item of allocations) {
    if (item.amountMinor <= 0n || item.amountMinor > MAX ||
      item.currencyCode !== p.currencyCode || !item.postedAt) {
      blockers.push('POSTED_ALLOCATION_EVIDENCE_INVALID')
      continue
    }
    allocated += item.kind === 'REVERSE' ? -item.amountMinor : item.amountMinor
    if (allocated < -MAX || allocated > MAX) blockers.push('POSTED_ALLOCATION_OVERFLOW')
  }
  if (allocated !== p.allocatedAmountMinor) blockers.push('ALLOCATION_LEDGER_MISMATCH')
  let posted = 0n
  let pending = 0n
  for (const item of refunds) {
    if (item.amountMinor <= 0n || item.amountMinor > MAX ||
      item.currencyCode !== p.currencyCode ||
      (item.status === 'POSTED' ? !item.postedAt || !item.postedById :
        Boolean(item.postedAt || item.postedById))) {
      blockers.push('REFUND_EVIDENCE_INVALID')
      continue
    }
    if (item.status === 'CANCELLED' || item.status === 'FAILED' ||
      item.status === 'REJECTED') continue
    if (item.status === 'POSTED') posted += item.amountMinor
    else pending += item.amountMinor
    if (posted + pending > MAX) blockers.push('REFUND_TOTAL_OVERFLOW')
  }
  if (posted + pending > p.amountMinor) blockers.push('REFUND_OVERPAYMENT_RISK')
  if (p.status === 'POSTED' ? !p.postedAt || !p.postedById :
    Boolean(p.postedAt || p.postedById)) {
    blockers.push('PAYMENT_POSTED_MARKERS_MISMATCH')
  }
  const auditEvidencePresent = Boolean(event?.eventHash)
  if (!auditEvidencePresent) blockers.push('PAYMENT_ORIGIN_AUDIT_MISSING')
  if (p.reversesPaymentId || p.posSessionId || p.bankAccountId) {
    blockers.push('SPECIAL_SETTLEMENT_PATH_REQUIRES_VERIFICATION')
  }
  return { paymentId: p.id, status: p.status, version: p.version,
    currencyCode: p.currencyCode, direction: p.direction,
    amountMinor: p.amountMinor.toString(),
    allocatedAmountMinor: p.allocatedAmountMinor.toString(),
    unallocatedAmountMinor: p.unallocatedAmountMinor.toString(),
    postedAllocationNetMinor: allocated.toString(),
    postedRefundMinor: posted.toString(), pendingRefundMinor: pending.toString(),
    auditEvidencePresent, journalEntryCount, postedAt: p.postedAt?.toISOString() ?? null,
    integrityVerified: blockers.length === 0,
    accountingPostingVerified: false, settlementVerified: false,
    financialPostingPerformed: false,
    blockers: [...new Set([...blockers, 'ACCOUNTING_AND_CLEARANCE_NOT_FULLY_VERIFIED'])] }
}
export const paymentIntegrityService = {
  async inspect(context: RpcContext, input: PaymentReconciliationPaymentRequest):
    Promise<PaymentIntegrityResult> {
    if (!isPaymentReconciliationPaymentRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context, PAYMENTS_PERMISSIONS.INTEGRITY_VIEW,
      input.legalEntityId, input.branchId)
    const db = await connectDatabase()
    try {
      return await db.$transaction(tx => inspectPaymentIntegrity(tx, actor.tenantId, input),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return paymentFailure(error) }
  }
}
