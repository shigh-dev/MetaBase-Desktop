// src/shared/contracts/price-list-registration.ts

import { isCreatePriceListRequest } from './pricing'
import type { PriceListValues } from './pricing'

export const REGISTER_PRICE_LIST = 'pricing.lists.register'

export const SIMPLE_PRICE_LIST_TYPES = [
  'RETAIL',
  'WHOLESALE',
  'PURCHASE_REFERENCE', 'OTHER'
] as const

export type SimplePriceListType =
  (typeof SIMPLE_PRICE_LIST_TYPES)[number]

export interface RegisterPriceListRequest {
  readonly name: string
  readonly description: string | null
  readonly legalEntityId: string | null
  readonly currencyCode: string
  readonly type: SimplePriceListType
  readonly customTypeName?: string | null
  readonly isDefault: boolean
}

export function registrationValues(
  request: RegisterPriceListRequest,
  code: string
): PriceListValues {
  return {
    ...request,
    code,
    customerGroupKey: null,
    contractReference: null,
    taxIncluded: false,
    priority: 0,
    unitPriceScale: 6,
    roundingMode: 'HALF_UP',
    effectiveFrom: null,
    effectiveUntil: null
  }
}

export function isRegisterPriceListRequest(
  value: unknown
): value is RegisterPriceListRequest {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) return false

  const keys = [
    'name',
    'description',
    'legalEntityId',
    'currencyCode',
    'type',
    'isDefault'
  ]

  const row = value as Record<string, unknown>

  if (
    Object.keys(row).length !== keys.length + (Object.hasOwn(row, 'customTypeName') ? 1 : 0) ||
    !keys.every((key) => Object.hasOwn(row, key))
  ) return false

  if (
    !SIMPLE_PRICE_LIST_TYPES.some(
      (type) => type === row.type
    )
  ) return false

  if (row.type === 'OTHER' && (typeof row.customTypeName !== 'string' || !row.customTypeName.trim())) return false

  if (
    typeof row.name !== 'string' ||
    /[\u0000-\u001f\u007f-\u009f]/.test(row.name)
  ) return false

  if (
    typeof row.description === 'string' &&
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(
      row.description
    )
  ) return false

  return isCreatePriceListRequest(
    registrationValues(
      row as unknown as RegisterPriceListRequest,
      'PL-000000'
    )
  )
}

export function nextPriceListCode(
  codes: Iterable<string>
): string | null {
  let highest = 0n

  for (const code of codes) {
    if (!/^PL-[0-9]{1,37}$/.test(code)) {
      continue
    }

    const number = BigInt(code.slice(3))

    if (number > highest) {
      highest = number
    }
  }

  const next =
    `PL-${(highest + 1n).toString().padStart(6, '0')}`

  return next.length <= 40
    ? next
    : null
}