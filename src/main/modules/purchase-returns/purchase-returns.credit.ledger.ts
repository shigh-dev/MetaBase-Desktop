// src\main\modules\purchase-returns\purchase-returns.credit.ledger.ts
import type { Prisma } from '../../../../generated/prisma/client'
import type { PurchaseCurrency } from '../../../shared/contracts/purchasing-validation'

export async function verifyOriginalInvoicePayableJournal(
  tx: Prisma.TransactionClient,
  scope: { readonly tenantId: string; readonly legalEntityId: string;
    readonly branchId: string; readonly originalPurchaseInvoiceId: string },
  currencyCode: PurchaseCurrency, payableAccountId: string | null,
  invoicedAmountMinor: bigint
): Promise<boolean> {
  if (!payableAccountId || invoicedAmountMinor < 0n) return false
  const entries = await tx.journalEntry.findMany({ where: {
    tenantId: scope.tenantId, legalEntityId: scope.legalEntityId,
    branchId: scope.branchId, purchaseInvoiceId: scope.originalPurchaseInvoiceId,
    sourceType: 'PURCHASE_INVOICE', status: 'POSTED', postingPurpose: 'PRIMARY',
    reversedAt: null
  }, select: { id: true, postedAt: true, sourceDocumentId: true,
    sourceType: true }, take: 2 })
  if (entries.length !== 1 || !entries[0].postedAt ||
    entries[0].sourceDocumentId !== scope.originalPurchaseInvoiceId) return false
  const rows = await tx.journalLine.findMany({ where: {
    tenantId: scope.tenantId, legalEntityId: scope.legalEntityId,
    journalEntryId: entries[0].id, partyAccountId: payableAccountId,
    currencyCode
  }, select: { debitMinor: true, creditMinor: true, sourceDocumentId: true }, take: 1001 })
  if (rows.length === 0 || rows.length > 1000 || rows.some((row) =>
    row.debitMinor !== 0n || row.creditMinor < 0n ||
    row.sourceDocumentId !== null &&
    row.sourceDocumentId !== scope.originalPurchaseInvoiceId)) return false
  return rows.reduce((sum, row) => sum + row.creditMinor, 0n) === invoicedAmountMinor
}
