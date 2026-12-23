// src\main\modules\payments\payments.disbursements.service.ts
import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { authorizePurchasingOperation, PURCHASING_PERMISSIONS } from
  '../purchasing/purchasing.permission-definitions'
import { invoiceCurrencyTotals } from '../purchasing/purchasing.invoices.data'
import { loadInvoice } from '../purchasing/purchasing.settlement.service'
import { readPartyFinancialAccounts } from '../parties/parties.financial-account.service'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { isPaymentDisbursementListRequest, isPaymentDisbursementIdRequest,
  isPaymentDisbursementDraftRequest } from
  '../../../shared/contracts/payments/payment-disbursements'
import type { PaymentDisbursementListRequest, PaymentDisbursementIdRequest,
  PaymentDisbursementDraftRequest, PaymentDisbursementRecord,
  PaymentDisbursementListResult } from
  '../../../shared/contracts/payments/payment-disbursements'
import { authorizeSensitivePayment, PAYMENTS_PERMISSIONS,
  requirePaymentsActiveDevice,samePaymentsActor } from './payments.access'
import { appendPaymentWorkflowAudit } from './payments.workflow.audit'
import { paymentFailure } from './payments.methods.service'
const selected = {
  id: true, legalEntityId: true, branchId: true, paymentCode: true,
  sourceDocumentId: true, partyId: true, partyAccountId: true,
  paymentMethodId: true, currencyCode: true, amountMinor: true,
  allocatedAmountMinor: true, unallocatedAmountMinor: true, status: true,
  version: true, paymentDate: true, createdAt: true, postedAt: true
} as const satisfies Prisma.PaymentSelect
type Row = Prisma.PaymentGetPayload<{ select: typeof selected }>
function view(row: Row): PaymentDisbursementRecord {
  if (!row.sourceDocumentId || !row.partyId || !row.partyAccountId) {
    throw new RpcFault('CONFLICT')
  }
  return { id: row.id, legalEntityId: row.legalEntityId, branchId: row.branchId,
    paymentCode: row.paymentCode, purchaseInvoiceId: row.sourceDocumentId,
    supplierPartyId: row.partyId, partyAccountId: row.partyAccountId,
    paymentMethodId: row.paymentMethodId, currencyCode: row.currencyCode,
    amountMinor: row.amountMinor.toString(),
    allocatedAmountMinor: row.allocatedAmountMinor.toString(),
    unallocatedAmountMinor: row.unallocatedAmountMinor.toString(),
    status: row.status, version: row.version,
    paymentDate: row.paymentDate.toISOString(), createdAt: row.createdAt.toISOString(),
    postedAt: row.postedAt?.toISOString() ?? null, paymentPosted: row.status === 'POSTED' }
}
const source = { direction: 'DISBURSEMENT' as const,
  source: 'PURCHASE_INVOICE' as const, sourceDocumentType: 'PURCHASE_INVOICE' }
