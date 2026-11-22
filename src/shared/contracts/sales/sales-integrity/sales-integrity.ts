// src\shared\contracts\sales\sales-integrity\sales-integrity.ts
import { hasOnlyInventoryKeys, isInventoryBranchScope, isInventoryRecord,
  isInventoryUuid } from '../../inventory-validation'

export const SALES_INTEGRITY_METHODS = {
  INSPECT_ORDER: 'sales.integrity.inspect-order'
} as const

export interface SalesIntegrityRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly orderId: string
}

export type SalesIntegrityIssue =
  | 'ORDER_LINE_COUNT_MISMATCH' | 'ORDER_LINE_INVALID'
  | 'ORDER_CURRENCY_TOTAL_MISMATCH' | 'ORDER_DELIVERY_COUNT_MISMATCH'
  | 'ORDER_INVOICE_COUNT_MISMATCH' | 'DELIVERY_SOURCE_MISMATCH'
  | 'DELIVERY_LINE_MISMATCH' | 'DELIVERY_QUANTITY_EXCEEDED'
  | 'DELIVERY_MOVEMENT_MISMATCH' | 'INVOICE_SOURCE_MISMATCH'
  | 'INVOICE_LINE_MISMATCH' | 'INVOICE_CURRENCY_MISMATCH'
  | 'DUPLICATE_DELIVERY_LINE_INVOICE' | 'AUDIT_EVIDENCE_MISSING'
  | 'AUDIT_EVENT_INVALID' | 'AUDIT_CHAIN_LINK_MISMATCH'

export interface SalesIntegritySegment {
  readonly examined: number
  readonly valid: boolean
  readonly issues: readonly SalesIntegrityIssue[]
}

export interface SalesIntegrityReport {
  readonly orderId: string
  readonly orderVersion: number
  readonly orderStatus: string
  readonly checkedAt: string
  readonly readOnly: true
  readonly verifiesAuditCryptographicHashes: false
  readonly financialPostingEnabled: false
  readonly order: SalesIntegritySegment
  readonly deliveries: SalesIntegritySegment
  readonly invoices: SalesIntegritySegment
  readonly audit: SalesIntegritySegment
  readonly issues: readonly SalesIntegrityIssue[]
  readonly consistentWithInspectedEvidence: boolean
}

export function isSalesIntegrityRequest(value: unknown): value is SalesIntegrityRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value,
    ['legalEntityId', 'branchId', 'orderId']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.orderId)
}
