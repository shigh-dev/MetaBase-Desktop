// src\shared\contracts\sales\sales-returns\sales-return-readiness.ts
export const SALES_RETURN_READINESS_METHODS = {
  INSPECT: 'sales-returns.readiness.inspect'
} as const
export interface SalesReturnReadinessRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly salesReturnId: string
}
export interface SalesReturnReadinessResult {
  readonly salesReturnId: string
  readonly originalSalesInvoiceId: string
  readonly status: string
  readonly version: number
  readonly currencyCode: 'AFN' | 'USD'
  readonly returnTotalMinor: string
  readonly postedRefundMinor: string
  readonly postedRefundCount: number
  readonly postedOriginalReceiptMinor: string
  readonly availableOriginalReceiptMinor: string
  readonly stockReceiptLineCount: number
  readonly expectedLineCount: number
  readonly evidence: {
    readonly sourceInvoicePosted: boolean
    readonly returnQuantitiesConsistent: boolean
    readonly sourceStockIssueVerified: boolean
    readonly postedStockReceiptsVerified: boolean
    readonly sourceAuditPresent: boolean
    readonly originalPaymentEvidencePresent: boolean
  }
  readonly canRefundNow: false
  readonly actualRefundPostingEnabled: false
  readonly financialPostingPerformed: false
  readonly blockers: readonly string[]
}
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const uuid = (v: unknown): v is string => typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
export function isSalesReturnReadinessRequest(v: unknown): v is SalesReturnReadinessRequest {
  return object(v) && Object.keys(v).length === 3 &&
    ['legalEntityId', 'branchId', 'salesReturnId'].every(k =>
      Object.prototype.hasOwnProperty.call(v, k) && uuid(v[k]))
}
