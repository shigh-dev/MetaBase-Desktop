// src/shared/contracts/sales/sales-order-options.ts
import { hasOnlyInventoryKeys, isInventoryRecord, isInventoryUuid, isInventoryText,
  isInventoryPage, isInventoryOptional, isInventoryScale, isInventoryPositiveInt64,
  isInventoryBranchScope, isSalesCurrency, convertInventoryQuantityExact, INVENTORY_INT64_MAX } from './sales-validation'
import { isInventoryUnsignedInt64 } from '../inventory-validation'
import { normalizeMoneyDigits } from '../money-input'
import type { InventoryBranchScope, InventoryPagedResult } from '../inventory-validation'
import { isInvoicePriceTarget, type InvoicePriceTarget } from '../invoice-line-selection'
import { isSalesOrderLineDraft } from './sales-orders'
import type { SalesOrderLineDraft } from './sales-orders'
import type { SalesCurrency } from './sales-validation'

export const SALES_RESOURCE_KINDS = ['WAREHOUSE', 'PRODUCT', 'CURRENCY', 'PRICE_LIST'] as const
export type SalesResourceKind = (typeof SALES_RESOURCE_KINDS)[number]

export interface SalesResourceRequest extends InventoryBranchScope {
  readonly kind: SalesResourceKind
  readonly page: number
  readonly pageSize: number
  readonly search: string
  readonly selectedId?: string
  readonly selectedCode?: string
  readonly priceListId?: string
  readonly warehouseId?: string
  readonly priceTarget?: InvoicePriceTarget
}
export interface SalesResourceOption extends InventoryBranchScope {
  readonly id: string
  readonly tenantId: string
  readonly kind: SalesResourceKind
  readonly code: string
  readonly name: string
  readonly productId: string | null
  readonly minorUnits: number | null
  readonly currencyCode?: SalesCurrency
}
export type SalesResourceResult = InventoryPagedResult<SalesResourceOption>
export interface SalesUnitsRequest extends InventoryBranchScope {
  readonly productId: string
  readonly productVariantId: string
  readonly priceListId?: string
  readonly warehouseId?: string
}
export interface SalesUnitOption {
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
export interface SalesUnitsResult extends SalesUnitsRequest {
  readonly tenantId: string
  readonly items: readonly SalesUnitOption[]
}
export function isSalesResourceRequest(value: unknown): value is SalesResourceRequest {
  return isInventoryRecord(value) &&
    hasOnlyInventoryKeys(value, ['legalEntityId','branchId','kind','page','pageSize','search','selectedId','selectedCode','priceTarget','priceListId','warehouseId']) &&
    SALES_RESOURCE_KINDS.some(kind => kind === value.kind) && isInventoryBranchScope(value) &&
    isInventoryText(value.search, 120) && isInventoryOptional(value, 'selectedId', isInventoryUuid) &&
    isInventoryOptional(value, 'selectedCode', isSalesCurrency) &&
    (!Object.hasOwn(value, 'selectedCode') || (value.kind === 'CURRENCY' && !Object.hasOwn(value, 'selectedId'))) &&
    (!Object.hasOwn(value, 'selectedId') || value.kind !== 'CURRENCY') &&
    (!(Object.hasOwn(value, 'selectedId') || Object.hasOwn(value, 'selectedCode')) || (value.page === 1 && value.search === '')) &&
    isInventoryOptional(value, 'priceTarget', isInvoicePriceTarget) &&
    (!Object.hasOwn(value,'priceTarget') || ((value.kind==='PRICE_LIST' || value.kind==='WAREHOUSE') && isInvoicePriceTarget(value.priceTarget) && isInventoryUuid(value.priceTarget.productVariantId))) &&
    (value.kind === 'PRODUCT' ? ((isInventoryUuid(value.priceListId) && isInventoryUuid(value.warehouseId)) ||
      (!Object.hasOwn(value,'priceListId') && !Object.hasOwn(value,'warehouseId'))) :
      !Object.hasOwn(value,'priceListId') && !Object.hasOwn(value,'warehouseId')) &&
    isInventoryPage(value) && value.pageSize <= 25
}
export function isMatchingSalesResource(value: unknown, request: SalesResourceRequest, tenantId: string): value is SalesResourceOption {
  return isInventoryRecord(value) &&
    hasOnlyInventoryKeys(value, ['id', 'tenantId', 'legalEntityId', 'branchId', 'kind', 'code', 'name', 'productId', 'minorUnits', 'currencyCode']) &&
    value.tenantId === tenantId && value.legalEntityId === request.legalEntityId &&
    value.branchId === request.branchId && value.kind === request.kind && isInventoryUuid(value.id) &&
    (!request.selectedId || request.selectedId === value.id) && (!request.selectedCode || request.selectedCode === value.code) &&
    isInventoryText(value.name, 600, true) && isInventoryText(value.code, 64, true) &&
    (request.kind === 'PRODUCT' ? isInventoryUuid(value.productId) : value.productId === null) &&
    (request.kind === 'PRICE_LIST' ? isSalesCurrency(value.currencyCode) : !Object.hasOwn(value, 'currencyCode')) &&
    (request.kind === 'CURRENCY' || request.kind === 'PRICE_LIST'
      ? (request.kind !== 'CURRENCY' || isSalesCurrency(value.code)) && typeof value.minorUnits === 'number' &&
        Number.isInteger(value.minorUnits) && value.minorUnits >= 0 && value.minorUnits <= 6
      : value.minorUnits === null)
}
export function isSalesResourceResult(value: unknown, request: SalesResourceRequest, tenantId: string): value is SalesResourceResult {
  return isInventoryRecord(value) &&
    hasOnlyInventoryKeys(value, ['page', 'pageSize', 'total', 'totalPages', 'items']) &&
    value.page === request.page && value.pageSize === request.pageSize &&
    typeof value.total === 'number' && Number.isSafeInteger(value.total) && value.total >= 0 &&
    value.totalPages === Math.ceil(value.total / request.pageSize) &&
    (!(request.selectedId || request.selectedCode) || value.total <= 1) &&
    Array.isArray(value.items) && value.items.length === Math.min(request.pageSize, Math.max(0, value.total - (request.page - 1) * request.pageSize)) &&
    value.items.every(row => isMatchingSalesResource(row, request, tenantId)) &&
    new Set(value.items.map(row => row.id)).size === value.items.length
}
export function isSalesUnitsRequest(value: unknown): value is SalesUnitsRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, ['legalEntityId','branchId','productId','productVariantId','priceListId','warehouseId']) &&
    isInventoryBranchScope(value) && isInventoryUuid(value.productId) && isInventoryUuid(value.productVariantId) && ((isInventoryUuid(value.priceListId) && isInventoryUuid(value.warehouseId)) || (!Object.hasOwn(value,'priceListId') && !Object.hasOwn(value,'warehouseId')))
}
export function isSalesUnitOption(value: unknown): value is SalesUnitOption {
  return isInventoryRecord(value) && isInventoryUuid(value.id) && isInventoryText(value.code,64,true) &&
    isInventoryText(value.name,300,true) && isInventoryScale(value.quantityScale) && isInventoryScale(value.baseQuantityScale) &&
    isInventoryPositiveInt64(value.numerator) && isInventoryPositiveInt64(value.denominator) &&
    typeof value.fractional === 'boolean' && typeof value.preferred === 'boolean' &&
    (value.step === null || isInventoryPositiveInt64(value.step)) &&
    (value.minimum === null || isInventoryUnsignedInt64(value.minimum)) &&
    (value.maximum === null || isInventoryPositiveInt64(value.maximum)) &&
    (value.minimum === null || value.maximum === null || BigInt(value.minimum) <= BigInt(value.maximum))
}
export function isMatchingSalesUnits(value: unknown, request: SalesUnitsRequest, tenantId: string): value is SalesUnitsResult {
  return isInventoryRecord(value) && value.tenantId === tenantId && value.legalEntityId === request.legalEntityId &&
    value.branchId === request.branchId && value.productId === request.productId && value.productVariantId === request.productVariantId && value.priceListId === request.priceListId && value.warehouseId === request.warehouseId &&
    Array.isArray(value.items) && value.items.length <= 100 && value.items.every(isSalesUnitOption) &&
    new Set(value.items.map(row => row.id)).size === value.items.length
}
export function parseSalesQuantity(value: string, scale: number): string | null {
  if (typeof value !== 'string' || value.length > 48 || !isInventoryScale(scale)) return null
  const text = normalizeMoneyDigits(value.trim()).replace(/٫/g,'.')
  if (!/^\d{1,19}(?:\.\d{1,18})?$/.test(text)) return null
  const [whole, fraction = ''] = text.split('.')
  if (fraction.length > scale) return null
  const quantity = BigInt(whole) * 10n ** BigInt(scale) + BigInt(fraction.padEnd(scale,'0') || '0')
  return quantity > 0n && quantity <= INVENTORY_INT64_MAX ? quantity.toString() : null
}
export function validSalesUnitQuantity(value: string, unit: SalesUnitOption): boolean {
  if (!isInventoryPositiveInt64(value)) return false
  const quantity = BigInt(value)
  return (unit.fractional || quantity % 10n ** BigInt(unit.quantityScale) === 0n) &&
    (unit.step === null || quantity % BigInt(unit.step) === 0n) &&
    (unit.minimum === null || quantity >= BigInt(unit.minimum)) &&
    (unit.maximum === null || quantity <= BigInt(unit.maximum)) &&
    convertInventoryQuantityExact({quantityScaled: value, quantityScale: unit.quantityScale,
      baseQuantityScale: unit.baseQuantityScale, numerator: unit.numerator, denominator: unit.denominator}) !== null
}

