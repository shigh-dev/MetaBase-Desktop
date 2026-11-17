// src/shared/contracts/catalog.ts

export const CATALOG_METHODS = {
  CATEGORIES_LIST: 'catalog.categories.list',
  CATEGORIES_GET: 'catalog.categories.get',
  CATEGORIES_CREATE: 'catalog.categories.create',
  CATEGORIES_UPDATE: 'catalog.categories.update',
  CATEGORIES_STATUS: 'catalog.categories.status',

  BRANDS_LIST: 'catalog.brands.list',
  BRANDS_GET: 'catalog.brands.get',
  BRANDS_CREATE: 'catalog.brands.create',
  BRANDS_UPDATE: 'catalog.brands.update',
  BRANDS_STATUS: 'catalog.brands.status',

  UNITS_LIST: 'catalog.units.list',
  UNITS_GET: 'catalog.units.get',
  UNITS_CREATE: 'catalog.units.create',
  UNITS_UPDATE: 'catalog.units.update',
  UNITS_STATUS: 'catalog.units.status'
} as const

export const CATALOG_PERMISSIONS = {
  VIEW: 'catalog.view',
  CATEGORIES_MANAGE: 'catalog.categories.manage',
  BRANDS_MANAGE: 'catalog.brands.manage',
  UNITS_MANAGE: 'catalog.units.manage'
} as const

export type CatalogRecordStatus =
  | 'ACTIVE'
  | 'INACTIVE'
  | 'ARCHIVED'

export type CatalogListStatus =
  | CatalogRecordStatus
  | 'ALL'

export type CatalogUnitDimension =
  | 'COUNT'
  | 'MASS'
  | 'LENGTH'
  | 'AREA'
  | 'VOLUME'
  | 'TIME'
  | 'OTHER'

export type CatalogUnitSystem =
  | 'METRIC'
  | 'IMPERIAL'
  | 'CUSTOM'

export interface CatalogListRequest {
  page: number
  pageSize: number
  search?: string
  status?: CatalogListStatus
}

export interface CatalogCategoryListRequest
  extends CatalogListRequest {
  parentCategoryId?: string | null
}

export interface CatalogUnitListRequest
  extends CatalogListRequest {
  dimension?: CatalogUnitDimension
  system?: CatalogUnitSystem
}

export interface CatalogIdRequest {
  id: string
}

export interface CatalogStatusRequest {
  id: string
  version: number
  status: CatalogRecordStatus
}

export interface CatalogCategoryValues {
  code: string
  name: string
  slug: string | null
  description: string | null
  parentCategoryId: string | null
  sortOrder: number
  isFeatured: boolean
  iconKey: string | null
}

export interface CatalogCategoryCreateRequest
  extends CatalogCategoryValues {}

export interface CatalogCategoryUpdateRequest
  extends CatalogCategoryValues {
  id: string
  version: number
}

export interface CatalogBrandValues {
  code: string
  name: string
  slug: string | null
  description: string | null
  manufacturerName: string | null
  websiteUrl: string | null
  countryCode: string | null
  sortOrder: number
  isFeatured: boolean
}

export interface CatalogBrandCreateRequest
  extends CatalogBrandValues {}

export interface CatalogBrandUpdateRequest
  extends CatalogBrandValues {
  id: string
  version: number
}

export interface CatalogUnitValues {
  code: string
  name: string
  pluralName: string | null
  shortName: string | null
  symbol: string | null
  description: string | null
  dimension: CatalogUnitDimension
  system: CatalogUnitSystem
  allowsFractionalQuantity: boolean
  quantityScale: number
  sortOrder: number
}

export interface CatalogUnitCreateRequest
  extends CatalogUnitValues {}

export interface CatalogUnitUpdateRequest
  extends CatalogUnitValues {
  id: string
  version: number
}

export interface CatalogCategory {
  id: string
  tenantId: string
  parentCategoryId: string | null
  code: string
  name: string
  slug: string | null
  description: string | null
  status: CatalogRecordStatus
  hierarchyPath: string | null
  depth: number
  sortOrder: number
  isFeatured: boolean
  isSystemProtected: boolean
  iconKey: string | null
  childCount: number
  productCount: number
  version: number
  createdAt: string
  updatedAt: string
}

export interface CatalogBrand {
  id: string
  tenantId: string
  code: string
  name: string
  slug: string | null
  description: string | null
  manufacturerName: string | null
  websiteUrl: string | null
  countryCode: string | null
  status: CatalogRecordStatus
  sortOrder: number
  isFeatured: boolean
  isSystemProtected: boolean
  productCount: number
  version: number
  createdAt: string
  updatedAt: string
}

