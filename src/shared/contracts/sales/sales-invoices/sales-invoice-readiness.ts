// src\shared\contracts\sales\sales-invoices\sales-invoice-readiness.ts
import { hasOnlyInventoryKeys, isInventoryBranchScope, isInventoryRecord,
  isInventoryUuid } from '../../inventory-validation'

export const SALES_INVOICE_READINESS_METHODS = {
  INSPECT: 'sales.invoices.inspect-readiness'
} as const

export interface SalesInvoiceReadinessRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly invoiceId: string
}

export type SalesInvoiceReadinessIssue =
  | 'INVOICE_NOT_DRAFT' | 'SOURCE_DELIVERY_INVALID'
  | 'SOURCE_MOVEMENT_MISMATCH' | 'INVOICE_LINE_MISMATCH'
  | 'CURRENCY_TOTAL_MISMATCH' | 'SOURCE_TAX_NOT_FINAL'
  | 'INVOICE_TAX_RECALCULATION_REQUIRED'
  | 'INVOICE_APPROVAL_NOT_APPLIED' | 'SOURCE_AUDIT_MISSING'
  | 'RECEIVABLE_ACCOUNT_MISSING' | 'ACCOUNTING_MODULE_PENDING'
  | 'CUSTOMER_CREDIT_VERIFICATION_REQUIRED'
  | 'SOURCE_ORDER_INVALID'

export interface SalesInvoiceCurrencyReadiness {
  readonly currencyCode: 'AFN' | 'USD'
  readonly totalAmountMinor: string
  readonly receivableAccountReady: boolean
  readonly invoiceTaxFinalized: boolean
}

export interface SalesInvoiceReadinessReport {
  readonly invoiceId: string
  readonly invoiceVersion: number
  readonly status: string
  readonly deliverySourceVerified: boolean
  readonly sourceStockEvidenceVerified: boolean
  readonly sourceAuditEvidenceFound: boolean
  readonly invoiceApprovalEvidenceFound: boolean
  readonly invoiceTaxFinalized: false
  readonly customerCreditVerified: false
  readonly accountingPostingEnabled: false
  readonly financialPostingPerformed: false
  readonly canPostNow: false
  readonly currencies: readonly SalesInvoiceCurrencyReadiness[]
  readonly issues: readonly SalesInvoiceReadinessIssue[]
}

export function isSalesInvoiceReadinessRequest(value: unknown):
  value is SalesInvoiceReadinessRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value,
    ['legalEntityId', 'branchId', 'invoiceId']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.invoiceId)
}
