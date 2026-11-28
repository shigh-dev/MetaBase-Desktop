// src/shared/contracts/inventory-transfers.ts
import {
  hasOnlyInventoryKeys, isInventoryCode, isInventoryInteger, isInventoryOneOf,
  isInventoryOptional, isInventoryPage, isInventoryPositiveInt64, isInventoryRecord,
  isInventoryText, isInventoryUuid, isInventoryVersion
} from './inventory-validation'
import type { InventoryPagedResult } from './inventory-validation'

export const INVENTORY_TRANSFER_STATUSES = [
  'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PARTIALLY_SHIPPED',
  'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'RECONCILED',
  'REJECTED', 'CANCELLED', 'CLOSED'
] as const
export type InventoryTransferStatus = (typeof INVENTORY_TRANSFER_STATUSES)[number]
export const INVENTORY_TRANSFER_TYPES = ['WAREHOUSE', 'INTER_BRANCH'] as const
export type InventoryTransferType = (typeof INVENTORY_TRANSFER_TYPES)[number]

export const INVENTORY_TRANSFER_METHODS = {
  LIST: 'inventory.transfers.list', GET: 'inventory.transfers.get',
  LINES: 'inventory.transfers.lines', CREATE: 'inventory.transfers.create',
  ADD_LINE: 'inventory.transfers.add-line', SUBMIT: 'inventory.transfers.submit',
  APPROVE: 'inventory.transfers.approve', SHIP: 'inventory.transfers.ship',
  RECEIVE: 'inventory.transfers.receive',
  PREVIEW: 'inventory.transfers.preview',
  OPTIONS: 'inventory.transfers.options',
  LOCAL_EXECUTE: 'inventory.transfers.local-execute',
  LOCAL_RECEIVE: 'inventory.transfers.local-receive'
} as const

export interface InventoryTransferListRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly warehouseId: string
  readonly page: number
  readonly pageSize: number
  readonly direction: 'OUTBOUND' | 'INBOUND'
  readonly status?: InventoryTransferStatus
}
export interface InventoryTransferIdRequest { readonly transferId: string }
export interface InventoryTransferLineListRequest extends InventoryTransferIdRequest {
  readonly page: number; readonly pageSize: number
}
export interface InventoryTransferCreateRequest {
  readonly legalEntityId: string
  readonly fromBranchId: string
  readonly fromWarehouseId: string
  readonly toBranchId: string
  readonly toWarehouseId: string
  readonly transferCode?: string
  readonly description?: string
  readonly idempotencyKey: string
}
export interface InventoryTransferAddLineRequest {
  readonly transferId: string
  readonly expectedVersion: number
  readonly lineKey: string
  readonly productId: string
  readonly productVariantId: string
  readonly unitId: string
  readonly quantityScaled: string
  readonly quantityScale: number
  readonly sourceLotId?: string | null
}
export interface InventoryTransferVersionRequest {
  readonly transferId: string; readonly expectedVersion: number
}
export interface InventoryTransferShipRequest extends InventoryTransferVersionRequest {
  readonly transferLineId: string
  readonly shipmentLineKey: string
  readonly quantityScaled: string
  readonly storageLocationId?: string | null
  readonly storageBinId?: string | null
  readonly lotId?: string | null
}
export interface InventoryTransferReceiveRequest extends InventoryTransferVersionRequest {
  readonly shipmentId: string
  readonly receiptLineKey: string
  readonly acceptedQuantityScaled: string
  readonly storageLocationId?: string | null
  readonly storageBinId?: string | null
}
export interface InventoryTransferRecord {
  readonly id: string; readonly legalEntityId: string
  readonly fromBranchId: string; readonly fromWarehouseId: string
  readonly toBranchId: string; readonly toWarehouseId: string
  readonly transferCode: string; readonly type: InventoryTransferType
  readonly status: InventoryTransferStatus; readonly version: number
  readonly expectedLineCount: number; readonly approvedLineCount: number
  readonly shippedLineCount: number; readonly receivedLineCount: number
  readonly shipmentCount: number; readonly receiptCount: number
  readonly approvalReference: string | null
  readonly requiresApproval?: boolean
  readonly description?: string | null
  readonly fromWarehouseName?: string
  readonly toWarehouseName?: string
  readonly fromBranchName?: string
  readonly toBranchName?: string
  readonly createdAt: string; readonly updatedAt: string
}
export interface InventoryTransferLineRecord {
  readonly id: string; readonly lineKey: string; readonly lineNumber: number
  readonly productId: string; readonly productVariantId: string; readonly unitId: string
  readonly status: string; readonly version: number; readonly quantityScale: number
  readonly baseQuantityScale: number; readonly requestedQuantityScaled: string
  readonly requestedBaseQuantityScaled: string; readonly approvedQuantityScaled: string | null
  readonly shippedQuantityScaled: string; readonly receivedQuantityScaled: string
  readonly sourceLotId: string | null
  readonly productName?: string | null
  readonly unitCode?: string | null
}
export type InventoryTransferListResult = InventoryPagedResult<InventoryTransferRecord>
export type InventoryTransferLineListResult = InventoryPagedResult<InventoryTransferLineRecord>

