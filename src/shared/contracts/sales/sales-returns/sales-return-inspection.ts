// src\shared\contracts\sales\sales-returns\sales-return-inspection.ts
export const SALES_RETURN_INSPECTION_METHODS = {
  INSPECT: 'sales-returns.inspection.record',
  STOCK_PREVIEW: 'sales-returns.stock.preview',
  STOCK_POST: 'sales-returns.stock.post'
} as const

export interface SalesReturnInspectionLineInput {
  readonly salesReturnLineId: string
  readonly condition: 'GOOD' | 'OPENED' | 'DAMAGED' | 'DEFECTIVE' | 'EXPIRED'
  readonly disposition: 'RESTOCK' | 'QUARANTINE'
  readonly inspectionReference: string
}
export interface SalesReturnInspectionRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly salesReturnId: string
  readonly expectedVersion: number
  readonly lines: readonly SalesReturnInspectionLineInput[]
}
export interface SalesReturnStockRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly salesReturnId: string
  readonly expectedVersion: number
}
export interface SalesReturnInspectionResult {
  readonly salesReturnId: string
  readonly status: 'DRAFT'
  readonly version: number
  readonly inspectedLineCount: number
  readonly restockCandidateCount: number
  readonly quarantinedLineCount: number
  readonly requiresApproval: true
  readonly stockPosted: false
}
export interface SalesReturnStockPreviewResult {
  readonly salesReturnId: string
  readonly status: string
  readonly version: number
  readonly expectedLineCount: number
  readonly postedLineCount: number
  readonly pendingRestockLineCount: number
  readonly canPostNow: false
  readonly isPreviewOnly: true
  readonly blockers: readonly string[]
}
export interface SalesReturnStockPostResult {
  readonly salesReturnId: string
  readonly status: 'APPROVED'
  readonly version: number
  readonly postedLineCount: number
  readonly stockMovementIds: readonly string[]
  readonly financialPostingPerformed: false
  readonly refundPostingPerformed: false
}

const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const uuid = (v: unknown): v is string => typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const keys = (v: Record<string, unknown>, required: readonly string[]) =>
  required.every(k => Object.prototype.hasOwnProperty.call(v, k)) &&
  Object.keys(v).every(k => required.includes(k))
const version = (v: unknown) => Number.isSafeInteger(v) && Number(v) >= 1 && Number(v) <= 2147483647
export function isSalesReturnStockRequest(v: unknown): v is SalesReturnStockRequest {
  return object(v) && keys(v, ['legalEntityId', 'branchId', 'salesReturnId', 'expectedVersion']) &&
    uuid(v.legalEntityId) && uuid(v.branchId) && uuid(v.salesReturnId) && version(v.expectedVersion)
}
export function isSalesReturnInspectionRequest(v: unknown): v is SalesReturnInspectionRequest {
  if (!object(v) || !keys(v, ['legalEntityId', 'branchId', 'salesReturnId',
    'expectedVersion', 'lines']) || !uuid(v.legalEntityId) || !uuid(v.branchId) ||
    !uuid(v.salesReturnId) || !version(v.expectedVersion) ||
    !Array.isArray(v.lines) || v.lines.length < 1 || v.lines.length > 100) return false
  const ids = new Set<string>()
  for (const item of v.lines) {
    if (!object(item) || !keys(item, ['salesReturnLineId', 'condition',
      'disposition', 'inspectionReference']) || !uuid(item.salesReturnLineId) ||
      !['GOOD', 'OPENED', 'DAMAGED', 'DEFECTIVE', 'EXPIRED'].includes(String(item.condition)) ||
      !['RESTOCK', 'QUARANTINE'].includes(String(item.disposition)) ||
      (item.disposition === 'RESTOCK' && item.condition !== 'GOOD') ||
      (item.disposition === 'QUARANTINE' && item.condition === 'GOOD') ||
      typeof item.inspectionReference !== 'string' ||
      !/^[A-Za-z0-9][A-Za-z0-9._:/-]{5,95}$/.test(item.inspectionReference) ||
      ids.has(item.salesReturnLineId as string)) return false
    ids.add(item.salesReturnLineId as string)
  }
  return true
}
