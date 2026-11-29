// src/shared/contracts/purchase-order-options.ts
import {
  hasOnlyInventoryKeys, isInventoryRecord, isInventoryUuid,
  isInventoryText, isInventoryPage, isInventoryOptional, isInventoryScale,
  isInventoryPositiveInt64, isPurchaseNonnegativeInt64, isPurchaseBranchScope,
  isPurchaseCurrency, convertInventoryQuantityExact
} from './purchasing-validation'
import { INVENTORY_INT64_MAX } from './inventory-validation'
import { normalizeMoneyDigits } from './money-input'
import type { InventoryBranchScope, InventoryPagedResult } from './inventory-validation'

export const PURCHASE_RESOURCE_KINDS = ['SUPPLIER', 'WAREHOUSE', 'PRODUCT', 'CURRENCY'] as const
export type PurchaseResourceKind = (typeof PURCHASE_RESOURCE_KINDS)[number]

export interface PurchaseResourceRequest extends InventoryBranchScope {
  readonly kind: PurchaseResourceKind
  readonly page: number
  readonly pageSize: number
  readonly search: string
  readonly selectedId?: string
  readonly selectedCode?: string
  readonly baseOnly?: true
}

export interface PurchaseResourceOption extends InventoryBranchScope {
  readonly id: string
  readonly tenantId: string
  readonly kind: PurchaseResourceKind
  readonly code: string
  readonly name: string
  readonly productId: string | null
  readonly productVariantId: string | null
  readonly minorUnits: number | null
}

export type PurchaseResourceResult = InventoryPagedResult<PurchaseResourceOption>

export interface PurchaseUnitsRequest extends InventoryBranchScope {
  readonly productId: string
  readonly productVariantId: string | null
}

export interface PurchaseUnitOption {
  readonly id: string
  readonly code: string
  readonly name: string
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly numerator: string
  readonly denominator: string
  readonly fractional: boolean
  readonly step: string | null
  readonly minimum: string | null
  readonly maximum: string | null
  readonly preferred: boolean
}

export interface PurchaseUnitsResult extends PurchaseUnitsRequest {
  readonly tenantId: string
  readonly items: readonly PurchaseUnitOption[]
}

export function isPurchaseResourceRequest(value: unknown): value is PurchaseResourceRequest {
  return isInventoryRecord(value) &&
    hasOnlyInventoryKeys(value, ['legalEntityId', 'branchId', 'kind', 'page', 'pageSize', 'search', 'selectedId', 'selectedCode', 'baseOnly']) &&
    PURCHASE_RESOURCE_KINDS.some(kind => kind === value.kind) &&
    isInventoryText(value.search, 120) &&
    isInventoryOptional(value, 'selectedId', isInventoryUuid) &&
    isInventoryOptional(value, 'selectedCode', isPurchaseCurrency) &&
    isInventoryOptional(value, 'baseOnly', v => v === true) &&
    (!Object.hasOwn(value, 'selectedCode') || (value.kind === 'CURRENCY' && !Object.hasOwn(value, 'selectedId'))) &&
    (!Object.hasOwn(value, 'baseOnly') || value.kind === 'CURRENCY') &&
    (!(Object.hasOwn(value, 'selectedId') || Object.hasOwn(value, 'selectedCode')) || (value.page === 1 && value.search === '')) &&
    isInventoryPage(value) && value.pageSize <= 25 && isPurchaseBranchScope(value)
}

export function isMatchingPurchaseResource(
  value: unknown, request: PurchaseResourceRequest, tenantId: string
): value is PurchaseResourceOption {
  return isInventoryRecord(value) &&
    value.tenantId === tenantId && value.legalEntityId === request.legalEntityId &&
    value.branchId === request.branchId && value.kind === request.kind &&
    isInventoryUuid(value.id) && (!request.selectedId || request.selectedId === value.id) &&
    (!request.selectedCode || request.selectedCode === value.code) &&
    isInventoryText(value.name, 600, true) && isInventoryText(value.code, 64, true) &&
    (request.kind === 'PRODUCT' ? isInventoryUuid(value.productId) &&
      (value.productVariantId === null ? value.id === value.productId :
        isInventoryUuid(value.productVariantId) && value.id === value.productVariantId) :
      value.productId === null && value.productVariantId === null) &&
    (request.kind === 'CURRENCY'
      ? isPurchaseCurrency(value.code) && typeof value.minorUnits === 'number' &&
        Number.isInteger(value.minorUnits) && value.minorUnits >= 0 && value.minorUnits <= 6
      : value.minorUnits === null)
}