const uuid = isInventoryUuid
export function isInventoryTransferIdRequest(v: unknown): v is InventoryTransferIdRequest {
  return isInventoryRecord(v) && Object.keys(v).length === 1 && uuid(v.transferId)
}
export function isInventoryTransferLineListRequest(v: unknown): v is InventoryTransferLineListRequest {
  return isInventoryRecord(v) && hasOnlyInventoryKeys(v, ['transferId', 'page', 'pageSize']) &&
    uuid(v.transferId) && isInventoryPage(v)
}
export function isInventoryTransferListRequest(v: unknown): v is InventoryTransferListRequest {
  return isInventoryRecord(v) && hasOnlyInventoryKeys(v,
    ['legalEntityId', 'branchId', 'warehouseId', 'page', 'pageSize', 'direction', 'status']) &&
    uuid(v.legalEntityId) && uuid(v.branchId) && uuid(v.warehouseId) && isInventoryPage(v) &&
    isInventoryOneOf(v.direction, ['OUTBOUND', 'INBOUND'] as const) &&
    isInventoryOptional(v, 'status', (x) => isInventoryOneOf(x, INVENTORY_TRANSFER_STATUSES))
}
export function isInventoryTransferCreateRequest(v: unknown): v is InventoryTransferCreateRequest {
  return isInventoryRecord(v) && hasOnlyInventoryKeys(v,
    ['legalEntityId', 'fromBranchId', 'fromWarehouseId', 'toBranchId', 'toWarehouseId',
      'transferCode', 'description', 'idempotencyKey']) &&
    uuid(v.legalEntityId) && uuid(v.fromBranchId) && uuid(v.fromWarehouseId) &&
    uuid(v.toBranchId) && uuid(v.toWarehouseId) && isInventoryOptional(v, 'transferCode', isInventoryCode) &&
    isInventoryOptional(v, 'description', (x) => isInventoryText(x, 500)) &&
    typeof v.idempotencyKey === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{7,127}$/.test(v.idempotencyKey) &&
    !(v.fromBranchId === v.toBranchId && v.fromWarehouseId === v.toWarehouseId)
}
export function isInventoryTransferVersionRequest(v: unknown): v is InventoryTransferVersionRequest {
  return isInventoryRecord(v) && hasOnlyInventoryKeys(v, ['transferId', 'expectedVersion']) &&
    uuid(v.transferId) && isInventoryVersion(v.expectedVersion)
}
export function isInventoryTransferAddLineRequest(v: unknown): v is InventoryTransferAddLineRequest {
  return isInventoryRecord(v) && hasOnlyInventoryKeys(v, ['transferId', 'expectedVersion', 'lineKey',
    'productId', 'productVariantId', 'unitId', 'quantityScaled', 'quantityScale', 'sourceLotId']) &&
    uuid(v.transferId) && isInventoryVersion(v.expectedVersion) &&
    typeof v.lineKey === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(v.lineKey) &&
    uuid(v.productId) && uuid(v.productVariantId) && uuid(v.unitId) &&
    isInventoryPositiveInt64(v.quantityScaled) && isInventoryInteger(v.quantityScale, 0, 18) &&
    isInventoryOptional(v, 'sourceLotId', (x) => x === null || uuid(x))
}
export function isInventoryTransferShipRequest(v: unknown): v is InventoryTransferShipRequest {
  return isInventoryRecord(v) && hasOnlyInventoryKeys(v, ['transferId', 'expectedVersion',
    'transferLineId', 'shipmentLineKey', 'quantityScaled', 'storageLocationId', 'storageBinId', 'lotId']) &&
    uuid(v.transferId) && isInventoryVersion(v.expectedVersion) && uuid(v.transferLineId) &&
    typeof v.shipmentLineKey === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(v.shipmentLineKey) &&
    isInventoryPositiveInt64(v.quantityScaled) && ['storageLocationId', 'storageBinId', 'lotId'].every((key) =>
      isInventoryOptional(v, key, (x) => x === null || uuid(x))) &&
    (!v.storageBinId || !!v.storageLocationId)
}
export function isInventoryTransferReceiveRequest(v: unknown): v is InventoryTransferReceiveRequest {
  return isInventoryRecord(v) && hasOnlyInventoryKeys(v, ['transferId', 'expectedVersion',
    'shipmentId', 'receiptLineKey', 'acceptedQuantityScaled', 'storageLocationId', 'storageBinId']) &&
    uuid(v.transferId) && isInventoryVersion(v.expectedVersion) && uuid(v.shipmentId) &&
    typeof v.receiptLineKey === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(v.receiptLineKey) &&
    isInventoryPositiveInt64(v.acceptedQuantityScaled) &&
    ['storageLocationId', 'storageBinId'].every((key) =>
      isInventoryOptional(v, key, (x) => x === null || uuid(x))) &&
    (!v.storageBinId || !!v.storageLocationId)
}

