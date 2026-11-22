// src\main\modules\purchase-returns\purchase-returns.credit.accounts.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { PurchaseCurrency } from '../../../shared/contracts/purchasing-validation'

export interface VerifiedSupplierPayable {
  readonly currencyCode: PurchaseCurrency
  readonly ready: boolean
  readonly partyAccountId: string | null
}

export async function inspectSupplierPayableAccount(
  tx: Prisma.TransactionClient, scope: {
    readonly tenantId: string
    readonly legalEntityId: string
    readonly supplierPartyId: string
  }, currencyCode: PurchaseCurrency
): Promise<VerifiedSupplierPayable> {
  const accounts = await tx.partyAccount.findMany({ where: {
    tenantId: scope.tenantId, legalEntityId: scope.legalEntityId,
    partyId: scope.supplierPartyId, currencyCode,
    accountType: 'PAYABLE', status: 'ACTIVE', archivedAt: null,
    suspendedAt: null, closedAt: null
  }, select: { id: true, ledgerAccountId: true, requireCreditApproval: true }, take: 2 })
  if (accounts.length !== 1 || !accounts[0].ledgerAccountId ||
    accounts[0].requireCreditApproval) {
    return { currencyCode, ready: false, partyAccountId: null }
  }
  const ledger = await tx.ledgerAccount.findFirst({ where: {
    tenantId: scope.tenantId, legalEntityId: scope.legalEntityId,
    id: accounts[0].ledgerAccountId, status: 'ACTIVE', archivedAt: null,
    type: 'LIABILITY', normalBalance: 'CREDIT', isPostable: true,
    allowAutomaticPosting: true
  }, select: { id: true } })
  return { currencyCode, ready: ledger !== null,
    partyAccountId: ledger ? accounts[0].id : null }
}