export interface SalesLineQuoteRequest extends InventoryBranchScope {
  readonly line: SalesOrderLineDraft
}
export interface SalesLineQuoteResult extends InventoryBranchScope {
  readonly tenantId: string
  readonly line: SalesOrderLineDraft
  readonly currencyCode: SalesCurrency
  readonly minorUnits: number
  readonly unitPriceScaled: string
  readonly unitPriceScale: number
  readonly grossAmountMinor: string
  readonly priceListId: string | null
  readonly priceListItemId: string | null
  readonly fxRateReference: string | null
}
export function isSalesLineQuoteRequest(value: unknown): value is SalesLineQuoteRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value,['legalEntityId','branchId','line']) &&
    isInventoryBranchScope(value) && isSalesOrderLineDraft(value.line)
}
export function isMatchingSalesLineQuote(value: unknown, request: SalesLineQuoteRequest, tenantId: string): value is SalesLineQuoteResult {
  if (!isInventoryRecord(value) ||
    !hasOnlyInventoryKeys(value, ['tenantId', 'legalEntityId', 'branchId', 'line', 'currencyCode', 'minorUnits', 'unitPriceScaled', 'unitPriceScale', 'grossAmountMinor', 'priceListId', 'priceListItemId','fxRateReference']) ||
    value.tenantId !== tenantId || value.legalEntityId !== request.legalEntityId ||
    value.branchId !== request.branchId || !isSalesOrderLineDraft(value.line) || value.currencyCode !== request.line.currencyCode ||
    typeof value.minorUnits !== 'number' || !Number.isInteger(value.minorUnits) || value.minorUnits < 0 || value.minorUnits > 6 ||
    !isInventoryPositiveInt64(value.unitPriceScaled) || !isInventoryScale(value.unitPriceScale) ||
    !isInventoryUnsignedInt64(value.grossAmountMinor) ||
    (request.line.manualPrice ? (value.priceListId!==null || value.priceListItemId!==null || value.unitPriceScaled!==request.line.manualPrice.unitPriceScaled || value.unitPriceScale!==request.line.manualPrice.unitPriceScale) : (!isInventoryUuid(value.priceListId) || !isInventoryUuid(value.priceListItemId))) || !(value.fxRateReference===null||isInventoryUuid(value.fxRateReference)) ||
    (request.line.priceListId != null && value.priceListId !== request.line.priceListId)) return false
  const a = value.line, b = request.line
  return a.lineKey === b.lineKey && a.productId === b.productId && a.productVariantId === b.productVariantId &&
    a.unitId === b.unitId && a.currencyCode === b.currencyCode && a.orderedQuantityScaled === b.orderedQuantityScaled &&
    a.quantityScale === b.quantityScale && a.baseQuantityScale === b.baseQuantityScale && a.conversionNumerator === b.conversionNumerator &&
    a.conversionDenominator === b.conversionDenominator && (a.priceListId ?? null) === (b.priceListId ?? null) && a.warehouseId === b.warehouseId && a.manualPrice?.unitPriceScaled === b.manualPrice?.unitPriceScaled && a.manualPrice?.unitPriceScale === b.manualPrice?.unitPriceScale
}