export const MAX_LOCAL_TRANSFER_LINES = 50
export const MAX_TRANSFER_CODE_ROWS = 100_000

export interface InventoryTransferSource {
  readonly legalEntityId: string
  readonly fromBranchId: string
  readonly fromWarehouseId: string
}
export interface InventoryTransferOptionsRequest extends InventoryTransferSource {
  readonly page: number
  readonly pageSize: number
  readonly search?: string
}
export interface InventoryTransferOption {
  readonly balanceId: string
  readonly productId: string
  readonly productVariantId: string
  readonly unitId: string
  readonly productName: string
  readonly productCode: string
  readonly variantName: string | null
  readonly unitName: string
  readonly unitCode: string
  readonly availableQuantityScaled: string
  readonly quantityScale: number
}
export type InventoryTransferOptionsResult = InventoryPagedResult<InventoryTransferOption>
export interface InventoryTransferPreview {
  readonly legalEntityId: string
  readonly fromBranchId: string
  readonly fromWarehouseId: string
  readonly transferCode: string
}
export interface InventoryLocalTransferLine {
  readonly balanceId: string
  readonly quantity: string
}
export interface InventoryLocalTransferRequest extends InventoryTransferSource {
  readonly toBranchId: string
  readonly toWarehouseId: string
  readonly idempotencyKey: string
  readonly description?: string
  readonly mode: 'DIRECT' | 'DISPATCH'
  readonly confirmed: true
  readonly lines: readonly InventoryLocalTransferLine[]
}
export interface InventoryLocalReceiveRequest extends InventoryTransferVersionRequest {
  readonly confirmed: true
}
const sourceKeys = ['legalEntityId', 'fromBranchId', 'fromWarehouseId'] as const
function hasSource(v: Record<string, unknown>): boolean {
  return uuid(v.legalEntityId) && uuid(v.fromBranchId) && uuid(v.fromWarehouseId)
}
export function isInventoryTransferSource(v: unknown): v is InventoryTransferSource {
  return isInventoryRecord(v) && hasOnlyInventoryKeys(v, sourceKeys) && hasSource(v)
}
export function isInventoryTransferOptionsRequest(v: unknown): v is InventoryTransferOptionsRequest {
  return isInventoryRecord(v) && hasOnlyInventoryKeys(v, [...sourceKeys, 'page', 'pageSize', 'search']) &&
    hasSource(v) && isInventoryPage(v) && isInventoryOptional(v, 'search', x => isInventoryText(x, 120))
}
export function decimalTransferQuantity(value: unknown, scale: number): string | null {
  if (typeof value !== 'string' || !isInventoryInteger(scale, 0, 18) ||
    !/^(?:0|[1-9][0-9]{0,18})(?:\.[0-9]{1,18})?$/.test(value)) return null
  const [whole, fraction = ''] = value.split('.')
  if (fraction.length > scale) return null
  const scaled = (BigInt(whole) * 10n ** BigInt(scale) + BigInt(fraction.padEnd(scale, '0') || '0')).toString()
  return isInventoryPositiveInt64(scaled) ? scaled : null
}
export function isInventoryLocalTransferRequest(v: unknown): v is InventoryLocalTransferRequest {
  if (!isInventoryRecord(v) || !hasOnlyInventoryKeys(v, [...sourceKeys, 'toBranchId', 'toWarehouseId',
    'idempotencyKey', 'description', 'mode', 'confirmed', 'lines']) || !hasSource(v) ||
    !uuid(v.toBranchId) || !uuid(v.toWarehouseId) || v.fromWarehouseId === v.toWarehouseId ||
    !isInventoryOneOf(v.mode, ['DIRECT', 'DISPATCH'] as const) || v.confirmed !== true ||
    typeof v.idempotencyKey !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{7,127}$/.test(v.idempotencyKey) ||
    !isInventoryOptional(v, 'description', x => isInventoryText(x, 500)) ||
    !Array.isArray(v.lines) || v.lines.length < 1 || v.lines.length > MAX_LOCAL_TRANSFER_LINES) return false
  const ids = new Set<string>()
  for (const line of v.lines) {
    if (!isInventoryRecord(line) || !hasOnlyInventoryKeys(line, ['balanceId', 'quantity']) ||
      !uuid(line.balanceId) || ids.has(line.balanceId) || typeof line.quantity !== 'string' ||
      !/^(?:0|[1-9][0-9]{0,18})(?:\.[0-9]{1,18})?$/.test(line.quantity) ||
      !/[1-9]/.test(line.quantity)) return false
    ids.add(line.balanceId)
  }
  return true
}
export function isInventoryLocalReceiveRequest(v: unknown): v is InventoryLocalReceiveRequest {
  return isInventoryRecord(v) && hasOnlyInventoryKeys(v, ['transferId', 'expectedVersion', 'confirmed']) &&
    uuid(v.transferId) && isInventoryVersion(v.expectedVersion) && v.confirmed === true
}
export function nextInventoryTransferCode(codes: readonly string[]): string | null {
  if (codes.length > MAX_TRANSFER_CODE_ROWS) return null
  let maximum = 0n
  for (const code of codes) {
    const match = /^TRF-([0-9]{1,18})$/i.exec(code)
    if (match && BigInt(match[1]) > maximum) maximum = BigInt(match[1])
  }
  const next = maximum + 1n
  return next > 999999999999999999n ? null : `TRF-${next.toString().padStart(6, '0')}`
}
