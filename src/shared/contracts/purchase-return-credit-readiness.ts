// src/shared/contracts/purchase-return-credit-readiness.ts
import { hasOnlyInventoryKeys, isInventoryRecord, isInventoryUuid, isInventoryVersion } from
  './purchasing-validation'
import type { PurchaseCurrency } from './purchasing-validation'

export const PURCHASE_RETURN_CREDIT_METHODS = {
  CHECK: 'purchase-returns.credit.check-readiness',
  POST: 'purchase-returns.credit.post'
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
  | 'RETURN_EVIDENCE_INVALID'
  | 'ACCOUNTING_NOT_READY'
  | 'ACCESS_DENIED'
  | 'EXISTING_CREDIT_INVALID'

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
  readonly financialPostingEnabled: boolean
  readonly creditApplied: boolean
  readonly fingerprint?: string
  readonly journalCode?: string
  readonly minorUnits?: number
  readonly currencies: readonly PurchaseReturnCreditCurrencyReadiness[]
  readonly blockers: readonly PurchaseReturnCreditBlocker[]
}

export interface PostPurchaseReturnCreditRequest extends PurchaseReturnCreditReadinessRequest {
  readonly version: number
  readonly fingerprint: string
  readonly confirmed: true
}

export function isPostPurchaseReturnCreditRequest(value: unknown): value is PostPurchaseReturnCreditRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, ['legalEntityId','branchId','returnId','version','fingerprint','confirmed']) &&
    isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) && isInventoryUuid(value.returnId) && isInventoryVersion(value.version) &&
    typeof value.fingerprint === 'string' && /^[a-f0-9]{64}$/.test(value.fingerprint) && value.confirmed === true
}

export function isPurchaseReturnCreditReadinessRequest(
  value: unknown
): value is PurchaseReturnCreditReadinessRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'returnId'
  ]) && isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) &&
    isInventoryUuid(value.returnId)
}
