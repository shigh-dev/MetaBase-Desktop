// src\shared\contracts\goods-receipt-inspections.ts
import { hasOnlyInventoryKeys, isInventoryCode, isInventoryOptional,
  isInventoryRecord, isInventorySignedInt64, isInventoryUuid,
  isInventoryVersion } from './purchasing-validation'

export const GOODS_RECEIPT_INSPECTION_METHODS = {
  INSPECT: 'purchasing.receipts.inspect'
} as const

export interface GoodsReceiptInspectionLineInput {
  readonly lineId: string
  readonly version: number
  readonly acceptedQuantityScaled: string
  readonly rejectedQuantityScaled: string
  readonly damagedQuantityScaled: string
  readonly quarantinedQuantityScaled: string
  readonly storageLocationId?: string | null
  readonly storageBinId?: string | null
}

export interface InspectGoodsReceiptRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly receiptId: string
  readonly version: number
  readonly inspectionReference: string
  readonly lines: readonly GoodsReceiptInspectionLineInput[]
}

export interface InspectedGoodsReceiptLine {
  readonly id: string
  readonly status: string
  readonly version: number
  readonly acceptedQuantityScaled: string
  readonly rejectedQuantityScaled: string
  readonly damagedQuantityScaled: string
  readonly quarantinedQuantityScaled: string
}

export interface InspectedGoodsReceiptResult {
  readonly id: string
  readonly status: 'PENDING_APPROVAL'
  readonly version: number
  readonly lines: readonly InspectedGoodsReceiptLine[]
}

function nonnegative(value: unknown): value is string {
  return isInventorySignedInt64(value) && BigInt(value) >= 0n
}

function nullableUuid(value: unknown): boolean {
  return value === null || isInventoryUuid(value)
}

export function isGoodsReceiptInspectionLineInput(value: unknown): value is GoodsReceiptInspectionLineInput {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'lineId', 'version', 'acceptedQuantityScaled', 'rejectedQuantityScaled',
    'damagedQuantityScaled', 'quarantinedQuantityScaled', 'storageLocationId', 'storageBinId'
  ]) && isInventoryUuid(value.lineId) && isInventoryVersion(value.version) &&
    nonnegative(value.acceptedQuantityScaled) && nonnegative(value.rejectedQuantityScaled) &&
    nonnegative(value.damagedQuantityScaled) && nonnegative(value.quarantinedQuantityScaled) &&
    isInventoryOptional(value, 'storageLocationId', nullableUuid) &&
    isInventoryOptional(value, 'storageBinId', nullableUuid) &&
    (value.storageBinId == null || isInventoryUuid(value.storageLocationId))
}

export function isInspectGoodsReceiptRequest(value: unknown): value is InspectGoodsReceiptRequest {
  if (!isInventoryRecord(value) || !hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'receiptId', 'version', 'inspectionReference', 'lines'
  ]) || !isInventoryUuid(value.legalEntityId) || !isInventoryUuid(value.branchId) ||
    !isInventoryUuid(value.receiptId) || !isInventoryVersion(value.version) ||
    !isInventoryCode(value.inspectionReference) || !Array.isArray(value.lines) ||
    value.lines.length < 1 || value.lines.length > 100 ||
    !value.lines.every(isGoodsReceiptInspectionLineInput)) return false
  const lines: GoodsReceiptInspectionLineInput[] = value.lines
  return new Set(lines.map((line) => line.lineId)).size === lines.length
}