async function requireSupplierInvoice(tx: Prisma.TransactionClient, actor: AuthorizedFeatureActor,
  input: PaymentDisbursementDraftRequest) {
  const tenantId=actor.tenantId
  const [invoice, account, method, currency] = await Promise.all([
    tx.purchaseInvoice.findFirst({ where: {
      tenantId, legalEntityId: input.legalEntityId, branchId: input.branchId,
      id: input.invoiceId, status: 'POSTED', postedAt: { not: null }
    }, select: { id: true, supplierPartyId: true, source: true,
      expectedLineCount: true, postedLineCount: true, currencyTotalsSnapshot: true } }),
    tx.partyAccount.findFirst({ where: { tenantId,
      legalEntityId: input.legalEntityId, id: input.partyAccountId,
      accountType: 'PAYABLE', status: 'ACTIVE' }, select: {
        id: true, partyId: true, currencyCode: true, accountCode: true,
        requireCreditApproval: true, allowPartialSettlement: true
      } }),
    tx.paymentMethod.findFirst({ where: { tenantId, id: input.paymentMethodId,
      status: 'ACTIVE', type: 'CASH', allowDisbursements: true,
      requiresBankAccount: false, requiresCashDrawer: false,
      requiresPosSession: false, requiresApproval: false,
      requiresClearance: false, requiresExternalConfirmation: false,
      allowOfflineCapture: false }, select: { code: true, name: true } }),
    tx.currency.findFirst({ where: { code: input.currencyCode, status: 'ACTIVE' },
      select: { code: true } })
  ])
  if (!invoice || !account || !method || !currency || invoice.source !== 'GOODS_RECEIPT' ||
    invoice.expectedLineCount < 1 || invoice.postedLineCount !== invoice.expectedLineCount ||
    account.partyId !== invoice.supplierPartyId ||
    account.currencyCode !== input.currencyCode || account.requireCreditApproval) {
    throw new RpcFault('CONFLICT')
  }
  const totals = invoiceCurrencyTotals(invoice.currencyTotalsSnapshot)
  const total = totals.find(r => r.currencyCode === input.currencyCode)
  if (!total || BigInt(total.totalMinor) <= 0n) throw new RpcFault('CONFLICT')
  const party = await tx.party.findFirst({ where: { tenantId,
    id: invoice.supplierPartyId, status: 'ACTIVE', mergedIntoPartyId: null },
    select: { id: true, code: true, displayName: true } })
  if (!party) throw new RpcFault('CONFLICT')
  // Draft and actual posting use the same verified purchase invoice and canonical party balance.
  const state=await loadInvoice(tx,actor,{legalEntityId:input.legalEntityId,branchId:input.branchId,invoiceId:input.invoiceId})
  const ledger=(await readPartyFinancialAccounts(tx,{tenantId,legalEntityId:input.legalEntityId,branchId:input.branchId},[party.id])).get(party.id)?.find(a=>a.id===account.id)
  if(state.account.id!==account.id||state.currencyCode!==input.currencyCode||!ledger||BigInt(ledger.balanceMinor)<BigInt(input.amountMinor))throw new RpcFault('CONFLICT')
  const outstanding=state.outstanding
  if (outstanding <= 0n || BigInt(input.amountMinor) > outstanding) {
    throw new RpcFault('CONFLICT')
  }
  if (!account.allowPartialSettlement && BigInt(input.amountMinor) !== outstanding) {
    throw new RpcFault('CONFLICT')
  }
  return { invoice, account, method, party }
}
export const paymentDisbursementsService = {
  async list(context: RpcContext, input: PaymentDisbursementListRequest):
    Promise<PaymentDisbursementListResult> {
    if (!isPaymentDisbursementListRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context,
      PAYMENTS_PERMISSIONS.DISBURSEMENTS_VIEW, input.legalEntityId, input.branchId)
    if(!samePaymentsActor(actor,await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_VIEW,
      input.legalEntityId, input.branchId)))throw new RpcFault('ACCESS_DENIED')
    const db = await connectDatabase()
    const where = { tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
      branchId: input.branchId, ...source, ...(input.status ? { status: input.status } : {}) }
    return db.$transaction(async tx=>{
      await requirePaymentsActiveDevice(tx,actor,input.legalEntityId,input.branchId)
      const [total, rows] = await Promise.all([
      tx.payment.count({ where }), tx.payment.findMany({ where, select: selected,
        orderBy: [{ paymentDate: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize })
    ])
    return { items: rows.map(view), total, page: input.page, pageSize: input.pageSize }
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
  },
  async get(context: RpcContext, input: PaymentDisbursementIdRequest):
    Promise<PaymentDisbursementRecord | null> {
    if (!isPaymentDisbursementIdRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context,
      PAYMENTS_PERMISSIONS.DISBURSEMENTS_VIEW, input.legalEntityId, input.branchId)
    if(!samePaymentsActor(actor,await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_VIEW,
      input.legalEntityId, input.branchId)))throw new RpcFault('ACCESS_DENIED')
    const db = await connectDatabase()
    return db.$transaction(async tx=>{
      await requirePaymentsActiveDevice(tx,actor,input.legalEntityId,input.branchId)
      const row = await tx.payment.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId, branchId: input.branchId,
      id: input.paymentId, ...source }, select: selected })
    return row ? view(row) : null
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})
  },
  async createDraft(context: RpcContext, input: PaymentDisbursementDraftRequest):
    Promise<PaymentDisbursementRecord> {
    if (!isPaymentDisbursementDraftRequest(input)) throw new RpcFault('INVALID_PAYLOAD')
    const actor = await authorizeSensitivePayment(context,
      PAYMENTS_PERMISSIONS.DISBURSEMENTS_MANAGE, input.legalEntityId, input.branchId)
    if(!samePaymentsActor(actor,await authorizePurchasingOperation(context, PURCHASING_PERMISSIONS.INVOICES_VIEW,
      input.legalEntityId, input.branchId)))throw new RpcFault('ACCESS_DENIED')
    const db = await connectDatabase()
    try {
      return await db.$transaction(async tx => {
        await requirePaymentsActiveDevice(tx, actor, input.legalEntityId, input.branchId)
        const replay = await tx.payment.findFirst({ where: { tenantId: actor.tenantId,
          branchId: input.branchId, idempotencyKey: input.idempotencyKey }, select: {
            ...selected, source: true, direction: true, sourceDocumentType: true,
            createdById: true, originDeviceId: true
          } })
        if (replay) {
          if (replay.legalEntityId !== input.legalEntityId ||
            replay.source !== 'PURCHASE_INVOICE' || replay.direction !== 'DISBURSEMENT' ||
            replay.sourceDocumentType !== 'PURCHASE_INVOICE' ||
            replay.sourceDocumentId !== input.invoiceId ||
            replay.partyAccountId !== input.partyAccountId ||
            replay.paymentMethodId !== input.paymentMethodId ||
            replay.paymentCode !== input.paymentCode ||
            replay.currencyCode !== input.currencyCode ||
            replay.amountMinor.toString() !== input.amountMinor ||
            replay.createdById !== actor.userId ||
            replay.originDeviceId !== actor.deviceId || replay.status !== 'DRAFT') {
            throw new RpcFault('CONFLICT')
          }
          return view(replay)
        }
        const { invoice, account, method, party } =
          await requireSupplierInvoice(tx, actor, input)
        const amount = BigInt(input.amountMinor)
        const row = await tx.payment.create({ data: {
          tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
          branchId: input.branchId, partyId: invoice.supplierPartyId,
          partyAccountId: account.id, paymentMethodId: input.paymentMethodId,
          currencyCode: input.currencyCode, paymentCode: input.paymentCode,
          direction: 'DISBURSEMENT', source: 'PURCHASE_INVOICE', status: 'DRAFT',
          settlementStatus: 'NOT_REQUIRED', amountMinor: amount, feeAmountMinor: 0n,
          allocatedAmountMinor: 0n, unallocatedAmountMinor: amount,
          isAdvancePayment: false, isOfflineCaptured: false, isSystemGenerated: false,
          requiresApproval: false, requiresClearance: false,
          partyCodeSnapshot: party.code, partyNameSnapshot: party.displayName,
          partyAccountCodeSnapshot: account.accountCode,
          paymentMethodCodeSnapshot: method.code,
          paymentMethodNameSnapshot: method.name,
          sourceDocumentType: 'PURCHASE_INVOICE', sourceDocumentId: input.invoiceId,
          idempotencyKey: input.idempotencyKey, createdById: actor.userId,
          updatedById: actor.userId, originDeviceId: actor.deviceId
        }, select: selected })
        await appendPaymentWorkflowAudit(tx, actor, {
          legalEntityId: input.legalEntityId, branchId: input.branchId,
          actionCode: 'PAYMENT_DISBURSEMENT_DRAFT', resourceType: 'PAYMENT',
          resourceId: row.id, beforeVersion: null, beforeStatus: null,
          afterVersion: row.version, afterStatus: row.status,
          fields: ['amountMinor', 'direction', 'status', 'sourceDocumentId', 'idempotencyKey']
        })
        return view(row)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    } catch (error: unknown) { return paymentFailure(error) }
  }
}
