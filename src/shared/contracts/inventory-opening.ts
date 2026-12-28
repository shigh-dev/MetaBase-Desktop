// src/shared/contracts/inventory-opening.ts
import {
  hasExactInventoryKeys,
  isInventoryRecord,
  isInventoryWarehouseScope,
  isInventoryUuid,
  isInventoryText,
  isInventoryScale,
  isInventoryPositiveInt64,
  isInventoryPage,
  INVENTORY_INT64_MAX
} from './inventory-validation'
import type { InventoryWarehouseScope, InventoryPagedResult } from './inventory-validation'
import { isCurrencyCode } from './money'
import { isOpeningFx, isOpeningScale, type OpeningFx } from './inventory-opening-fx'
import { normalizeMoneyDigits } from './money-input'
import { isInventoryCountCreateRequest } from './inventory-count-workflow'
import type { InventoryCountCreateRequest } from './inventory-count-workflow'
import type { StockCountRecord } from './stock-adjustments-counts'

export const INVENTORY_OPENING_METHODS = {
  RESET: 'inventory.opening.reset',
  REDUCE: 'inventory.opening.reduce',
  OPTIONS: 'inventory.opening.options',
  CURRENCIES: 'inventory.opening.currencies',
  CREATE_BATCH: 'inventory.opening.create-batch'
} as const

export const MAX_OPENING_PRODUCTS = 20

const scopeKeys = ['legalEntityId', 'branchId', 'warehouseId'] as const

/** New clients send only quantity. Explicit valuations are retained for older callers. */
export type OpeningCostInput =
  | { readonly referencePrice: true; readonly unitCostMinor?: never; readonly costCurrencyCode?: never; readonly fx?: never }
  | { readonly referencePrice?: never; readonly unitCostMinor: string; readonly costCurrencyCode: string; readonly fx?: OpeningFx }

export function openingCostInputKeys(value: Record<string, unknown>): string[] {
  return value.referencePrice === true ? ['referencePrice'] :
    ['unitCostMinor', 'costCurrencyCode', ...(Object.hasOwn(value, 'fx') ? ['fx'] : [])]
}

export function isOpeningCostInput(value: Record<string, unknown>): boolean {
  return value.referencePrice === true ?
    !['unitCostMinor','costCurrencyCode','fx'].some(key=>Object.hasOwn(value,key)) :
    !Object.hasOwn(value,'referencePrice') && isOpeningCost(value.unitCostMinor,value.costCurrencyCode) &&
      (!Object.hasOwn(value,'fx') || isOpeningFx(value.fx))
}

export type InventoryOpeningRequest = InventoryWarehouseScope & OpeningCostInput & {
  readonly type: 'OPENING'
  readonly productId: string
  readonly quantity: string
  readonly description: string | null
  readonly ownerConfirmed?: true
}

export interface InventoryOpeningOptionsRequest extends InventoryWarehouseScope {
  readonly page: number
  readonly pageSize: number
  readonly search: string
}

export interface OpeningCostSuggestion { readonly unitCostMinor: string; readonly currencyCode: string; readonly minorUnits: number; readonly source: 'STOCK_HISTORY' | 'PURCHASE_REFERENCE' }

export interface InventoryOpeningOption extends InventoryWarehouseScope {
  readonly id: string
  readonly tenantId: string
  readonly name: string
  readonly code: string
  readonly unitId: string
  readonly unitName: string
  readonly unitCode: string
  readonly quantityScale: number
  readonly fractional: boolean
  readonly step: string | null
  readonly suggestedCost?: OpeningCostSuggestion | null
}

export type InventoryOpeningOptionsResult = InventoryPagedResult<InventoryOpeningOption>

export type InventoryOpeningBatchLine = OpeningCostInput & {
  readonly productId: string
  readonly unitId: string
  readonly quantityScale: number
  readonly quantity: string
}

export interface InventoryOpeningBatchRequest extends InventoryWarehouseScope {
  /** A retry reuses this UUID. Legacy requests may only create the initial opening. */
  readonly operationId?: string
  readonly items: readonly InventoryOpeningBatchLine[]
  readonly description: string | null
}

export interface InventoryOpeningBatchResult {
  readonly items: readonly {
    readonly productId: string
    readonly record: StockCountRecord
  }[]
}

export function isOpeningCost(value: unknown, currency: unknown): boolean {
  return isInventoryPositiveInt64(value) && isCurrencyCode(currency)
}

