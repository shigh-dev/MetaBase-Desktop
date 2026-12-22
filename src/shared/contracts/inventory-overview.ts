// src/shared/contracts/inventory-overview.ts
import {
  hasOnlyInventoryKeys,
  isInventoryPage,
  isInventoryRecord,
  isInventoryWarehouseScope,
  isInventoryUuid,
  isInventoryScale,
  isInventoryUnsignedInt64,
  isInventoryText,
  isInventoryOptional,
  INVENTORY_INT64_MAX
} from './inventory-validation'
import type {
  InventoryPagedResult,
  InventoryWarehouseScope,
  InventoryBranchScope
} from './inventory-validation'
import { isProductStatus } from './products'
import type { ProductStatus } from './products'

export const INVENTORY_OVERVIEW_METHOD = 'inventory.balances.overview'
export const OVERVIEW_FILTERS = ['ALL', 'REGISTERED', 'UNREGISTERED'] as const
export const OVERVIEW_MAX_BALANCES = 200

export type OverviewFilter = (typeof OVERVIEW_FILTERS)[number]
export type OverviewScopeMode = 'WAREHOUSE' | 'BRANCH'

export interface InventoryOverviewRequest extends InventoryWarehouseScope {
  readonly page: number
  readonly pageSize: number
  readonly search: string
  readonly filter: OverviewFilter
  readonly scopeMode?: OverviewScopeMode
}

export const OVERVIEW_REVIEW_REASONS = [
  'MISSING_PROJECTION',
  'LIMIT',
  'UNIT_MISMATCH',
  'STALE',
  'INCONSISTENT'
] as const

export type OverviewReviewReason = (typeof OVERVIEW_REVIEW_REASONS)[number]

export type InventoryQuantitySummary =
  | {
      readonly state: 'CURRENT'
      readonly reason: null
      readonly scale: number
      readonly onHand: string
      readonly reserved: string
      readonly available: string
      readonly quarantined: string
      readonly damaged: string
    }
  | {
      readonly state: 'UNREGISTERED' | 'REVIEW'
      readonly reason: OverviewReviewReason | null
      readonly scale: null
      readonly onHand: null
      readonly reserved: null
      readonly available: null
      readonly quarantined: null
      readonly damaged: null
    }

export interface InventoryOverviewRow extends InventoryBranchScope {
  readonly warehouseId: string | null
  readonly id: string
  readonly tenantId: string
  readonly code: string
  readonly name: string
  readonly productStatus: ProductStatus
  readonly hasVariants: boolean
  readonly unit: {
    readonly id: string
    readonly code: string
    readonly name: string
  } | null
  readonly balanceCount: number
  readonly movementCount: number
  readonly summary: InventoryQuantitySummary
}

export interface InventoryOverviewResult extends InventoryPagedResult<InventoryOverviewRow> {
  readonly catalogIncluded: boolean
  readonly scopeMode: OverviewScopeMode
}

export function isInventoryOverviewRequest(value: unknown): value is InventoryOverviewRequest {
  return (
    isInventoryRecord(value) &&
    hasOnlyInventoryKeys(value, [
      'legalEntityId',
      'branchId',
      'warehouseId',
      'page',
      'pageSize',
      'search',
      'filter',
      'scopeMode'
    ]) &&
    isInventoryWarehouseScope(value) &&
    isInventoryPage(value) &&
    value.pageSize <= 50 &&
    isInventoryText(value.search, 120) &&
    OVERVIEW_FILTERS.some((filter) => filter === value.filter) &&
    isInventoryOptional(value, 'scopeMode', (mode) => mode === 'WAREHOUSE' || mode === 'BRANCH')
  )
}

export interface BalancePart {
  readonly unitId: string
  readonly status: string
  readonly quantityScale: number
  readonly onHandQuantityScaled: bigint
  readonly reservedQuantityScaled: bigint
  readonly availableQuantityScaled: bigint
  readonly quarantinedQuantityScaled: bigint
  readonly damagedQuantityScaled: bigint
  readonly sourceMovementCount: bigint
}

function emptySummary(reason: OverviewReviewReason | null): InventoryQuantitySummary {
  return {
    state: reason === null ? 'UNREGISTERED' : 'REVIEW',
    reason,
    scale: null,
    onHand: null,
    reserved: null,
    available: null,
    quarantined: null,
    damaged: null
  }
}

function validCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function summarizeInventoryProduct(
  baseUnitId: string | null,
  balanceCount: number,
  movementCount: number,
  rows: readonly BalancePart[]
): InventoryQuantitySummary {
  if (!validCount(balanceCount) || !validCount(movementCount)) {
    return emptySummary('INCONSISTENT')
  }

  if (balanceCount === 0) {
    return emptySummary(
      rows.length ? 'INCONSISTENT' : movementCount > 0 ? 'MISSING_PROJECTION' : null
    )
  }

  if (balanceCount > OVERVIEW_MAX_BALANCES) {
    return emptySummary('LIMIT')
  }

  if (rows.length !== balanceCount) {
    return emptySummary('INCONSISTENT')
  }

  if (!baseUnitId || rows.some((row) => row.unitId !== baseUnitId)) {
    return emptySummary('UNIT_MISMATCH')
  }

  if (rows.some((row) => row.status !== 'CURRENT')) {
    return emptySummary('STALE')
  }

  if (rows.some((row) => !isInventoryScale(row.quantityScale))) {
    return emptySummary('INCONSISTENT')
  }

  const scale = Math.max(...rows.map((row) => row.quantityScale))

  let onHand = 0n
  let reserved = 0n
  let available = 0n
  let quarantined = 0n
  let damaged = 0n
  let movements = 0n

  for (const row of rows) {
    const values = [
      row.onHandQuantityScaled,
      row.reservedQuantityScaled,
      row.availableQuantityScaled,
      row.quarantinedQuantityScaled,
      row.damagedQuantityScaled
    ]

    if (
      values.some((value) => value < 0n || value > INVENTORY_INT64_MAX) ||
      row.sourceMovementCount < 1n ||
      values[0] !== values[1] + values[2] + values[3] + values[4]
    ) {
      return emptySummary('INCONSISTENT')
    }

    const factor = 10n ** BigInt(scale - row.quantityScale)

    onHand += values[0] * factor
    reserved += values[1] * factor
    available += values[2] * factor
    quarantined += values[3] * factor
    damaged += values[4] * factor
    movements += row.sourceMovementCount
  }

  if (movements !== BigInt(movementCount) || onHand > INVENTORY_INT64_MAX) {
    return emptySummary('INCONSISTENT')
  }

  return {
    state: 'CURRENT',
    reason: null,
    scale,
    onHand: onHand.toString(),
    reserved: reserved.toString(),
    available: available.toString(),
    quarantined: quarantined.toString(),
    damaged: damaged.toString()
  }
}

function validSummary(value: unknown, row: Record<string, unknown>): boolean {
  if (!isInventoryRecord(value)) return false

  if (value.state === 'CURRENT') {
    if (
      row.unit === null ||
      !validCount(row.balanceCount) ||
      row.balanceCount < 1 ||
      row.balanceCount > OVERVIEW_MAX_BALANCES ||
      !validCount(row.movementCount) ||
      row.movementCount < row.balanceCount ||
      value.reason !== null ||
      !isInventoryScale(value.scale) ||
      !isInventoryUnsignedInt64(value.onHand) ||
      !isInventoryUnsignedInt64(value.reserved) ||
      !isInventoryUnsignedInt64(value.available) ||
      !isInventoryUnsignedInt64(value.quarantined) ||
      !isInventoryUnsignedInt64(value.damaged)
    ) {
      return false
    }

    return (
      BigInt(value.onHand) ===
      BigInt(value.reserved) +
        BigInt(value.available) +
        BigInt(value.quarantined) +
        BigInt(value.damaged)
    )
  }

  if (
    value.scale !== null ||
    value.onHand !== null ||
    value.reserved !== null ||
    value.available !== null ||
    value.quarantined !== null ||
    value.damaged !== null
  ) {
    return false
  }

  if (value.state === 'UNREGISTERED') {
    return value.reason === null && row.balanceCount === 0 && row.movementCount === 0
  }

  return (
    value.state === 'REVIEW' && OVERVIEW_REVIEW_REASONS.some((reason) => reason === value.reason)
  )
}

export function isMatchingInventoryOverview(
  value: unknown,
  request: InventoryOverviewRequest,
  tenantId: string
): value is InventoryOverviewResult {
  const mode = request.scopeMode ?? 'WAREHOUSE'
  const warehouseId = mode === 'BRANCH' ? null : request.warehouseId

  if (
    !isInventoryRecord(value) ||
    value.scopeMode !== mode ||
    typeof value.catalogIncluded !== 'boolean' ||
    !validCount(value.total) ||
    value.page !== request.page ||
    value.pageSize !== request.pageSize ||
    value.totalPages !== Math.ceil(value.total / request.pageSize) ||
    !Array.isArray(value.items) ||
    value.items.length !==
      Math.min(request.pageSize, Math.max(0, value.total - (request.page - 1) * request.pageSize))
  ) {
    return false
  }

  const ids = new Set<string>()

  for (const row of value.items as unknown[]) {
    if (
      !isInventoryRecord(row) ||
      !isInventoryUuid(row.id) ||
      ids.has(row.id) ||
      row.tenantId !== tenantId ||
      row.legalEntityId !== request.legalEntityId ||
      row.branchId !== request.branchId ||
      row.warehouseId !== warehouseId ||
      !isInventoryText(row.code, 64, true) ||
      !isInventoryText(row.name, 300, true) ||
      !isProductStatus(row.productStatus) ||
      typeof row.hasVariants !== 'boolean' ||
      !validCount(row.balanceCount) ||
      !validCount(row.movementCount) ||
      !(
        row.unit === null ||
        (isInventoryRecord(row.unit) &&
          isInventoryUuid(row.unit.id) &&
          isInventoryText(row.unit.code, 64, true) &&
          isInventoryText(row.unit.name, 300, true))
      ) ||
      !validSummary(row.summary, row)
    ) {
      return false
    }

    const registered = row.balanceCount > 0 || row.movementCount > 0

    if (
      (!value.catalogIncluded && !registered) ||
      (request.filter === 'REGISTERED' && !registered) ||
      (request.filter === 'UNREGISTERED' && registered)
    ) {
      return false
    }

    ids.add(row.id)
  }

  return true
}
