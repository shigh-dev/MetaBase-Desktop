import { Prisma } from '../../../../generated/prisma/client'
import type { StockLotRecord, SerialNumberRecord } from '../../../shared/contracts/stock-tracking'

/** Deliberately excludes IMEIs, internal notes, supplier references and warranties. */
export const lotSelect = {
  id: true, tenantId: true, productId: true, productVariantId: true,
  unitId: true, legalEntityId: true, branchId: true, warehouseId: true,
  lotNumber: true, status: true, qualityStatus: true, expiresOn: true,
  bestBeforeDate: true, isRecallAffected: true, requiresQualityInspection: true,
  version: true
} as const satisfies Prisma.StockLotSelect
export const serialSelect = {
  id: true, tenantId: true, productId: true, productVariantId: true,
  lotId: true, legalEntityId: true, branchId: true, warehouseId: true,
  storageLocationId: true, storageBinId: true, serialNumber: true,
  status: true, source: true, requiresVerification: true, isVerified: true,
  version: true
} as const satisfies Prisma.SerialNumberSelect

export type LotRow = Prisma.StockLotGetPayload<{ select: typeof lotSelect }>
export type SerialRow = Prisma.SerialNumberGetPayload<{ select: typeof serialSelect }>

export function lotToRecord(row: LotRow): StockLotRecord {
  return {
    id: row.id, tenantId: row.tenantId, productId: row.productId,
    productVariantId: row.productVariantId, unitId: row.unitId,
    legalEntityId: row.legalEntityId, branchId: row.branchId,
    warehouseId: row.warehouseId, lotNumber: row.lotNumber,
    status: row.status, qualityStatus: row.qualityStatus,
    expiresOn: row.expiresOn?.toISOString() ?? null,
    bestBeforeDate: row.bestBeforeDate?.toISOString() ?? null,
    isRecallAffected: row.isRecallAffected,
    requiresQualityInspection: row.requiresQualityInspection,
    version: row.version
  }
}

export function serialToRecord(row: SerialRow): SerialNumberRecord {
  return {
    id: row.id, tenantId: row.tenantId, productId: row.productId,
    productVariantId: row.productVariantId, lotId: row.lotId,
    legalEntityId: row.legalEntityId, branchId: row.branchId,
    warehouseId: row.warehouseId,
    storageLocationId: row.storageLocationId,
    storageBinId: row.storageBinId, serialNumber: row.serialNumber,
    status: row.status, source: row.source,
    requiresVerification: row.requiresVerification,
    isVerified: row.isVerified, version: row.version
  }
}
