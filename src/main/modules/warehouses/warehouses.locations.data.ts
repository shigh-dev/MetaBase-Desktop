import { Prisma } from '../../../../generated/prisma/client'
import type {
  StorageLocationEditableFields,
  StorageLocationRecord
} from '../../../shared/contracts/storage-locations'
import type { WarehouseJsonValue } from '../../../shared/contracts/warehouse-validation'

export const storageLocationSelect = {
  id: true, tenantId: true, legalEntityId: true, branchId: true, warehouseId: true,
  code: true, name: true, normalizedName: true, description: true,
  type: true, status: true, floorCode: true, zoneCode: true,
  aisleCode: true, rackCode: true, sectionCode: true, locationPath: true,
  isDefault: true, isSystemProtected: true,
  allowReceiving: true, allowShipping: true, allowPicking: true,
  allowPutaway: true, allowReservations: true, allowMixedProducts: true,
  allowMixedLots: true, requiresQualityInspection: true,
  isQuarantineLocation: true, capacityWeightGrams: true,
  capacityVolumeCubicMm: true, capacityPalletCount: true, hasBins: true,
  barcode: true, barcodeNormalized: true,
  operationalSettings: true, operationalSettingsVersion: true,
  sortOrder: true, version: true, statusReasonCode: true,
  activatedAt: true, blockedAt: true, deactivatedAt: true, archivedAt: true,
  lastStockCountAt: true, lastActivityAt: true,
  createdAt: true, updatedAt: true
} as const satisfies Prisma.StorageLocationSelect

export type StorageLocationRow = Prisma.StorageLocationGetPayload<{
  select: typeof storageLocationSelect
}>

export const locationSensitiveFields = new Set<keyof StorageLocationEditableFields>([
  'capacityWeightGrams', 'capacityVolumeCubicMm',
  'capacityPalletCount', 'operationalSettings'
])

export function normalizeLocationText(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim()
}

export function normalizeLocationOptional(value: string | null): string | null {
  return value === null ? null : normalizeLocationText(value) || null
}

export function makeLocationPath(value: Pick<StorageLocationRow,
  'floorCode' | 'zoneCode' | 'aisleCode' | 'rackCode' | 'sectionCode'
>): string | null {
  const levels: ReadonlyArray<readonly [string, string | null]> = [
    ['F', value.floorCode], ['Z', value.zoneCode],
    ['A', value.aisleCode], ['R', value.rackCode], ['S', value.sectionCode]
  ]
  const parts = levels.flatMap(([label, entry]) => {
    const normalized = entry === null ? null : normalizeLocationOptional(entry)
    return normalized === null ? [] : [`${label}:${encodeURIComponent(normalized)}`]
  })
  return parts.length ? parts.join('/') : null
}

function readJson(value: unknown): WarehouseJsonValue | null {
  return value === null || value === undefined
    ? null
    : JSON.parse(JSON.stringify(value)) as WarehouseJsonValue
}

export function toStorageLocationRecord(
  row: StorageLocationRow,
  canViewSensitive: boolean
): StorageLocationRecord {
  return {
    id: row.id, tenantId: row.tenantId,
    legalEntityId: row.legalEntityId, branchId: row.branchId,
    warehouseId: row.warehouseId, code: row.code, name: row.name,
    normalizedName: row.normalizedName, description: row.description,
    type: row.type, status: row.status,
    floorCode: row.floorCode, zoneCode: row.zoneCode, aisleCode: row.aisleCode,
    rackCode: row.rackCode, sectionCode: row.sectionCode,
    locationPath: row.locationPath,
    isDefault: row.isDefault, isSystemProtected: row.isSystemProtected,
    allowReceiving: row.allowReceiving, allowShipping: row.allowShipping,
    allowPicking: row.allowPicking, allowPutaway: row.allowPutaway,
    allowReservations: row.allowReservations,
    allowMixedProducts: row.allowMixedProducts, allowMixedLots: row.allowMixedLots,
    requiresQualityInspection: row.requiresQualityInspection,
    isQuarantineLocation: row.isQuarantineLocation,
    capacityWeightGrams: canViewSensitive ? row.capacityWeightGrams?.toString() ?? null : null,
    capacityVolumeCubicMm: canViewSensitive ? row.capacityVolumeCubicMm?.toString() ?? null : null,
    capacityPalletCount: canViewSensitive ? row.capacityPalletCount : null,
    hasBins: row.hasBins,
    barcode: row.barcode, barcodeNormalized: row.barcodeNormalized,
    operationalSettings: canViewSensitive ? readJson(row.operationalSettings) : null,
    operationalSettingsVersion: row.operationalSettingsVersion,
    sortOrder: row.sortOrder, version: row.version,
    statusReasonCode: row.statusReasonCode,
    activatedAt: row.activatedAt?.toISOString() ?? null,
    blockedAt: row.blockedAt?.toISOString() ?? null,
    deactivatedAt: row.deactivatedAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    lastStockCountAt: row.lastStockCountAt?.toISOString() ?? null,
    lastActivityAt: row.lastActivityAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString()
  }
}

export function locationEditableData(
  fields: StorageLocationEditableFields
): Prisma.StorageLocationUncheckedUpdateManyInput {
  const output: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(fields)) {
    if (key === 'name' && typeof value === 'string') {
      const name = normalizeLocationText(value)
      output.name = name
      output.normalizedName = name.toLowerCase()
    } else if (key === 'operationalSettings') {
      output.operationalSettings = value === null ? Prisma.DbNull :
        JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
    } else if (key === 'capacityWeightGrams' || key === 'capacityVolumeCubicMm') {
      output[key] = value === null ? null : BigInt(value as string)
    } else if (key === 'barcode') {
      const barcode = normalizeLocationOptional(value as string | null)
      output.barcode = barcode
      output.barcodeNormalized = barcode
    } else if (typeof value === 'string' && key !== 'type') {
      output[key] = normalizeLocationOptional(value)
    } else {
      output[key] = value
    }
  }
  return output as Prisma.StorageLocationUncheckedUpdateManyInput
}

export function locationTouchesSensitive(fields: StorageLocationEditableFields): boolean {
  return Object.keys(fields).some((key) =>
    locationSensitiveFields.has(key as keyof StorageLocationEditableFields))
}
