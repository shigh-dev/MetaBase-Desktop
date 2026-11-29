// src/shared/contracts/purchasing-financial-integrity.ts
import { hasOnlyInventoryKeys, isInventoryRecord,
  isInventoryUuid } from './purchasing-validation'
import type { PurchaseCurrency } from './purchasing-validation'

export const PURCHASING_FINANCIAL_INTEGRITY_METHODS = {
  CHECK_INVOICE: 'purchasing.integrity.invoice'
} as const

export interface PurchaseInvoiceIntegrityRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly invoiceId: string
}

export const PURCHASE_FINANCIAL_ISSUES = [
  'UNSUPPORTED_INVOICE_STATUS', 'INVOICE_SOURCE_INVALID',
  'INVOICE_LINE_COUNT_MISMATCH', 'INVOICE_LINE_INVALID',
  'INVOICE_SOURCE_RECEIPT_INVALID', 'INVOICE_SOURCE_LINE_MISMATCH',
  'INVOICE_SOURCE_LEDGER_MISMATCH', 'INVOICE_SOURCE_ORDER_INVALID',
  'INVOICE_AMOUNT_MISMATCH', 'INVOICE_CURRENCY_TOTAL_MISMATCH',
  'INVOICE_ACCOUNT_NOT_READY', 'INVOICE_SOURCE_ALREADY_BILLED',
  'INVOICE_AUDIT_MISSING', 'INVOICE_AUDIT_CHAIN_BROKEN', 'INVOICE_JOURNAL_INVALID'
] as const
export type PurchaseFinancialIssue = (typeof PURCHASE_FINANCIAL_ISSUES)[number]

export interface PurchaseInvoiceIntegrityResult {
  readonly invoiceId: string
  readonly status: string
  readonly valid: boolean
  readonly issues: readonly PurchaseFinancialIssue[]
  readonly sourceReceiptId: string | null
  readonly payablesPosted: boolean
  readonly currencyTotals: readonly {
    readonly currencyCode: PurchaseCurrency
    readonly totalMinor: string
  }[]
}

export function isPurchaseInvoiceIntegrityRequest(
  value: unknown
): value is PurchaseInvoiceIntegrityRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'invoiceId'
  ]) && isInventoryUuid(value.legalEntityId) &&
    isInventoryUuid(value.branchId) && isInventoryUuid(value.invoiceId)
}
