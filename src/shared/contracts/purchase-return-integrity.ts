// src/shared/contracts/purchase-return-integrity.ts
import { hasOnlyInventoryKeys, isInventoryRecord, isInventoryUuid } from './purchasing-validation'

export const PURCHASE_RETURN_INTEGRITY_METHODS = {
  CHECK: 'purchase-returns.integrity.check'
} as const

export interface PurchaseReturnIntegrityRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly returnId: string
}

export const PURCHASE_RETURN_INTEGRITY_ISSUES = [
  'DOCUMENT_STATE_INVALID', 'SOURCE_INVOICE_INVALID', 'SOURCE_LINES_MISMATCH',
  'RETURN_QUANTITY_EXCEEDED', 'RETURN_TOTALS_MISMATCH',
  'STOCK_EVIDENCE_MISMATCH', 'AUDIT_EVIDENCE_MISSING',
  'AUDIT_EVIDENCE_DUPLICATE', 'AUDIT_CHAIN_LINK_MISMATCH', 'FINANCIAL_CREDIT_INVALID'
] as const

export type PurchaseReturnIntegrityIssue =
  (typeof PURCHASE_RETURN_INTEGRITY_ISSUES)[number]

export interface PurchaseReturnIntegrityResult {
  readonly returnId: string
  readonly version: number
  readonly status: string
  readonly originalPurchaseInvoiceId: string
  readonly documentStateValid: boolean
  readonly sourceInvoiceValid: boolean
  readonly sourceLinesValid: boolean
  readonly withinOriginalQuantities: boolean
  readonly currencyTotalsValid: boolean
  readonly stockEvidenceValid: boolean
  readonly auditEvidencePresent: boolean
  readonly auditChainLinksConsistent: boolean
  readonly integrityPassed: boolean
  readonly issues: readonly PurchaseReturnIntegrityIssue[]
  readonly financialPostingEnabled: false
  readonly financialCreditStatus?: 'NOT_POSTED' | 'PENDING' | 'VERIFIED' | 'INVALID'
  readonly checkedAt: string
}

export function isPurchaseReturnIntegrityRequest(value: unknown): value is PurchaseReturnIntegrityRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'returnId'
  ]) && isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) &&
    isInventoryUuid(value.returnId)
}
