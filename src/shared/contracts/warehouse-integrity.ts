import {
  hasExactWarehouseKeys,
  isWarehouseRecord,
  isWarehouseUuid
} from './warehouse-validation'

export const WAREHOUSE_INTEGRITY_METHODS = {
  CHECK: 'warehouses.integrity.check'
} as const

export interface WarehouseIntegrityRequest {
  readonly warehouseId: string
}

export const WAREHOUSE_INTEGRITY_CODES = [
  'MULTIPLE_DEFAULT_LOCATIONS', 'MULTIPLE_DEFAULT_BINS',
  'LOCATION_HAS_BINS_MISMATCH', 'NONACTIVE_DEFAULT_LOCATION',
  'NONACTIVE_DEFAULT_BIN', 'QUARANTINE_DEFAULT_LOCATION',
  'QUARANTINE_DEFAULT_BIN', 'LOCATION_PATH_MISMATCH',
  'BIN_TEMPERATURE_RANGE_INVALID', 'INACTIVE_LOCATION_WITH_ACTIVE_BIN',
  'INCOMPLETE_SCAN'
] as const

export type WarehouseIntegrityCode = typeof WAREHOUSE_INTEGRITY_CODES[number]

export interface WarehouseIntegrityIssue {
  readonly code: WarehouseIntegrityCode
  readonly resourceType: 'WAREHOUSE' | 'STORAGE_LOCATION' | 'STORAGE_BIN'
  readonly resourceId: string
}

export interface WarehouseIntegrityResult {
  readonly warehouseId: string
  readonly tenantId: string
  readonly legalEntityId: string
  readonly branchId: string
  readonly scanStatus: 'COMPLETE' | 'INCOMPLETE'
  readonly locationCount: number
  readonly binCount: number
  readonly issues: readonly WarehouseIntegrityIssue[]
  readonly issuesTruncated: boolean
  readonly auditChainStatus: 'NOT_EXPOSED'
  readonly inspectedAt: string
}

export function isWarehouseIntegrityRequest(value: unknown): value is WarehouseIntegrityRequest {
  return isWarehouseRecord(value) &&
    hasExactWarehouseKeys(value, ['warehouseId']) &&
    isWarehouseUuid(value.warehouseId)
}
