/** Shared, runtime-checked primitives for inventory contracts. No floating-point stock arithmetic. */
export const INVENTORY_INT64_MAX = 9_223_372_036_854_775_807n
export const INVENTORY_INT64_MIN = -9_223_372_036_854_775_808n
export const INVENTORY_MAX_QUANTITY_SCALE = 18

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SIGNED_PATTERN = /^(?:0|[1-9][0-9]{0,18}|-[1-9][0-9]{0,18})$/
const UNSIGNED_PATTERN = /^(?:0|[1-9][0-9]{0,18})$/
const EVENT_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:\/-]{0,159}$/
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{0,63}$/
const CONTROL_PATTERN = /[\u0000-\u001f\u007f-\u009f]/
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/

export type InventorySignedInt64 = string
export type InventoryUnsignedInt64 = string

export interface InventoryBranchScope {
  readonly legalEntityId: string
  readonly branchId: string
}

export interface InventoryWarehouseScope extends InventoryBranchScope {
  readonly warehouseId: string
}

export interface InventoryStockIdentity extends InventoryWarehouseScope {
  readonly productId: string
  readonly productVariantId: string
  readonly unitId: string
  readonly storageLocationId?: string | null
  readonly storageBinId?: string | null
  readonly lotId?: string | null
  readonly serialNumberId?: string | null
}

export interface InventoryPage {
  readonly page: number
  readonly pageSize: number
}

export interface InventoryPagedResult<T> {
  readonly items: readonly T[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
  readonly totalPages: number
}

export function isInventoryRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

export function hasOnlyInventoryKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key))
}

export function hasExactInventoryKeys(value: Record<string, unknown>, required: readonly string[]): boolean {
  return Object.keys(value).length === required.length &&
    required.every((key) => Object.hasOwn(value, key))
}

export function isInventoryUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

export function isInventoryNullableUuid(value: unknown): value is string | null {
  return value === null || isInventoryUuid(value)
}

export function isInventorySignedInt64(value: unknown): value is InventorySignedInt64 {
  if (typeof value !== 'string' || !SIGNED_PATTERN.test(value)) return false
  const numeric = BigInt(value)
  return numeric >= INVENTORY_INT64_MIN && numeric <= INVENTORY_INT64_MAX
}

export function isInventoryUnsignedInt64(value: unknown): value is InventoryUnsignedInt64 {
  return typeof value === 'string' && UNSIGNED_PATTERN.test(value) &&
    BigInt(value) <= INVENTORY_INT64_MAX
}

export function isInventoryPositiveInt64(value: unknown): value is InventoryUnsignedInt64 {
  return isInventoryUnsignedInt64(value) && value !== '0'
}

export function isInventoryInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

export function isInventoryScale(value: unknown): value is number {
  return isInventoryInteger(value, 0, INVENTORY_MAX_QUANTITY_SCALE)
}

export function isInventoryVersion(value: unknown): value is number {
  return isInventoryInteger(value, 1, 2_147_483_647)
}

export function isInventoryText(value: unknown, maxLength: number, required = false): value is string {
  return typeof value === 'string' && value.length <= maxLength &&
    !CONTROL_PATTERN.test(value) && (!required || value.trim().length > 0)
}

export function isInventoryNullableText(value: unknown, maxLength: number): value is string | null {
  return value === null || isInventoryText(value, maxLength)
}

export function isInventoryEventKey(value: unknown): value is string {
  return typeof value === 'string' && EVENT_KEY_PATTERN.test(value)
}

export function isInventoryCode(value: unknown): value is string {
  return typeof value === 'string' && CODE_PATTERN.test(value)
}

export function isInventoryOneOf<const T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === 'string' && options.includes(value as T)
}

/** RFC3339 with explicit timezone, correct calendar day and valid UTC offset. */
export function isInventoryTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = ISO_DATE_PATTERN.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6])
  if (year < 1 || month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return false
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  if (day < 1 || day > days[month - 1]) return false
  const zone = match[8]
  if (zone !== 'Z') {
    const zoneHour = Number(zone.slice(1, 3))
    const zoneMinute = Number(zone.slice(4, 6))
    if (zoneHour > 14 || zoneMinute > 59 || (zoneHour === 14 && zoneMinute !== 0)) return false
  }
  return Number.isFinite(Date.parse(value))
}

export function isInventoryPage(value: unknown): value is InventoryPage {
  return isInventoryRecord(value) &&
    isInventoryInteger(value.page, 1, 1_000_000) &&
    isInventoryInteger(value.pageSize, 1, 100)
}

export function isInventoryOptional(
  value: Record<string, unknown>, key: string, validator: (candidate: unknown) => boolean
): boolean {
  return !Object.hasOwn(value, key) || validator(value[key])
}

export function isInventoryBranchScope(value: unknown): value is InventoryBranchScope {
  return isInventoryRecord(value) &&
    isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId)
}

export function isInventoryWarehouseScope(value: unknown): value is InventoryWarehouseScope {
  return isInventoryBranchScope(value) && isInventoryRecord(value) &&
    isInventoryUuid(value.warehouseId)
}

export function isInventoryStockIdentity(value: unknown): value is InventoryStockIdentity {
  if (!isInventoryWarehouseScope(value) || !isInventoryRecord(value)) return false
  return isInventoryUuid(value.productId) &&
    isInventoryUuid(value.productVariantId) && isInventoryUuid(value.unitId) &&
    isInventoryOptional(value, 'storageLocationId', isInventoryNullableUuid) &&
    isInventoryOptional(value, 'storageBinId', isInventoryNullableUuid) &&
    isInventoryOptional(value, 'lotId', isInventoryNullableUuid) &&
    isInventoryOptional(value, 'serialNumberId', isInventoryNullableUuid) &&
    (!(typeof value.storageBinId === 'string') || isInventoryUuid(value.storageLocationId))
}

export function isInventoryRational(value: unknown): value is {
  readonly numerator: string
  readonly denominator: string
} {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, ['numerator', 'denominator']) &&
    isInventoryPositiveInt64(value.numerator) && isInventoryPositiveInt64(value.denominator)
}

/** Returns null if conversion would round, result would overflow int64, or an operand is invalid. */
export function convertInventoryQuantityExact(input: {
  readonly quantityScaled: string
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly numerator: string
  readonly denominator: string
}): string | null {
  if (!isInventorySignedInt64(input.quantityScaled) || !isInventoryScale(input.quantityScale) ||
    !isInventoryScale(input.baseQuantityScale) ||
    !isInventoryPositiveInt64(input.numerator) || !isInventoryPositiveInt64(input.denominator)) return null
  const top = BigInt(input.quantityScaled) * BigInt(input.numerator) *
    10n ** BigInt(input.baseQuantityScale)
  const bottom = BigInt(input.denominator) * 10n ** BigInt(input.quantityScale)
  if (top % bottom !== 0n) return null
  const converted = top / bottom
  return converted >= INVENTORY_INT64_MIN && converted <= INVENTORY_INT64_MAX
    ? converted.toString() : null
}