export interface CatalogUnit {
  id: string
  tenantId: string | null
  ownerKey: string
  code: string
  name: string
  pluralName: string | null
  shortName: string | null
  symbol: string | null
  description: string | null
  dimension: CatalogUnitDimension
  system: CatalogUnitSystem
  status: CatalogRecordStatus
  isStandard: boolean
  isSystemProtected: boolean
  isReadOnly: boolean
  allowsFractionalQuantity: boolean
  quantityScale: number
  sortOrder: number
  version: number
  createdAt: string
  updatedAt: string
}

export interface CatalogListResult<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const CODE = /^[A-Z][A-Z0-9_-]{1,39}$/
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const COUNTRY = /^[A-Z]{2}$/

const DIMENSIONS: readonly CatalogUnitDimension[] = [
  'COUNT',
  'MASS',
  'LENGTH',
  'AREA',
  'VOLUME',
  'TIME',
  'OTHER'
]

const SYSTEMS: readonly CatalogUnitSystem[] = [
  'METRIC',
  'IMPERIAL',
  'CUSTOM'
]

const STATUSES: readonly CatalogRecordStatus[] = [
  'ACTIVE',
  'INACTIVE',
  'ARCHIVED'
]

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}

function exactKeys(
  value: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[] = []
): boolean {
  const keys = Object.keys(value)

  return (
    required.every((key) =>
      Object.prototype.hasOwnProperty.call(value, key)
    ) &&
    keys.every((key) =>
      required.includes(key) || optional.includes(key)
    )
  )
}

function isInteger(
  value: unknown,
  minimum: number,
  maximum: number
): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= minimum &&
    value <= maximum
  )
}

function isText(
  value: unknown,
  minimum: number,
  maximum: number
): value is string {
  return (
    typeof value === 'string' &&
    value.length <= maximum &&
    value.trim().length >= minimum &&
    value.trim().length <= maximum &&
    !/[\u0000-\u001f\u007f]/.test(value)
  )
}

function isOptionalText(
  value: unknown,
  maximum: number
): value is string | null {
  return (
    value === null ||
    isText(value, 1, maximum)
  )
}

function isCode(
  value: unknown
): value is string {
  return (
    typeof value === 'string' &&
    CODE.test(value)
  )
}

function isSlug(
  value: unknown
): value is string | null {
  return (
    value === null ||
    (
      typeof value === 'string' &&
      value.length <= 100 &&
      SLUG.test(value)
    )
  )
}

function isId(
  value: unknown
): value is string {
  return (
    typeof value === 'string' &&
    UUID.test(value)
  )
}

function isListStatus(
  value: unknown
): value is CatalogListStatus {
  return (
    value === 'ALL' ||
    STATUSES.includes(value as CatalogRecordStatus)
  )
}

function validBaseList(
  value: Record<string, unknown>,
  optional: readonly string[]
): boolean {
  return (
    exactKeys(
      value,
      ['page', 'pageSize'],
      ['search', 'status', ...optional]
    ) &&
    isInteger(value.page, 1, 1_000_000) &&
    isInteger(value.pageSize, 1, 100) &&
    (
      value.search === undefined ||
      (
        typeof value.search === 'string' &&
        value.search.length <= 100 &&
        !/[\u0000-\u001f\u007f]/.test(value.search)
      )
    ) &&
    (
      value.status === undefined ||
      isListStatus(value.status)
    )
  )
}

export function isCatalogListRequest(
  value: unknown
): value is CatalogListRequest {
  return (
    isRecord(value) &&
    validBaseList(value, [])
  )
}

export function isCatalogCategoryListRequest(
  value: unknown
): value is CatalogCategoryListRequest {
  return (
    isRecord(value) &&
    validBaseList(value, ['parentCategoryId']) &&
    (
      value.parentCategoryId === undefined ||
      value.parentCategoryId === null ||
      isId(value.parentCategoryId)
    )
  )
}

export function isCatalogUnitListRequest(
  value: unknown
): value is CatalogUnitListRequest {
  return (
    isRecord(value) &&
    validBaseList(value, ['dimension', 'system']) &&
    (
      value.dimension === undefined ||
      DIMENSIONS.includes(
        value.dimension as CatalogUnitDimension
      )
    ) &&
    (
      value.system === undefined ||
      SYSTEMS.includes(
        value.system as CatalogUnitSystem
      )
    )
  )
}

export function isCatalogIdRequest(
  value: unknown
): value is CatalogIdRequest {
  return (
    isRecord(value) &&
    exactKeys(value, ['id']) &&
    isId(value.id)
  )
}

export function isCatalogStatusRequest(
  value: unknown
): value is CatalogStatusRequest {
  return (
    isRecord(value) &&
    exactKeys(value, [
      'id',
      'version',
      'status'
    ]) &&
    isId(value.id) &&
    isInteger(value.version, 1, 2_147_483_647) &&
    STATUSES.includes(
      value.status as CatalogRecordStatus
    )
  )
}

const CATEGORY_FIELDS = [
  'code',
  'name',
  'slug',
  'description',
  'parentCategoryId',
  'sortOrder',
  'isFeatured',
  'iconKey'
] as const

