// src/shared/contracts/inventory-count-entry.ts
import {
  isInventoryInteger,
  isInventoryRecord,
  isInventoryScale,
  isInventorySignedInt64,
  isInventoryUnsignedInt64,
  isInventoryUuid,
  isInventoryVersion,
  isInventoryText
} from './inventory-validation'

import { isCurrencyCode } from './money'
import { isOpeningFx, isOpeningScale, type OpeningFx } from './inventory-opening-fx'
import { normalizeMoneyDigits } from './money-input'

import {
  STOCK_COUNT_LINE_STATUSES
} from './stock-adjustments-counts'

import type {
  StockCountLineRecord,
  StockCountRecord
} from './stock-adjustments-counts'

export interface CountDisplayLine extends StockCountLineRecord {
  readonly openingFx: OpeningFx | null
  readonly openingCostScale: number | null
  readonly openingUnitCostMinor: string | null
  readonly openingCostCurrencyCode: string | null
  readonly productName: string
  readonly productCode: string
  readonly variantLabel: string | null
  readonly unitName: string
  readonly unitCode: string
  readonly locationLabel: string | null
  readonly binLabel: string | null
  readonly lotLabel: string | null
  readonly serialLabel: string | null
}

export function parseCountQuantity(
  value: string,
  scale: number
): string | null {
  if (
    !isInventoryText(value, 48, true) ||
    !isInventoryScale(scale)
  ) return null

  const text = normalizeMoneyDigits(
    value.trim()
  ).replace(/٫/g, '.')

  if (!/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(text)) {
    return null
  }

  const [whole, fraction = ''] = text.split('.')

  if (fraction.length > scale) {
    return null
  }

  const scaled = (
    BigInt(whole) * 10n ** BigInt(scale) +
    BigInt(fraction.padEnd(scale, '0') || '0')
  ).toString()

  return isInventoryUnsignedInt64(scaled)
    ? scaled
    : null
}

export function isMatchingCountLine(
  value: unknown,
  count: StockCountRecord
): value is CountDisplayLine {
  if (
    !isInventoryRecord(value) ||
    !isInventoryUuid(value.id) ||
    value.stockCountId !== count.id ||
    value.tenantId !== count.tenantId ||
    value.legalEntityId !== count.legalEntityId ||
    value.branchId !== count.branchId ||
    value.warehouseId !== count.warehouseId ||
    !isInventoryUuid(value.productId) ||
    !isInventoryUuid(value.productVariantId) ||
    !isInventoryUuid(value.unitId) ||
    !isInventoryVersion(value.version) ||
    !isInventoryInteger(
      value.lineNumber,
      1,
      2147483647
    ) ||
    !isInventoryInteger(
      value.countAttemptNumber,
      0,
      2147483647
    ) ||
    !isInventoryScale(value.quantityScale) ||
    !isInventoryScale(value.baseQuantityScale) ||
    typeof value.requiresReview !== 'boolean' ||
    !STOCK_COUNT_LINE_STATUSES.some(
      status => status === value.status
    ) ||
    ((value.openingUnitCostMinor !== null || value.openingCostCurrencyCode !== null) &&
      (!isInventoryUnsignedInt64(value.openingUnitCostMinor) || value.openingUnitCostMinor === '0' ||
        !isCurrencyCode(value.openingCostCurrencyCode) || !isOpeningScale(value.openingCostScale))) ||
    (value.openingFx !== null && (!isOpeningFx(value.openingFx) || value.openingFx.sourceScale !== value.openingCostScale || value.openingCostCurrencyCode === null)) ||
    !isInventoryText(value.productName, 300, true) ||
    !isInventoryText(value.productCode, 64, true) ||
    !isInventoryText(value.unitName, 300, true) ||
    !isInventoryText(value.unitCode, 64, true)
  ) return false

  for (const field of [
    'variantLabel',
    'locationLabel',
    'binLabel',
    'lotLabel',
    'serialLabel'
  ] as const) {
    if (
      value[field] !== null &&
      !isInventoryText(value[field], 300, true)
    ) return false
  }

  for (const field of [
    'expectedQuantityScaled',
    'countedQuantityScaled',
    'expectedBaseQuantityScaled',
    'countedBaseQuantityScaled'
  ] as const) {
    if (
      value[field] !== null &&
      !isInventoryUnsignedInt64(value[field])
    ) return false
  }

  for (const field of [
    'varianceQuantityScaled',
    'varianceBaseQuantityScaled'
  ] as const) {
    if (
      value[field] !== null &&
      !isInventorySignedInt64(value[field])
    ) return false
  }

  const blind =
    count.isBlindCount &&
    !['SUBMITTED', 'APPROVED', 'POSTED'].includes(
      count.status
    )

  if (
    blind &&
    (
      value.expectedQuantityScaled !== null ||
      value.varianceQuantityScaled !== null ||
      value.expectedBaseQuantityScaled !== null ||
      value.varianceBaseQuantityScaled !== null
    )
  ) return false

  return true
}