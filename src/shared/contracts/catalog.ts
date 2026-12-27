// src/shared/contracts/catalog.ts

export const CATALOG_METHODS = {
  CATEGORIES_LIST: 'catalog.categories.list',
  CATEGORIES_GET: 'catalog.categories.get',
  CATEGORIES_CREATE: 'catalog.categories.create',
  CATEGORIES_UPDATE: 'catalog.categories.update',
  CATEGORIES_DELETE_PREVIEW: 'catalog.categories.delete-preview',
  CATEGORIES_DELETE: 'catalog.categories.delete',
  CATEGORIES_STATUS: 'catalog.categories.status',

  BRANDS_LIST: 'catalog.brands.list',
  BRANDS_GET: 'catalog.brands.get',
  BRANDS_CREATE: 'catalog.brands.create',
  BRANDS_NEXT_CODE: 'catalog.brands.next-code',
  BRANDS_UPDATE: 'catalog.brands.update',
  BRANDS_STATUS: 'catalog.brands.status',

  UNITS_LIST: 'catalog.units.list',
  UNITS_GET: 'catalog.units.get',
  UNITS_CREATE: 'catalog.units.create',
  UNITS_UPDATE: 'catalog.units.update',
  UNITS_STATUS: 'catalog.units.status',
  UNITS_VISIBILITY: 'catalog.units.visibility',
  UNITS_DELETE: 'catalog.units.delete'
} as const

export const CATALOG_PERMISSIONS = {
  VIEW: 'catalog.view',
  CATEGORIES_MANAGE: 'catalog.categories.manage',
  BRANDS_MANAGE: 'catalog.brands.manage',
  UNITS_MANAGE: 'catalog.units.manage'
} as const

export type CatalogRecordStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED'

export type CatalogListStatus = CatalogRecordStatus | 'ALL'

export type CatalogUnitDimension =
  'COUNT' | 'MASS' | 'LENGTH' | 'AREA' | 'VOLUME' | 'TIME' | 'OTHER'

export type CatalogUnitSystem = 'METRIC' | 'IMPERIAL' | 'CUSTOM'

export interface CatalogListRequest {
  page: number
  pageSize: number
  search?: string
  status?: CatalogListStatus
}

export interface CatalogCategoryListRequest extends CatalogListRequest {
  parentCategoryId?: string | null
}

