export type WarehouseJsonValue =
  | null
  | boolean
  | number
  | string
  | readonly WarehouseJsonValue[]
  | { readonly [key: string]: WarehouseJsonValue }

export const WAREHOUSE_INT64_MAX = 9_223_372_036_854_775_807n
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const CODE_PATTERN = /^[A-Z][A-Z0-9_-]{1,39}$/
const COUNTRY_PATTERN = /^[A-Z]{2}$/
const DECIMAL_PATTERN = /^(?:0|[1-9][0-9]{0,18})$/
const CONTROL_PATTERN = /[\u0000-\u001f\u007f-\u009f]/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function isWarehouseRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

export function hasOnlyWarehouseKeys(
  value: Record<string, unknown>,
  allowed: readonly string[]
): boolean {
  return Object.keys(value).every((key) => allowed.includes(key))
}

export function hasExactWarehouseKeys(
  value: Record<string, unknown>,
  expected: readonly string[]
): boolean {
  return Object.keys(value).length === expected.length &&
    expected.every((key) => Object.hasOwn(value, key))
}

export function isWarehouseUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

export function isWarehouseCode(value: unknown): value is string {
  return typeof value === 'string' && CODE_PATTERN.test(value)
}

export function isWarehouseString(value: unknown, max: number, required = false): value is string {
  return typeof value === 'string' && value.length <= max &&
    !CONTROL_PATTERN.test(value) && (!required || value.trim().length > 0)
}

export function isWarehouseNullableString(
  value: unknown, max: number, required = false
): value is string | null {
  return value === null || isWarehouseString(value, max, required)
}

export function isWarehouseOneOf<const T extends string>(
  value: unknown,
  candidates: readonly T[]
): value is T {
  return typeof value === 'string' && candidates.some((candidate) => candidate === value)
}

export function isWarehouseInteger(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) &&
    value >= minimum && value <= maximum
}

export function isWarehouseVersion(value: unknown): value is number {
  return isWarehouseInteger(value, 1, 2_147_483_647)
}

export function isWarehouseDecimal64(value: unknown): value is string {
  if (typeof value !== 'string' || !DECIMAL_PATTERN.test(value)) return false
  return BigInt(value) <= WAREHOUSE_INT64_MAX
}

export function isWarehouseNullableDecimal64(value: unknown): value is string | null {
  return value === null || isWarehouseDecimal64(value)
}

export function isWarehouseCountry(value: unknown): value is string {
  return typeof value === 'string' && COUNTRY_PATTERN.test(value)
}

export function isWarehouseEmail(value: unknown): value is string {
  return isWarehouseString(value, 254, true) && EMAIL_PATTERN.test(value)
}

export function isWarehousePagination(value: Record<string, unknown>): boolean {
  return isWarehouseInteger(value.page, 1, 1_000_000) &&
    isWarehouseInteger(value.pageSize, 1, 100)
}

export function isWarehouseOptionalField(
  value: Record<string, unknown>,
  key: string,
  validate: (item: unknown) => boolean
): boolean {
  return !Object.hasOwn(value, key) || validate(value[key])
}

export type WarehouseFieldValidator = (value: unknown) => boolean

export function validateWarehouseFields(
  value: Record<string, unknown>,
  validators: Readonly<Record<string, WarehouseFieldValidator>>,
  requireNonempty: boolean
): boolean {
  const keys = Object.keys(value)
  return (!requireNonempty || keys.length > 0) && keys.every((key) =>
    Object.hasOwn(validators, key) && validators[key](value[key])
  )
}

export function isWarehouseJson(value: unknown): value is WarehouseJsonValue {
  let visited = 0
  const check = (current: unknown, depth: number): boolean => {
    visited += 1
    if (visited > 512 || depth > 6) return false
    if (current === null || typeof current === 'boolean') return true
    if (typeof current === 'string') return current.length <= 2_048
    if (typeof current === 'number') return Number.isFinite(current)
    if (Array.isArray(current)) {
      return current.length <= 64 &&
        current.every((entry: unknown) => check(entry, depth + 1))
    }
    if (!isWarehouseRecord(current)) return false
    const keys = Object.keys(current)
    return keys.length <= 64 && keys.every((key) =>
      key.length <= 120 && !CONTROL_PATTERN.test(key) &&
      key !== '__proto__' && key !== 'constructor' && key !== 'prototype' &&
      check(current[key], depth + 1)
    )
  }
  if (!check(value, 0)) return false
  try {
    return JSON.stringify(value).length <= 8_192
  } catch {
    return false
  }
}

export function isWarehouseNullableJsonObject(
  value: unknown
): value is { readonly [key: string]: WarehouseJsonValue } | null {
  return value === null || (isWarehouseRecord(value) && isWarehouseJson(value))
}

export const WAREHOUSE_FIELD_VALIDATORS = {
  code: isWarehouseCode,
  name: (v: unknown) => isWarehouseString(v, 160, true),
  description: (v: unknown) => isWarehouseNullableString(v, 2_000),
  sortOrder: (v: unknown) => isWarehouseInteger(v, -1_000_000, 1_000_000),
  flag: (v: unknown) => typeof v === 'boolean',
  capacity: isWarehouseNullableDecimal64,
  capacityPallets: (v: unknown) => v === null || isWarehouseInteger(v, 0, 2_147_483_647),
  nullableLabel: (v: unknown) => isWarehouseNullableString(v, 120),
  nullableDescription: (v: unknown) => isWarehouseNullableString(v, 500),
  nullableCode: (v: unknown) => v === null || isWarehouseCode(v),
  json: isWarehouseNullableJsonObject
} as const