export function parseOpeningUnitCost(value: string, scale = 2): string | null {
  if (!isOpeningScale(scale) || !isInventoryText(value, 48, true)) return null
  const text = normalizeMoneyDigits(value.trim()).replace(/٫/g, '.')
  if (!/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,6})?$/.test(text)) return null
  const [whole, fraction = ''] = text.split('.')
  if (fraction.length > scale) return null
  const minor = BigInt(whole) * 10n ** BigInt(scale) + BigInt(fraction.padEnd(scale, '0') || '0')
  return minor > 0n && minor <= INVENTORY_INT64_MAX ? minor.toString() : null
}

export function openingQuantityText(value: string): string | null {
  if (!isInventoryText(value, 48, true)) return null

  const text = normalizeMoneyDigits(value.trim()).replace(/٫/g, '.')

  return /^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(text) && /[1-9]/.test(text) ? text : null
}

export function parseOpeningQuantity(value: string, scale: number): string | null {
  const text = openingQuantityText(value)

  if (text === null || !isInventoryScale(scale)) return null

  const [whole, fraction = ''] = text.split('.')

  if (fraction.length > scale) return null

  const amount = BigInt(whole) * 10n ** BigInt(scale) + BigInt(fraction.padEnd(scale, '0') || '0')

  return amount > 0n && amount <= INVENTORY_INT64_MAX ? amount.toString() : null
}

export function validOpeningQuantity(
  value: string,
  scale: number,
  fractional: boolean,
  step: bigint | null
): boolean {
  if (!isInventoryPositiveInt64(value) || !isInventoryScale(scale)) return false

  const amount = BigInt(value)

  return (
    (fractional || amount % 10n ** BigInt(scale) === 0n) &&
    (step === null || (step > 0n && amount % step === 0n))
  )
}

function validDescription(value: unknown): boolean {
  return value === null || isInventoryText(value, 500, true)
}

export function isInventoryOpeningRequest(value: unknown): value is InventoryOpeningRequest {
  if (!isInventoryRecord(value)) return false

  const keys = [...scopeKeys, 'type', 'productId', 'quantity', 'description', ...openingCostInputKeys(value)]

  const explicit = Object.hasOwn(value, 'ownerConfirmed')

  return (
    hasExactInventoryKeys(value, [...keys, ...(explicit ? ['ownerConfirmed'] : [])]) &&
    isOpeningCostInput(value) &&
    (!explicit || value.ownerConfirmed === true) &&
    isInventoryWarehouseScope(value) &&
    value.type === 'OPENING' &&
    isInventoryUuid(value.productId) &&
    typeof value.quantity === 'string' &&
    openingQuantityText(value.quantity) !== null &&
    validDescription(value.description)
  )
}

export function isInventoryCountIntakeRequest(
  value: unknown
): value is InventoryCountCreateRequest | InventoryOpeningRequest {
  return (
    isInventoryOpeningRequest(value) ||
    (isInventoryCountCreateRequest(value) && value.type !== 'OPENING')
  )
}

export function isInventoryOpeningOptionsRequest(
  value: unknown
): value is InventoryOpeningOptionsRequest {
  return (
    isInventoryRecord(value) &&
    hasExactInventoryKeys(value, [...scopeKeys, 'page', 'pageSize', 'search']) &&
    isInventoryWarehouseScope(value) &&
    isInventoryPage(value) &&
    value.pageSize <= 25 &&
    isInventoryText(value.search, 120)
  )
}

export function isInventoryOpeningOption(
  value: unknown,
  scope: InventoryWarehouseScope,
  tenantId: string
): value is InventoryOpeningOption {
  return (
    isInventoryRecord(value) &&
    value.tenantId === tenantId &&
    value.legalEntityId === scope.legalEntityId &&
    value.branchId === scope.branchId &&
    value.warehouseId === scope.warehouseId &&
    isInventoryUuid(value.id) &&
    isInventoryText(value.name, 300, true) &&
    isInventoryText(value.code, 64, true) &&
    isInventoryUuid(value.unitId) &&
    isInventoryText(value.unitName, 300, true) &&
    isInventoryText(value.unitCode, 64, true) &&
    isInventoryScale(value.quantityScale) &&
    typeof value.fractional === 'boolean' &&
    (value.step === null || isInventoryPositiveInt64(value.step)) &&
    (!Object.hasOwn(value, 'suggestedCost') || value.suggestedCost === null || isOpeningCostSuggestion(value.suggestedCost))
  )
}

export function isOpeningCostSuggestion(value: unknown): value is OpeningCostSuggestion {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, ['unitCostMinor','currencyCode','minorUnits','source']) &&
    isInventoryPositiveInt64(value.unitCostMinor) && isCurrencyCode(value.currencyCode) && isOpeningScale(value.minorUnits) &&
    (value.source === 'STOCK_HISTORY' || value.source === 'PURCHASE_REFERENCE')
}