function validCategoryValues(
  value: Record<string, unknown>
): boolean {
  return (
    isCode(value.code) &&
    isText(value.name, 2, 160) &&
    isSlug(value.slug) &&
    isOptionalText(value.description, 4000) &&
    (
      value.parentCategoryId === null ||
      isId(value.parentCategoryId)
    ) &&
    isInteger(value.sortOrder, -100_000, 100_000) &&
    typeof value.isFeatured === 'boolean' &&
    isOptionalText(value.iconKey, 80)
  )
}

export function isCatalogCategoryCreateRequest(
  value: unknown
): value is CatalogCategoryCreateRequest {
  return (
    isRecord(value) &&
    exactKeys(value, CATEGORY_FIELDS) &&
    validCategoryValues(value)
  )
}

export function isCatalogCategoryUpdateRequest(
  value: unknown
): value is CatalogCategoryUpdateRequest {
  return (
    isRecord(value) &&
    exactKeys(
      value,
      ['id', 'version', ...CATEGORY_FIELDS]
    ) &&
    isId(value.id) &&
    isInteger(value.version, 1, 2_147_483_647) &&
    validCategoryValues(value)
  )
}

const BRAND_FIELDS = [
  'code',
  'name',
  'slug',
  'description',
  'manufacturerName',
  'websiteUrl',
  'countryCode',
  'sortOrder',
  'isFeatured'
] as const

function validBrandValues(
  value: Record<string, unknown>
): boolean {
  if (
    !isCode(value.code) ||
    !isText(value.name, 2, 160) ||
    !isSlug(value.slug) ||
    !isOptionalText(value.description, 4000) ||
    !isOptionalText(value.manufacturerName, 160) ||
    !isOptionalText(value.countryCode, 2) ||
    !isInteger(value.sortOrder, -100_000, 100_000) ||
    typeof value.isFeatured !== 'boolean'
  ) {
    return false
  }

  if (
    value.countryCode !== null &&
    !COUNTRY.test(value.countryCode as string)
  ) {
    return false
  }

  if (value.websiteUrl === null) {
    return true
  }

  if (
    typeof value.websiteUrl !== 'string' ||
    value.websiteUrl.length > 500
  ) {
    return false
  }

  try {
    const url = new URL(value.websiteUrl)

    return (
      url.protocol === 'https:' &&
      url.hostname.length > 0 &&
      url.username === '' &&
      url.password === ''
    )
  } catch {
    return false
  }
}

export function isCatalogBrandCreateRequest(
  value: unknown
): value is CatalogBrandCreateRequest {
  return (
    isRecord(value) &&
    exactKeys(value, BRAND_FIELDS) &&
    validBrandValues(value)
  )
}

export function isCatalogBrandUpdateRequest(
  value: unknown
): value is CatalogBrandUpdateRequest {
  return (
    isRecord(value) &&
    exactKeys(
      value,
      ['id', 'version', ...BRAND_FIELDS]
    ) &&
    isId(value.id) &&
    isInteger(value.version, 1, 2_147_483_647) &&
    validBrandValues(value)
  )
}

const UNIT_FIELDS = [
  'code',
  'name',
  'pluralName',
  'shortName',
  'symbol',
  'description',
  'dimension',
  'system',
  'allowsFractionalQuantity',
  'quantityScale',
  'sortOrder'
] as const

function validUnitValues(
  value: Record<string, unknown>
): boolean {
  return (
    isCode(value.code) &&
    isText(value.name, 2, 160) &&
    isOptionalText(value.pluralName, 160) &&
    isOptionalText(value.shortName, 40) &&
    isOptionalText(value.symbol, 16) &&
    isOptionalText(value.description, 4000) &&
    DIMENSIONS.includes(
      value.dimension as CatalogUnitDimension
    ) &&
    SYSTEMS.includes(
      value.system as CatalogUnitSystem
    ) &&
    typeof value.allowsFractionalQuantity === 'boolean' &&
    isInteger(value.quantityScale, 0, 12) &&
    isInteger(value.sortOrder, -100_000, 100_000)
  )
}

export function isCatalogUnitCreateRequest(
  value: unknown
): value is CatalogUnitCreateRequest {
  return (
    isRecord(value) &&
    exactKeys(value, UNIT_FIELDS) &&
    validUnitValues(value)
  )
}

export function isCatalogUnitUpdateRequest(
  value: unknown
): value is CatalogUnitUpdateRequest {
  return (
    isRecord(value) &&
    exactKeys(
      value,
      ['id', 'version', ...UNIT_FIELDS]
    ) &&
    isId(value.id) &&
    isInteger(value.version, 1, 2_147_483_647) &&
    validUnitValues(value)
  )
}

export function normalizeCatalogName(
  value: string
): string {
  return value
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('en-US')
}