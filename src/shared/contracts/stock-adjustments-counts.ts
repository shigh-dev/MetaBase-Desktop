import {
  hasOnlyInventoryKeys,
  isInventoryEventKey,
  isInventoryInteger,
  isInventoryOneOf,
  isInventoryOptional,
  isInventoryPage,
  isInventoryRecord,
  isInventoryScale,
  isInventoryUnsignedInt64,
  isInventoryUuid,
  isInventoryVersion,
  isInventoryWarehouseScope
} from './inventory-validation'
import type { InventoryPagedResult, InventoryWarehouseScope } from './inventory-validation'

export const STOCK_ADJUSTMENT_STATUSES = [
  'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'POSTED', 'REJECTED', 'CANCELLED'
] as const
export type StockAdjustmentStatus = (typeof STOCK_ADJUSTMENT_STATUSES)[number]

export const STOCK_ADJUSTMENT_REASONS = [
  'DAMAGE', 'LOSS', 'FOUND', 'SHRINKAGE', 'EXPIRY', 'CORRECTION',
  'OPENING_BALANCE', 'COUNT_VARIANCE', 'OTHER'
] as const
export type StockAdjustmentReason = (typeof STOCK_ADJUSTMENT_REASONS)[number]

export const STOCK_COUNT_TYPES = ['FULL', 'CYCLE', 'SPOT', 'OPENING', 'RECONCILIATION'] as const
export type StockCountType = (typeof STOCK_COUNT_TYPES)[number]

export const STOCK_COUNT_STATUSES = [
  'DRAFT', 'IN_PROGRESS', 'SUBMITTED', 'APPROVED', 'POSTED', 'CANCELLED'
] as const
export type StockCountStatus = (typeof STOCK_COUNT_STATUSES)[number]

export const STOCK_COUNT_LINE_STATUSES = [
  'PENDING', 'COUNTED', 'REVIEW_REQUIRED', 'ACCEPTED', 'REJECTED', 'POSTED'
] as const
export type StockCountLineStatus = (typeof STOCK_COUNT_LINE_STATUSES)[number]

export const STOCK_ADJUSTMENT_METHODS = {
  LIST: 'inventory.adjustments.list',
  GET: 'inventory.adjustments.get'
} as const

export const STOCK_COUNT_METHODS = {
  LIST: 'inventory.counts.list',
  GET: 'inventory.counts.get',
  LINES: 'inventory.counts.lines'
} as const

export interface StockAdjustmentListRequest extends InventoryWarehouseScope {
  readonly page: number
  readonly pageSize: number
  readonly status?: StockAdjustmentStatus
  readonly reason?: StockAdjustmentReason
}

export interface StockAdjustmentIdRequest {
  readonly adjustmentId: string
}

export interface StockAdjustmentRecord extends InventoryWarehouseScope {
  readonly id: string
  readonly tenantId: string
  readonly storageLocationId: string | null
  readonly storageBinId: string | null
  readonly unitId: string | null
  readonly stockCountId: string | null
  readonly adjustmentCode: string
  readonly status: StockAdjustmentStatus
  readonly reason: StockAdjustmentReason
  readonly requiresApproval: boolean
  readonly approvalReference: string | null
  readonly expectedMovementCount: number
  readonly postedMovementCount: number
  readonly version: number
}

export interface StockCountListRequest extends InventoryWarehouseScope {
  readonly page: number
  readonly pageSize: number
  readonly type?: StockCountType
  readonly status?: StockCountStatus
}

export interface StockCountIdRequest {
  readonly stockCountId: string
}

export interface StockCountLineListRequest {
  readonly stockCountId: string
  readonly page: number
  readonly pageSize: number
}

export interface StockCountRecord extends InventoryWarehouseScope {
  readonly id: string
  readonly tenantId: string
  readonly storageLocationId: string | null
  readonly countCode: string
  readonly type: StockCountType
  readonly status: StockCountStatus
  readonly isBlindCount: boolean
  readonly freezeExpectedBalance: boolean
  readonly expectedLineCount: number
  readonly countedLineCount: number
  readonly varianceLineCount: number
  readonly sourceMovementWatermark: string | null
  readonly sourceLedgerHash: string | null
  readonly requiresApproval: boolean
  readonly approvalReference: string | null
  readonly version: number
}

export interface StockCountLineRecord {
  readonly id: string
  readonly stockCountId: string
  readonly tenantId: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
  readonly storageLocationId: string | null
  readonly storageBinId: string | null
  readonly productId: string
  readonly productVariantId: string
  readonly unitId: string
  readonly lotId: string | null
  readonly serialNumberId: string | null
  readonly lineKey: string
  readonly lineNumber: number
  readonly status: StockCountLineStatus
  readonly quantityScale: number
  readonly expectedQuantityScaled: string | null
  readonly countedQuantityScaled: string | null
  readonly varianceQuantityScaled: string | null
  readonly baseQuantityScale: number
  readonly expectedBaseQuantityScaled: string | null
  readonly countedBaseQuantityScaled: string | null
  readonly varianceBaseQuantityScaled: string | null
  readonly countAttemptNumber: number
  readonly requiresReview: boolean
  readonly version: number
}

/** User-entered count only. Expected balances must be fetched server-side. */
export interface StockCountLineMeasurement {
  readonly lineId: string
  readonly version: number
  readonly countedQuantityScaled: string
  readonly quantityScale: number
  readonly countAttemptNumber: number
}