function isBatchLine(value: unknown): value is InventoryOpeningBatchLine {
  return (
    isInventoryRecord(value) &&
    hasExactInventoryKeys(value, ['productId', 'unitId', 'quantityScale', 'quantity', ...openingCostInputKeys(value)]) &&
    isOpeningCostInput(value) &&
    isInventoryUuid(value.productId) &&
    isInventoryUuid(value.unitId) &&
    isInventoryScale(value.quantityScale) &&
    typeof value.quantity === 'string' &&
    parseOpeningQuantity(value.quantity, value.quantityScale) !== null
  )
}

export function isInventoryOpeningBatchRequest(
  value: unknown
): value is InventoryOpeningBatchRequest {
  return (
    isInventoryRecord(value) &&
    hasExactInventoryKeys(value, [...scopeKeys, 'items', 'description',
      ...(Object.hasOwn(value, 'operationId') ? ['operationId'] : [])]) &&
    (!Object.hasOwn(value, 'operationId') || isInventoryUuid(value.operationId)) &&
    isInventoryWarehouseScope(value) &&
    validDescription(value.description) &&
    Array.isArray(value.items) &&
    value.items.length > 0 &&
    value.items.length <= MAX_OPENING_PRODUCTS &&
    value.items.every(isBatchLine) &&
    new Set(value.items.map((row) => row.productId.toLowerCase())).size === value.items.length
  )
}

export function isMatchingOpeningBatch(
  value: unknown,
  request: InventoryOpeningBatchRequest,
  tenantId: string
): value is InventoryOpeningBatchResult {
  if (
    !isInventoryRecord(value) ||
    !Array.isArray(value.items) ||
    value.items.length !== request.items.length
  )
    return false

  const ids = new Set<string>()

  for (let i = 0; i < request.items.length; i++) {
    const row: unknown = value.items[i]

    if (
      !isInventoryRecord(row) ||
      row.productId !== request.items[i].productId ||
      !isInventoryRecord(row.record)
    )
      return false

    const record = row.record

    if (
      !isInventoryUuid(record.id) ||
      ids.has(record.id) ||
      record.tenantId !== tenantId ||
      record.legalEntityId !== request.legalEntityId ||
      record.branchId !== request.branchId ||
      record.warehouseId !== request.warehouseId ||
      record.type !== 'OPENING' ||
      typeof record.countCode !== 'string' ||
      !/^OPN-[0-9]{6,60}$/.test(record.countCode) ||
      record.expectedLineCount !== 1 ||
      typeof record.requiresApproval !== 'boolean' ||
      !['IN_PROGRESS', 'SUBMITTED', 'APPROVED', 'POSTED'].some(
        (status) => status === record.status
      ) ||
      (!record.requiresApproval && record.status !== 'POSTED') ||
      record.storageLocationId !== null ||
      typeof record.version !== 'number' ||
      !Number.isSafeInteger(record.version) ||
      record.version < 1
    )
      return false

    ids.add(record.id)
  }

  return true
}

export function nextOpeningCode(codes: Iterable<string>): string | null {
  let max = 0n

  for (const code of codes) {
    if (!/^OPN-[0-9]{1,60}$/.test(code)) continue

    const n = BigInt(code.slice(4))

    if (n > max) max = n
  }

  const code = `OPN-${(max + 1n).toString().padStart(6, '0')}`

  return code.length <= 64 ? code : null
}

export interface StockResetRequest extends InventoryWarehouseScope {
  readonly productId: string
  readonly fingerprint: string | null
}

export function isStockResetRequest(value: unknown): value is StockResetRequest {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, [...scopeKeys, 'productId', 'fingerprint']) &&
    isInventoryWarehouseScope(value) && isInventoryUuid(value.productId) &&
    (value.fingerprint === null || (typeof value.fingerprint === 'string' && /^[a-f0-9]{64}$/.test(value.fingerprint)))
}

export interface StockReductionRequest extends InventoryWarehouseScope {
  readonly operationId: string
  readonly productId: string
  readonly quantity: string
  readonly expectedQuantity: string
  readonly expectedScale: number
}
export function isStockReductionRequest(value: unknown): value is StockReductionRequest {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, [...scopeKeys, 'operationId', 'productId',
    'quantity', 'expectedQuantity', 'expectedScale']) && isInventoryWarehouseScope(value) &&
    isInventoryUuid(value.operationId) && isInventoryUuid(value.productId) &&
    typeof value.quantity === 'string' && openingQuantityText(value.quantity) !== null &&
    isInventoryPositiveInt64(value.expectedQuantity) && isInventoryScale(value.expectedScale)
}