export function isPurchaseUnitsRequest(value: unknown): value is PurchaseUnitsRequest {
  return isInventoryRecord(value) &&
    hasOnlyInventoryKeys(value, ['legalEntityId', 'branchId', 'productId', 'productVariantId']) &&
    isInventoryUuid(value.productId) && (value.productVariantId === null || isInventoryUuid(value.productVariantId)) &&
    isPurchaseBranchScope(value)
}

export function isPurchaseUnitOption(value: unknown): value is PurchaseUnitOption {
  return isInventoryRecord(value) && isInventoryUuid(value.id) &&
    isInventoryText(value.code, 64, true) && isInventoryText(value.name, 300, true) &&
    isInventoryScale(value.quantityScale) && isInventoryScale(value.baseQuantityScale) &&
    isInventoryPositiveInt64(value.numerator) && isInventoryPositiveInt64(value.denominator) &&
    typeof value.fractional === 'boolean' && typeof value.preferred === 'boolean' &&
    (value.step === null || isInventoryPositiveInt64(value.step)) &&
    (value.minimum === null || isPurchaseNonnegativeInt64(value.minimum)) &&
    (value.maximum === null || isInventoryPositiveInt64(value.maximum)) &&
    (value.minimum === null || value.maximum === null || BigInt(value.minimum) <= BigInt(value.maximum))
}

export function isMatchingPurchaseUnits(
  value: unknown, request: PurchaseUnitsRequest, tenantId: string
): value is PurchaseUnitsResult {
  return isInventoryRecord(value) && value.tenantId === tenantId &&
    value.legalEntityId === request.legalEntityId && value.branchId === request.branchId &&
    value.productId === request.productId && value.productVariantId === request.productVariantId &&
    Array.isArray(value.items) && value.items.length <= 100 && value.items.every(isPurchaseUnitOption) &&
    new Set(value.items.map(row => row.id)).size === value.items.length
}

export function parsePurchaseDecimal(value: string, scale?: number): { scaled: string; scale: number } | null {
  if (typeof value !== 'string' || value.length > 48) return null
  const text = normalizeMoneyDigits(value.trim()).replace(/٫/g, '.')
  if (!/^\d{1,19}(?:\.\d{1,18})?$/.test(text)) return null
  const [whole, fraction = ''] = text.split('.')
  const digits = scale ?? fraction.length
  if (!isInventoryScale(digits) || fraction.length > digits) return null
  const scaled = BigInt(whole) * 10n ** BigInt(digits) + BigInt(fraction.padEnd(digits, '0') || '0')
  return scaled <= INVENTORY_INT64_MAX ? { scaled: scaled.toString(), scale: digits } : null
}

export function validPurchaseUnitQuantity(value: string, unit: PurchaseUnitOption): boolean {
  if (!isInventoryPositiveInt64(value)) return false
  const quantity = BigInt(value)
  return (unit.fractional || quantity % 10n ** BigInt(unit.quantityScale) === 0n) &&
    (unit.step === null || quantity % BigInt(unit.step) === 0n) &&
    (unit.minimum === null || quantity >= BigInt(unit.minimum)) &&
    (unit.maximum === null || quantity <= BigInt(unit.maximum)) &&
    convertInventoryQuantityExact({ quantityScaled: value, quantityScale: unit.quantityScale,
      baseQuantityScale: unit.baseQuantityScale, numerator: unit.numerator,
      denominator: unit.denominator }) !== null
}
