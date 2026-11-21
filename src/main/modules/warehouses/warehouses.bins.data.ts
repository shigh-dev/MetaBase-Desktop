import { Prisma } from '../../../../generated/prisma/client'
import type { StorageBinEditableFields, StorageBinRecord } from '../../../shared/contracts/storage-bins'
import type { WarehouseJsonValue } from '../../../shared/contracts/warehouse-validation'

export const storageBinSelect = {
  id: true, tenantId: true, legalEntityId: true, branchId: true,
  warehouseId: true, storageLocationId: true, code: true, name: true,
  description: true, type: true, status: true, barcode: true,
  barcodeNormalized: true, positionLabel: true, shelfLevel: true,
  positionIndex: true, isDefault: true, isSystemProtected: true,
  allowPicking: true, allowPutaway: true, allowReservations: true,
  allowMixedProducts: true, allowMixedLots: true,
  requiresQualityInspection: true, isQuarantineBin: true,
  capacityWeightGrams: true, capacityVolumeCubicMm: true,
  capacityItemCount: true, minimumTemperatureMilliCelsius: true,
  maximumTemperatureMilliCelsius: true, operationalSettings: true,
  operationalSettingsVersion: true, sortOrder: true, version: true,
  statusReasonCode: true, activatedAt: true, blockedAt: true,
  deactivatedAt: true, archivedAt: true, lastStockCountAt: true,
  lastActivityAt: true, createdAt: true, updatedAt: true
} as const satisfies Prisma.StorageBinSelect

export type StorageBinRow = Prisma.StorageBinGetPayload<{ select: typeof storageBinSelect }>

const sensitiveFields = new Set<keyof StorageBinEditableFields>([
  'capacityWeightGrams', 'capacityVolumeCubicMm', 'capacityItemCount',
  'minimumTemperatureMilliCelsius', 'maximumTemperatureMilliCelsius',
  'operationalSettings'
])

export function binTouchesSensitive(fields: StorageBinEditableFields): boolean {
  return Object.keys(fields).some((key) =>
    sensitiveFields.has(key as keyof StorageBinEditableFields))
}

export function normalizeBinText(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim()
}

export function normalizeBinOptional(value: string | null): string | null {
  if (value === null) return null
  return normalizeBinText(value) || null
}

export function normalizeBinBarcode(value: string | null): string | null {
  const normalized = normalizeBinOptional(value)
  return normalized === null ? null : normalized.toUpperCase()
}

export function binEditableData(
  fields: StorageBinEditableFields
): Prisma.StorageBinUncheckedUpdateManyInput {
  const data: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(fields)) {
    if (key === 'operationalSettings') {
      data.operationalSettings = value === null ? Prisma.DbNull :
        JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
    } else if (key === 'capacityWeightGrams' || key === 'capacityVolumeCubicMm' ||
        key === 'capacityItemCount') {
      data[key] = value === null ? null : BigInt(value as string)
    } else if (key === 'barcode') {
      data.barcode = normalizeBinOptional(value as string | null)
      data.barcodeNormalized = normalizeBinBarcode(value as string | null)
    } else if ((key === 'name' || key === 'description' || key === 'positionLabel') &&
        (typeof value === 'string' || value === null)) {
      data[key] = normalizeBinOptional(value)
    } else {
      data[key] = value
    }
  }
  return data as Prisma.StorageBinUncheckedUpdateManyInput
}

function publicJson(value: unknown): WarehouseJsonValue | null {
  return value === null || value === undefined
    ? null : JSON.parse(JSON.stringify(value)) as WarehouseJsonValue
}

export function toStorageBinRecord(
  row: StorageBinRow, canViewSensitive: boolean
): StorageBinRecord {
  return {
    id: row.id, tenantId: row.tenantId, legalEntityId: row.legalEntityId,
    branchId: row.branchId, warehouseId: row.warehouseId,
    storageLocationId: row.storageLocationId, code: row.code,
    name: row.name, description: row.description,
    type: row.type, status: row.status, barcode: row.barcode,
    barcodeNormalized: row.barcodeNormalized,
    positionLabel: row.positionLabel, shelfLevel: row.shelfLevel,
    positionIndex: row.positionIndex, isDefault: row.isDefault,
    isSystemProtected: row.isSystemProtected,
    allowPicking: row.allowPicking, allowPutaway: row.allowPutaway,
    allowReservations: row.allowReservations,
    allowMixedProducts: row.allowMixedProducts,
    allowMixedLots: row.allowMixedLots,
    requiresQualityInspection: row.requiresQualityInspection,
    isQuarantineBin: row.isQuarantineBin,
    capacityWeightGrams: canViewSensitive ? row.capacityWeightGrams?.toString() ?? null : null,
    capacityVolumeCubicMm: canViewSensitive ? row.capacityVolumeCubicMm?.toString() ?? null : null,
    capacityItemCount: canViewSensitive ? row.capacityItemCount?.toString() ?? null : null,
    minimumTemperatureMilliCelsius: canViewSensitive ? row.minimumTemperatureMilliCelsius : null,
    maximumTemperatureMilliCelsius: canViewSensitive ? row.maximumTemperatureMilliCelsius : null,
    operationalSettings: canViewSensitive ? publicJson(row.operationalSettings) : null,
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
