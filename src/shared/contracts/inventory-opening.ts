// src/shared/contracts/inventory-opening.ts
import {
  hasExactInventoryKeys,
  isInventoryRecord,
  isInventoryWarehouseScope,
  isInventoryUuid,
  isInventoryText,
  isInventoryScale,
  isInventoryPositiveInt64,
  INVENTORY_INT64_MAX
} from './inventory-validation'

import type {
  InventoryWarehouseScope
} from './inventory-validation'

import { normalizeMoneyDigits } from './money-input'
import { isInventoryCountCreateRequest } from './inventory-count-workflow'

import type {
  InventoryCountCreateRequest
} from './inventory-count-workflow'

export interface InventoryOpeningRequest
  extends InventoryWarehouseScope {
  readonly type: 'OPENING'
  readonly productId: string
  readonly quantity: string
  readonly description: string | null
  readonly ownerConfirmed?: true
}

export function openingQuantityText(
  value: string
): string | null {
  if (!isInventoryText(value, 48, true)) return null

  const text = normalizeMoneyDigits(
    value.trim()
  ).replace(/٫/g, '.')

  return /^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(text) &&
    /[1-9]/.test(text)
      ? text
      : null
}

export function parseOpeningQuantity(
  value: string,
  scale: number
): string | null {
  const text = openingQuantityText(value)

  if (
    text === null ||
    !isInventoryScale(scale)
  ) return null

  const [whole, fraction = ''] = text.split('.')

  if (fraction.length > scale) return null

  const amount =
    BigInt(whole) * 10n ** BigInt(scale) +
    BigInt(fraction.padEnd(scale, '0') || '0')

  return amount > 0n &&
    amount <= INVENTORY_INT64_MAX
      ? amount.toString()
      : null
}

export function validOpeningQuantity(
  value: string,
  scale: number,
  fractional: boolean,
  step: bigint | null
): boolean {
  if (
    !isInventoryPositiveInt64(value) ||
    !isInventoryScale(scale)
  ) return false

  const amount = BigInt(value)

  return (
    fractional ||
    amount % (10n ** BigInt(scale)) === 0n
  ) && (
    step === null ||
    (
      step > 0n &&
      amount % step === 0n
    )
  )
}

export function isInventoryOpeningRequest(
  value: unknown
): value is InventoryOpeningRequest {
  if (!isInventoryRecord(value)) return false

  const keys = [
    'legalEntityId',
    'branchId',
    'warehouseId',
    'type',
    'productId',
    'quantity',
    'description'
  ]

  const explicit = Object.hasOwn(
    value,
    'ownerConfirmed'
  )

  return hasExactInventoryKeys(
    value,
    explicit
      ? [...keys, 'ownerConfirmed']
      : keys
  ) &&
    (!explicit || value.ownerConfirmed === true) &&
    isInventoryWarehouseScope(value) &&
    value.type === 'OPENING' &&
    isInventoryUuid(value.productId) &&
    typeof value.quantity === 'string' &&
    openingQuantityText(value.quantity) !== null &&
    (
      value.description === null ||
      isInventoryText(value.description, 500, true)
    )
}

export function isInventoryCountIntakeRequest(
  value: unknown
): value is InventoryCountCreateRequest | InventoryOpeningRequest {
  return isInventoryOpeningRequest(value) ||
    (
      isInventoryCountCreateRequest(value) &&
      value.type !== 'OPENING'
    )
}

export function nextOpeningCode(
  codes: Iterable<string>
): string | null {
  let max = 0n

  for (const code of codes) {
    if (!/^OPN-[0-9]{1,60}$/.test(code)) continue

    const n = BigInt(code.slice(4))

    if (n > max) max = n
  }

  const code =
    `OPN-${(max + 1n).toString().padStart(6, '0')}`

  return code.length <= 64
    ? code
    : null
}