export interface CatalogUnitListRequest extends CatalogListRequest {
  includeHidden?: boolean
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

export interface CatalogCategoryCreateRequest {
  name: string
  description: string | null
  isFeatured: boolean
}

export interface CatalogCategoryUpdateRequest extends CatalogCategoryCreateRequest {
  id: string
  version: number
}

export interface CatalogCategoryDeleteRequest {
  id: string
  version: number
  confirm: true
  productCount: number
  fingerprint: string
}

export interface CatalogCategoryDeletePreview {
  productCount: number
  fingerprint: string
}

export interface CatalogCategoryDeleteResult {
  id: string
  version: number
  deleted: true
  deletedProductCount: number
}

export type CatalogCategoryStatus = 'ACTIVE' | 'INACTIVE'

export interface CatalogCategoryStatusRequest extends CatalogStatusRequest {
  status: CatalogCategoryStatus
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

export type CatalogBrandCreateRequest = Omit<
  CatalogBrandValues,
  'code' | 'slug' | 'websiteUrl' | 'countryCode' | 'sortOrder'
>

export interface CatalogBrandUpdateRequest extends CatalogBrandCreateRequest {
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

export type CatalogUnitCreateRequest = CatalogUnitValues

export interface CatalogUnitUpdateRequest extends CatalogUnitValues {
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
  descriptionNeedsReview?: boolean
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
  hidden?: boolean
  visibilityVersion?: number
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const CODE = /^[A-Z][A-Z0-9_-]{1,39}$/

const DIMENSIONS: readonly CatalogUnitDimension[] = [
  'COUNT',
  'MASS',
  'LENGTH',
  'AREA',
  'VOLUME',
  'TIME',
  'OTHER'
]

const SYSTEMS: readonly CatalogUnitSystem[] = ['METRIC', 'IMPERIAL', 'CUSTOM']

const STATUSES: readonly CatalogRecordStatus[] = ['ACTIVE', 'INACTIVE', 'ARCHIVED']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function exactKeys(
  value: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[] = []
): boolean {
  return (
    required.every((key) => Object.prototype.hasOwnProperty.call(value, key)) &&
    Object.keys(value).every((key) => required.includes(key) || optional.includes(key))
  )
}

function isInteger(value: unknown, minimum: number, maximum: number): value is number {
  return (
    typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum && value <= maximum
  )
}

function isText(value: unknown, minimum: number, maximum: number): value is string {
  return (
    typeof value === 'string' &&
    value.length <= maximum &&
    value.trim().length >= minimum &&
    value.trim().length <= maximum &&
    !/[\u0000-\u001f\u007f]/.test(value)
  )
}

function isOptionalText(value: unknown, maximum: number): value is string | null {
  return value === null || isText(value, 1, maximum)
}

function isDescription(value: unknown): value is string | null {
  return (
    value === null ||
    (typeof value === 'string' &&
      value.length <= 4000 &&
      value.trim().length > 0 &&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))
  )
}

export function isCatalogCategorySourceDescription(value: unknown): boolean {
  if (typeof value !== 'string') return false
  const text = value.trim()
  return (/^(?:\/\/|\/\*)\s*(?:src[\\/]|prisma[\\/])[^\r\n]*\.(?:tsx?|jsx?|mjs|css|prisma)(?:\s*\*\/)?\s*(?:\r?\n|$)/i.test(text) &&
    /(?:^|\n)\s*(?:import\s|export\s|(?:const|let|function|interface|type|class)\s+\w+|model\s+\w+)/m.test(text)) || (
    /(?:^|\n)\s*(?:export\s+default\s+)?const\s+(?:en|fa|ps)\s*=\s*\{/.test(text) &&
    /\bautomaticCode\s*:/.test(text) && /\b(?:categoryNamePlaceholder|loadingCode)\s*:/.test(text))
}

export function isCatalogCodePreviewRequest(value: unknown): value is null {
  return value === null
}

export function nextCatalogCode(codes: readonly string[], prefix: 'BRD' | 'CAT'): string | null {
  let maximum = BigInt(0)

  for (const code of codes) {
    if (!code.startsWith(`${prefix}-`)) continue

    const suffix = code.slice(prefix.length + 1)

    if (!/^[0-9]+$/.test(suffix)) continue

    const number = BigInt(suffix)

    if (number > maximum) maximum = number
  }

  const code = `${prefix}-${(maximum + BigInt(1)).toString().padStart(6, '0')}`

  return code.length <= 40 ? code : null
}

function isCode(value: unknown): value is string {
  return typeof value === 'string' && CODE.test(value)
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

function isListStatus(value: unknown): value is CatalogListStatus {
  return value === 'ALL' || STATUSES.includes(value as CatalogRecordStatus)
}

function validBaseList(value: Record<string, unknown>, optional: readonly string[]): boolean {
  return (
    exactKeys(value, ['page', 'pageSize'], ['search', 'status', ...optional]) &&
    isInteger(value.page, 1, 1_000_000) &&
    isInteger(value.pageSize, 1, 100) &&
    (value.search === undefined ||
      (typeof value.search === 'string' &&
        value.search.length <= 100 &&
        !/[\u0000-\u001f\u007f]/.test(value.search))) &&
    (value.status === undefined || isListStatus(value.status))
  )
}

export function isCatalogListRequest(value: unknown): value is CatalogListRequest {
  return isRecord(value) && validBaseList(value, [])
}

export function isCatalogCategoryListRequest(value: unknown): value is CatalogCategoryListRequest {
  return (
    isRecord(value) &&
    validBaseList(value, ['parentCategoryId']) &&
    (value.parentCategoryId === undefined ||
      value.parentCategoryId === null ||
      isId(value.parentCategoryId))
  )
}

export function isCatalogUnitListRequest(value: unknown): value is CatalogUnitListRequest {
  return (
    isRecord(value) &&
    validBaseList(value, ['dimension', 'system','includeHidden']) &&
    (value.includeHidden === undefined || typeof value.includeHidden === 'boolean') &&
    (value.dimension === undefined ||
      DIMENSIONS.includes(value.dimension as CatalogUnitDimension)) &&
    (value.system === undefined || SYSTEMS.includes(value.system as CatalogUnitSystem))
  )
}

export function isCatalogIdRequest(value: unknown): value is CatalogIdRequest {
  return isRecord(value) && exactKeys(value, ['id']) && isId(value.id)
}

export function isCatalogStatusRequest(value: unknown): value is CatalogStatusRequest {
  return (
    isRecord(value) &&
    exactKeys(value, ['id', 'version', 'status']) &&
    isId(value.id) &&
    isInteger(value.version, 1, 2_147_483_647) &&
    STATUSES.includes(value.status as CatalogRecordStatus)
  )
}

const CATEGORY_FIELDS = ['name', 'description', 'isFeatured'] as const

export function isCatalogCategoryCreateRequest(
  value: unknown
): value is CatalogCategoryCreateRequest {
  return (
    isRecord(value) &&
    exactKeys(value, CATEGORY_FIELDS) &&
    isText(value.name, 2, 160) &&
    isDescription(value.description) &&
    !isCatalogCategorySourceDescription(value.description) &&
    typeof value.isFeatured === 'boolean'
  )
}

export function isCatalogCategoryStatusRequest(value: unknown): value is CatalogCategoryStatusRequest {
  return isCatalogStatusRequest(value) && value.version < 2_147_483_647 && (value.status === 'ACTIVE' || value.status === 'INACTIVE')
}

export function isCatalogCategoryUpdateRequest(value: unknown): value is CatalogCategoryUpdateRequest {
  return isRecord(value) && exactKeys(value, ['id', 'version', ...CATEGORY_FIELDS]) &&
    isId(value.id) && isInteger(value.version, 1, 2_147_483_646) &&
    isCatalogCategoryCreateRequest({ name: value.name, description: value.description, isFeatured: value.isFeatured })
}

export function isCatalogCategoryDeleteRequest(value: unknown): value is CatalogCategoryDeleteRequest {
  return isRecord(value) && exactKeys(value, ['id', 'version', 'confirm', 'productCount', 'fingerprint']) &&
    isId(value.id) && isInteger(value.version, 1, 2_147_483_647) && value.confirm === true &&
    isInteger(value.productCount, 0, Number.MAX_SAFE_INTEGER) &&
    typeof value.fingerprint === 'string' && /^[a-f0-9]{64}$/.test(value.fingerprint)
}

const BRAND_FIELDS = ['name', 'description', 'manufacturerName', 'isFeatured'] as const

function validBrandValues(value: Record<string, unknown>): boolean {
  return (
    isText(value.name, 2, 160) &&
    isDescription(value.description) &&
    isOptionalText(value.manufacturerName, 160) &&
    typeof value.isFeatured === 'boolean'
  )
}

export function isCatalogBrandCreateRequest(value: unknown): value is CatalogBrandCreateRequest {
  return isRecord(value) && exactKeys(value, BRAND_FIELDS) && validBrandValues(value)
}

export function isCatalogBrandUpdateRequest(value: unknown): value is CatalogBrandUpdateRequest {
  return (
    isRecord(value) &&
    exactKeys(value, ['id', 'version', ...BRAND_FIELDS]) &&
    isId(value.id) &&
    isInteger(value.version, 1, 2_147_483_647) &&
    validBrandValues(value)
  )
}

export function catalogBrandValidationError(value: CatalogBrandCreateRequest): string | null {
  if (!isText(value.name, 2, 160)) return 'invalidName'
  if (!isDescription(value.description)) return 'invalidDescription'
  if (!isOptionalText(value.manufacturerName, 160)) return 'invalidManufacturer'

  return isCatalogBrandCreateRequest(value) ? null : 'errors.invalidRequest'
}

export function catalogCategoryValidationError(value: CatalogCategoryCreateRequest): string | null {
  if (!isText(value.name, 2, 160)) return 'invalidName'
  if (!isDescription(value.description)) return 'invalidDescription'
  if (isCatalogCategorySourceDescription(value.description)) return 'categoryDescriptionSource'

  return isCatalogCategoryCreateRequest(value) ? null : 'errors.invalidRequest'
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

function validUnitValues(value: Record<string, unknown>): boolean {
  return (
    isCode(value.code) &&
    isText(value.name, 2, 160) &&
    isOptionalText(value.pluralName, 160) &&
    isOptionalText(value.shortName, 40) &&
    isOptionalText(value.symbol, 16) &&
    isDescription(value.description) &&
    DIMENSIONS.includes(value.dimension as CatalogUnitDimension) &&
    SYSTEMS.includes(value.system as CatalogUnitSystem) &&
    typeof value.allowsFractionalQuantity === 'boolean' &&
    isInteger(value.quantityScale, 0, 6) && (value.allowsFractionalQuantity === true || value.quantityScale === 0) &&
    isInteger(value.sortOrder, -100_000, 100_000)
  )
}

export function isCatalogUnitCreateRequest(value: unknown): value is CatalogUnitCreateRequest {
  return isRecord(value) && exactKeys(value, UNIT_FIELDS) && validUnitValues(value)
}

export function isCatalogUnitUpdateRequest(value: unknown): value is CatalogUnitUpdateRequest {
  return (
    isRecord(value) &&
    exactKeys(value, ['id', 'version', ...UNIT_FIELDS]) &&
    isId(value.id) &&
    isInteger(value.version, 1, 2_147_483_647) &&
    validUnitValues(value)
  )
}

export function normalizeCatalogName(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US')
}

export interface CatalogUnitVisibilityRequest { id: string; hidden: boolean; version: number }
export interface CatalogUnitDeleteRequest { id: string; version: number; confirm: true }
export function isCatalogUnitVisibilityRequest(v: unknown): v is CatalogUnitVisibilityRequest {
  return isRecord(v) && exactKeys(v, ['id','hidden','version']) && isId(v.id) && typeof v.hidden === 'boolean' && isInteger(v.version,0,2147483646)
}
export function isCatalogUnitDeleteRequest(v: unknown): v is CatalogUnitDeleteRequest {
  return isRecord(v) && exactKeys(v,['id','version','confirm']) && isId(v.id) && isInteger(v.version,1,2147483647) && v.confirm === true
}
