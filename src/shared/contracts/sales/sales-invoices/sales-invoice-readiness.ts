import { isCurrencyCode } from '../../money'
// src/shared/contracts/sales/sales-invoices/sales-invoice-readiness.ts
import { hasOnlyInventoryKeys, isInventoryBranchScope, isInventoryRecord,
  isInventoryUnsignedInt64, isInventoryUuid, isInventoryVersion } from '../../inventory-validation'

export const SALES_INVOICE_READINESS_METHODS = {
  INSPECT: 'sales.invoices.inspect-readiness',
  APPROVE_LOCAL: 'sales.invoices.approve-local',
  POST: 'sales.invoices.post'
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
  | 'SOURCE_ORDER_INVALID' | 'LOCAL_PERMISSION_REQUIRED' | 'LOCAL_OWNER_REQUIRED'
  | 'LOCAL_SETTINGS_DISABLED' | 'LOCAL_APPROVAL_CONFLICT' | 'LOCAL_CREDIT_POLICY_EXISTS'
  | 'POSTING_PERMISSION_REQUIRED' | 'POSTING_PERIOD_REQUIRED' | 'POSTING_RULES_REQUIRED'
  | 'POSTING_ACCOUNTS_REQUIRED' | 'POSTING_COST_INVALID' | 'POSTING_INVOICE_INVALID'
  | 'POSTING_JOURNAL_CONFLICT' | 'POSTING_BASE_CURRENCY_REQUIRED' | 'POSTING_JOURNAL_INVALID'
  | 'LOCAL_TAX_UNSUPPORTED' | 'SOURCE_COST_EVIDENCE_MISSING' | 'LOCAL_INVOICE_UNSUPPORTED'

export interface SalesInvoiceCurrencyReadiness {
  readonly currencyCode: string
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
  readonly invoiceTaxFinalized: boolean
  readonly customerCreditVerified: boolean
  readonly accountingPostingEnabled: boolean
  readonly financialPostingPerformed: boolean
  readonly journalCode: string | null
  readonly canPostNow: boolean
  readonly canApproveLocal: boolean
  readonly currencies: readonly SalesInvoiceCurrencyReadiness[]
  readonly issues: readonly SalesInvoiceReadinessIssue[]
}

const SALES_READINESS_ISSUES: ReadonlySet<string> = new Set<SalesInvoiceReadinessIssue>([
  'INVOICE_NOT_DRAFT', 'SOURCE_DELIVERY_INVALID', 'SOURCE_MOVEMENT_MISMATCH',
  'INVOICE_LINE_MISMATCH', 'CURRENCY_TOTAL_MISMATCH', 'SOURCE_TAX_NOT_FINAL',
  'INVOICE_TAX_RECALCULATION_REQUIRED', 'INVOICE_APPROVAL_NOT_APPLIED',
  'SOURCE_AUDIT_MISSING', 'RECEIVABLE_ACCOUNT_MISSING', 'ACCOUNTING_MODULE_PENDING',
  'CUSTOMER_CREDIT_VERIFICATION_REQUIRED', 'SOURCE_ORDER_INVALID',
  'LOCAL_PERMISSION_REQUIRED', 'LOCAL_OWNER_REQUIRED', 'LOCAL_SETTINGS_DISABLED',
  'LOCAL_APPROVAL_CONFLICT', 'LOCAL_CREDIT_POLICY_EXISTS',
  'POSTING_PERMISSION_REQUIRED', 'POSTING_PERIOD_REQUIRED', 'POSTING_RULES_REQUIRED',
  'POSTING_ACCOUNTS_REQUIRED', 'POSTING_COST_INVALID', 'POSTING_INVOICE_INVALID',
  'POSTING_JOURNAL_CONFLICT', 'POSTING_BASE_CURRENCY_REQUIRED', 'POSTING_JOURNAL_INVALID',
  'LOCAL_TAX_UNSUPPORTED', 'SOURCE_COST_EVIDENCE_MISSING', 'LOCAL_INVOICE_UNSUPPORTED'
])

export function isMatchingSalesInvoiceReadinessReport(
  value: unknown, request: SalesInvoiceReadinessRequest
): value is SalesInvoiceReadinessReport {
  if (!isInventoryRecord(value) || value.invoiceId !== request.invoiceId ||
    !isInventoryVersion(value.invoiceVersion) ||
    typeof value.status !== 'string' || value.status.length < 1 || value.status.length > 40) return false
  const boolFields = [
    'deliverySourceVerified', 'sourceStockEvidenceVerified', 'sourceAuditEvidenceFound',
    'invoiceApprovalEvidenceFound', 'invoiceTaxFinalized', 'customerCreditVerified',
    'accountingPostingEnabled', 'financialPostingPerformed', 'canPostNow', 'canApproveLocal'
  ] as const
  if (!boolFields.every(field => typeof value[field] === 'boolean') ||
    (value.journalCode !== null && (typeof value.journalCode !== 'string' ||
      value.journalCode.length < 1 || value.journalCode.length > 120)) ||
    !Array.isArray(value.issues) || value.issues.length > 40 ||
    !value.issues.every((issue: unknown) =>
      typeof issue === 'string' && SALES_READINESS_ISSUES.has(issue)) ||
    new Set(value.issues).size !== value.issues.length ||
    !Array.isArray(value.currencies) || value.currencies.length > 2) return false
  if (!value.currencies.every((currency: unknown) =>
    isInventoryRecord(currency) &&
    (isCurrencyCode(currency.currencyCode)) &&
    isInventoryUnsignedInt64(currency.totalAmountMinor) &&
    typeof currency.receivableAccountReady === 'boolean' &&
    typeof currency.invoiceTaxFinalized === 'boolean')) return false
  if (new Set(value.currencies.map((currency: {currencyCode: string}) =>
    currency.currencyCode)).size !== value.currencies.length ||
    value.financialPostingPerformed !== (value.journalCode !== null) ||
    (value.financialPostingPerformed && value.status !== 'POSTED') ||
    (value.canApproveLocal && value.status !== 'DRAFT') ||
    (value.canPostNow && value.status !== 'APPROVED')) return false
  return true
}

export interface PostSalesInvoiceRequest extends SalesInvoiceReadinessRequest {
  readonly version: number
  readonly confirmed: true
}
export function isPostSalesInvoiceRequest(value: unknown): value is PostSalesInvoiceRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value,
    ['legalEntityId', 'branchId', 'invoiceId', 'version', 'confirmed']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.invoiceId) &&
    isInventoryVersion(value.version) && value.confirmed === true
}

export interface ApproveLocalSalesInvoiceRequest extends SalesInvoiceReadinessRequest {
  readonly version: number
  readonly confirmed: true
  readonly acceptsCustomerCredit: true
}
export function isApproveLocalSalesInvoiceRequest(value: unknown): value is ApproveLocalSalesInvoiceRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value,
    ['legalEntityId', 'branchId', 'invoiceId', 'version', 'confirmed', 'acceptsCustomerCredit']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.invoiceId) &&
    isInventoryVersion(value.version) && value.confirmed === true && value.acceptsCustomerCredit === true
}

export function isSalesInvoiceReadinessRequest(value: unknown):
  value is SalesInvoiceReadinessRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value,
    ['legalEntityId', 'branchId', 'invoiceId']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.invoiceId)
}
