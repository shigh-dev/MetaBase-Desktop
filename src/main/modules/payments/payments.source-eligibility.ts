// src\main\modules\payments\payments.source-eligibility.ts
import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import type { PaymentReceiptDraftRequest } from '../../../shared/contracts/payments/payment-receipts'
const MAX = 9223372036854775807n
export interface ReceiptSourceEvidence {
  readonly invoiceId: string
  readonly customerPartyId: string
  readonly partyAccountId: string
  readonly currencyCode: string
  readonly invoiceTotalMinor: bigint
  readonly outstandingMinor: bigint
  readonly paymentMethodCode: string
  readonly paymentMethodName: string
  readonly partyCode: string
  readonly partyName: string
  readonly partyAccountCode: string
}
export async function requireReceiptSource(tx: Prisma.TransactionClient,
  actor: AuthorizedFeatureActor, input: PaymentReceiptDraftRequest): Promise<ReceiptSourceEvidence> {
  const [branch, invoice, account, method] = await Promise.all([
    tx.branch.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId, id: input.branchId,
      status: 'ACTIVE', archivedAt: null }, select: { id: true } }),
    tx.salesInvoice.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId, branchId: input.branchId,
      id: input.invoiceId, status: 'POSTED', postedAt: { not: null } },
      select: { id: true, customerPartyId: true, source: true,
        currencyTotals: { select: { currencyCode: true, totalAmountMinor: true,
          isFinalized: true, finalizedAt: true } } } }),
    tx.partyAccount.findFirst({ where: { tenantId: actor.tenantId,
      legalEntityId: input.legalEntityId, id: input.partyAccountId,
      status: 'ACTIVE', accountType: 'RECEIVABLE' },
      select: { id: true, partyId: true, currencyCode: true, accountCode: true,
        requireCreditApproval: true } }),
    tx.paymentMethod.findFirst({ where: { tenantId: actor.tenantId,
      id: input.paymentMethodId, status: 'ACTIVE', type: 'CASH', allowReceipts: true,
      requiresBankAccount: false, requiresPosSession: false, requiresCashDrawer: false,
      requiresApproval: false, requiresClearance: false,
      requiresExternalConfirmation: false, allowOfflineCapture: false },
      select: { id: true, code: true, name: true } })
  ])
  if (!branch || !invoice || !account || !method || !invoice.customerPartyId ||
    account.requireCreditApproval || invoice.source === 'POS' ||
    invoice.currencyTotals.length !== 1) throw new RpcFault('CONFLICT')
  const total = invoice.currencyTotals[0]
  if (!total || !total.isFinalized || !total.finalizedAt || total.totalAmountMinor <= 0n ||
    total.totalAmountMinor > MAX || account.currencyCode !== total.currencyCode) {
    throw new RpcFault('CONFLICT')
  }
  if (account.partyId !== invoice.customerPartyId) throw new RpcFault('CONFLICT')
  const party = await tx.party.findFirst({ where: { tenantId: actor.tenantId,
    id: invoice.customerPartyId, status: 'ACTIVE', mergedIntoPartyId: null },
    select: { id: true, code: true, displayName: true } })
  if (!party) throw new RpcFault('CONFLICT')
  const allocations = await tx.paymentAllocation.findMany({ where: {
    tenantId: actor.tenantId, legalEntityId: input.legalEntityId,
    branchId: input.branchId, salesInvoiceId: input.invoiceId,
    targetType: 'SALES_INVOICE', currencyCode: account.currencyCode, status: 'POSTED'
  }, select: { kind: true, amountMinor: true } })
  let applied = 0n
  for (const allocation of allocations) {
    if (allocation.amountMinor <= 0n) throw new RpcFault('CONFLICT')
    applied += allocation.kind === 'APPLY' ? allocation.amountMinor : -allocation.amountMinor
    if (applied < -MAX || applied > MAX) throw new RpcFault('CONFLICT')
  }
  const {readVerifiedSalesReturnCredits}=await import('../sales-returns/sales-returns.posting')
  const {readPartyFinancialAccounts}=await import('../parties/parties.financial-account.service')
  const scope={tenantId:actor.tenantId,legalEntityId:input.legalEntityId,branchId:input.branchId}
  const credited=await readVerifiedSalesReturnCredits(tx,actor,{legalEntityId:input.legalEntityId,branchId:input.branchId,invoiceId:input.invoiceId})
  const ledger=(await readPartyFinancialAccounts(tx,scope,[party.id])).get(party.id)?.find(a=>a.id===account.id)
  if(!ledger||BigInt(ledger.balanceMinor)<BigInt(input.amountMinor))throw new RpcFault('CONFLICT')
  const outstanding = total.totalAmountMinor - applied-credited
  if (applied < 0n || outstanding <= 0n || outstanding > MAX ||
    BigInt(input.amountMinor) > outstanding) throw new RpcFault('CONFLICT')
  return { invoiceId: invoice.id, customerPartyId: party.id,
    partyAccountId: account.id, currencyCode: account.currencyCode,
    invoiceTotalMinor: total.totalAmountMinor, outstandingMinor: outstanding,
    paymentMethodCode: method.code, paymentMethodName: method.name,
    partyCode: party.code, partyName: party.displayName,
    partyAccountCode: account.accountCode }
}