export type StockAdjustmentListResult = InventoryPagedResult<StockAdjustmentRecord>
export type StockCountListResult = InventoryPagedResult<StockCountRecord>
export type StockCountLineListResult = InventoryPagedResult<StockCountLineRecord>

const adjustmentListKeys = [
  'legalEntityId', 'branchId', 'warehouseId', 'page', 'pageSize', 'status', 'reason'
] as const
const countListKeys = [
  'legalEntityId', 'branchId', 'warehouseId', 'page', 'pageSize', 'type', 'status'
] as const

export function isStockAdjustmentListRequest(value: unknown): value is StockAdjustmentListRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, adjustmentListKeys) &&
    isInventoryWarehouseScope(value) && isInventoryPage(value) &&
    isInventoryOptional(value, 'status', (v) => isInventoryOneOf(v, STOCK_ADJUSTMENT_STATUSES)) &&
    isInventoryOptional(value, 'reason', (v) => isInventoryOneOf(v, STOCK_ADJUSTMENT_REASONS))
}

export function isStockAdjustmentIdRequest(value: unknown): value is StockAdjustmentIdRequest {
  return isInventoryRecord(value) && Object.keys(value).length === 1 &&
    isInventoryUuid(value.adjustmentId)
}

export function isStockCountListRequest(value: unknown): value is StockCountListRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, countListKeys) &&
    isInventoryWarehouseScope(value) && isInventoryPage(value) &&
    isInventoryOptional(value, 'type', (v) => isInventoryOneOf(v, STOCK_COUNT_TYPES)) &&
    isInventoryOptional(value, 'status', (v) => isInventoryOneOf(v, STOCK_COUNT_STATUSES))
}

export function isStockCountIdRequest(value: unknown): value is StockCountIdRequest {
  return isInventoryRecord(value) && Object.keys(value).length === 1 &&
    isInventoryUuid(value.stockCountId)
}

export function isStockCountLineListRequest(value: unknown): value is StockCountLineListRequest {
  return isInventoryRecord(value) && Object.keys(value).length === 3 &&
    isInventoryUuid(value.stockCountId) && isInventoryPage(value)
}

export function isStockCountLineMeasurement(value: unknown): value is StockCountLineMeasurement {
  return isInventoryRecord(value) &&
    Object.keys(value).length === 5 &&
    Object.hasOwn(value, 'lineId') && Object.hasOwn(value, 'version') &&
    Object.hasOwn(value, 'countedQuantityScaled') && Object.hasOwn(value, 'quantityScale') &&
    Object.hasOwn(value, 'countAttemptNumber') &&
    isInventoryUuid(value.lineId) && isInventoryVersion(value.version) &&
    isInventoryUnsignedInt64(value.countedQuantityScaled) &&
    isInventoryScale(value.quantityScale) &&
    isInventoryInteger(value.countAttemptNumber, 1, 2_147_483_647)
}

/**
 * StockCount has no dedicated ApprovalActionCategory in the provided schema.
 * The posting service must use an approved explicit policy/actionCode, not silently
 * assume STOCK_ADJUSTMENT authorization covers stock-count approval.
 */
export interface InventoryApprovalSnapshot {
  readonly requestId: string
  readonly requestVersion: number
  readonly actionCode: string
  readonly resourceId: string
  readonly resourceVersion: number
  readonly status: 'APPROVED'
  readonly verifiedApprovalCount: number
  readonly minimumApproverCount: number
  readonly requiresSeparationOfDuties: boolean
  readonly allowRequesterApproval: boolean
  readonly requesterMembershipId: string
  readonly verifiedApproverMembershipIds: readonly string[]
}

export function isInventoryApprovalSnapshot(value: unknown): value is InventoryApprovalSnapshot {
  if (!isInventoryRecord(value) || Object.keys(value).length !== 12) return false
  return isInventoryUuid(value.requestId) && isInventoryVersion(value.requestVersion) &&
    isInventoryEventKey(value.actionCode) && isInventoryUuid(value.resourceId) &&
    isInventoryVersion(value.resourceVersion) && value.status === 'APPROVED' &&
    isInventoryInteger(value.verifiedApprovalCount, 0, 10_000) &&
    isInventoryInteger(value.minimumApproverCount, 1, 10_000) &&
    typeof value.requiresSeparationOfDuties === 'boolean' &&
    typeof value.allowRequesterApproval === 'boolean' &&
    isInventoryUuid(value.requesterMembershipId) &&
    Array.isArray(value.verifiedApproverMembershipIds) &&
    value.verifiedApproverMembershipIds.length <= 10_000 &&
    value.verifiedApproverMembershipIds.every(isInventoryUuid)
}

export function inventoryApprovalIsSufficient(snapshot: InventoryApprovalSnapshot): boolean {
  if (!isInventoryApprovalSnapshot(snapshot)) return false
  const unique = new Set(snapshot.verifiedApproverMembershipIds)
  if (unique.size !== snapshot.verifiedApproverMembershipIds.length ||
    unique.size < snapshot.minimumApproverCount ||
    snapshot.verifiedApprovalCount < snapshot.minimumApproverCount ||
    snapshot.verifiedApprovalCount !== unique.size) return false
  return !snapshot.requiresSeparationOfDuties ||
    !unique.has(snapshot.requesterMembershipId)
}
