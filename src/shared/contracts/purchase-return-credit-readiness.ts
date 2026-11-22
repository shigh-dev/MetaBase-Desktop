// src\shared\contracts\purchase-return-credit-readiness.ts
import { hasOnlyInventoryKeys, isInventoryRecord, isInventoryUuid } from
  './purchasing-validation'
import type { PurchaseCurrency } from './purchasing-validation'

export const PURCHASE_RETURN_CREDIT_METHODS = {
  CHECK: 'purchase-returns.credit.check-readiness'
} as const

export interface PurchaseReturnCreditReadinessRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly returnId: string
}

export type PurchaseReturnCreditBlocker =
  | 'RETURN_NOT_POSTED'
  | 'SOURCE_INVOICE_NOT_POSTED'
  | 'RETURN_STOCK_LEDGER_MISMATCH'
  | 'PAYABLE_ACCOUNT_UNAVAILABLE'
  | 'SOURCE_INVOICE_JOURNAL_UNVERIFIED'
  | 'ACCOUNTING_MODULE_PENDING'

export interface PurchaseReturnCreditCurrencyReadiness {
  readonly currencyCode: PurchaseCurrency
  readonly returnTotalMinor: string
  readonly supplierPayableAccountReady: boolean
  readonly sourceInvoiceJournalVerified: boolean
}

export interface PurchaseReturnCreditReadinessResult {
  readonly returnId: string
  readonly version: number
  readonly status: string
  readonly originalPurchaseInvoiceId: string
  readonly sourceInvoicePosted: boolean
  readonly stockPostingVerified: boolean
  readonly financialPostingEnabled: false
  readonly creditApplied: false
  readonly currencies: readonly PurchaseReturnCreditCurrencyReadiness[]
  readonly blockers: readonly PurchaseReturnCreditBlocker[]
}

export function isPurchaseReturnCreditReadinessRequest(
  value: unknown
): value is PurchaseReturnCreditReadinessRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'returnId'
  ]) && isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) &&
    isInventoryUuid(value.returnId)
}
