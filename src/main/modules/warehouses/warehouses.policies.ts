// src/main/modules/warehouses/warehouses.policies.ts
import type { WarehouseStatus, WarehouseType } from '../../../shared/contracts/warehouses'

import type {
  StorageLocationStatus,
  StorageLocationType
} from '../../../shared/contracts/storage-locations'

import type { StorageBinStatus } from '../../../shared/contracts/storage-bins'

export interface WarehouseScopeKey {
  readonly tenantId: string
  readonly legalEntityId: string
  readonly branchId: string
}

export interface WarehouseChildScopeKey extends WarehouseScopeKey {
  readonly warehouseId: string
}

export interface WarehouseBinScopeKey extends WarehouseChildScopeKey {
  readonly storageLocationId: string
}

export function isWarehouseChildScopeConsistent(
  warehouse: WarehouseScopeKey & {
    readonly id: string
  },
  child: WarehouseChildScopeKey
): boolean {
  return (
    child.tenantId === warehouse.tenantId &&
    child.legalEntityId === warehouse.legalEntityId &&
    child.branchId === warehouse.branchId &&
    child.warehouseId === warehouse.id
  )
}

export function isWarehouseBinScopeConsistent(
  location: WarehouseChildScopeKey & {
    readonly id: string
  },
  bin: WarehouseBinScopeKey
): boolean {
  return (
    bin.tenantId === location.tenantId &&
    bin.legalEntityId === location.legalEntityId &&
    bin.branchId === location.branchId &&
    bin.warehouseId === location.warehouseId &&
    bin.storageLocationId === location.id
  )
}

const warehouseTransitions: Readonly<Record<WarehouseStatus, readonly WarehouseStatus[]>> = {
  DRAFT: ['ACTIVE', 'ARCHIVED'],
  ACTIVE: ['PAUSED', 'CLOSED', 'ARCHIVED'],
  PAUSED: ['ACTIVE', 'CLOSED', 'ARCHIVED'],
  CLOSED: ['ARCHIVED'],
  ARCHIVED: []
}

const locationTransitions: Readonly<
  Record<StorageLocationStatus, readonly StorageLocationStatus[]>
> = {
  ACTIVE: ['INACTIVE', 'BLOCKED'],
  INACTIVE: ['ACTIVE', 'BLOCKED', 'ARCHIVED'],
  BLOCKED: ['INACTIVE', 'ACTIVE'],
  ARCHIVED: []
}

const binTransitions: Readonly<Record<StorageBinStatus, readonly StorageBinStatus[]>> = {
  ACTIVE: ['INACTIVE', 'BLOCKED', 'QUARANTINE'],
  INACTIVE: ['ACTIVE', 'BLOCKED', 'QUARANTINE', 'ARCHIVED'],
  BLOCKED: ['ACTIVE', 'INACTIVE', 'QUARANTINE'],
  QUARANTINE: ['BLOCKED', 'INACTIVE'],
  ARCHIVED: []
}

export function canChangeWarehouseStatus(current: WarehouseStatus, next: WarehouseStatus): boolean {
  return warehouseTransitions[current]?.includes(next) === true
}

export function canChangeStorageLocationStatus(
  current: StorageLocationStatus,
  next: StorageLocationStatus
): boolean {
  return locationTransitions[current]?.includes(next) === true
}

export function canChangeStorageBinStatus(
  current: StorageBinStatus,
  next: StorageBinStatus
): boolean {
  return binTransitions[current]?.includes(next) === true
}

export function mayEditWarehouse(status: WarehouseStatus, protectedRecord: boolean): boolean {
  return !protectedRecord && (status === 'DRAFT' || status === 'ACTIVE' || status === 'PAUSED')
}

export function mayEditStorageLocation(
  status: StorageLocationStatus,
  protectedRecord: boolean
): boolean {
  return !protectedRecord && status !== 'ARCHIVED'
}

export function mayEditStorageBin(status: StorageBinStatus, protectedRecord: boolean): boolean {
  return !protectedRecord && status !== 'ARCHIVED'
}

export function requiresWarehouseEmptyDependencyCheck(next: WarehouseStatus): boolean {
  return next === 'CLOSED' || next === 'ARCHIVED'
}

export function requiresLocationEmptyDependencyCheck(next: StorageLocationStatus): boolean {
  return next === 'ARCHIVED'
}

export function requiresBinEmptyDependencyCheck(next: StorageBinStatus): boolean {
  return next === 'ARCHIVED'
}

export interface WarehouseConfiguration {
  readonly type: WarehouseType
  readonly requireLocationTracking: boolean
  readonly requireBinTracking: boolean
  readonly isVirtualWarehouse: boolean
  readonly latitudeE7: number | null
  readonly longitudeE7: number | null
}

export function isWarehouseConfigurationConsistent(value: WarehouseConfiguration): boolean {
  if (value.requireBinTracking && !value.requireLocationTracking) return false

  if (value.type === 'VIRTUAL' && !value.isVirtualWarehouse) return false

  if (value.isVirtualWarehouse && value.type !== 'VIRTUAL') return false

  return (value.latitudeE7 === null) === (value.longitudeE7 === null)
}

export interface LocationConfiguration {
  readonly type: StorageLocationType
  readonly isQuarantineLocation: boolean
  readonly requiresQualityInspection: boolean
}

export function isStorageLocationConfigurationConsistent(value: LocationConfiguration): boolean {
  return (
    value.type !== 'QUARANTINE' || (value.isQuarantineLocation && value.requiresQualityInspection)
  )
}

export interface BinConfiguration {
  readonly minimumTemperatureMilliCelsius: number | null

  readonly maximumTemperatureMilliCelsius: number | null
}

export function isStorageBinConfigurationConsistent(value: BinConfiguration): boolean {
  return (
    value.minimumTemperatureMilliCelsius === null ||
    value.maximumTemperatureMilliCelsius === null ||
    value.minimumTemperatureMilliCelsius <= value.maximumTemperatureMilliCelsius
  )
}
