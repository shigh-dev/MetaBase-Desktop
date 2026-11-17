export const FILE_PATH = 'src/shared/contracts/tax.ts' as const

export const TAX_METHODS = {
  CATEGORIES_LIST: 'tax.categories.list',
  CATEGORIES_GET: 'tax.categories.get',
  CATEGORIES_CREATE: 'tax.categories.create',
  CATEGORIES_UPDATE: 'tax.categories.update',
  CATEGORIES_STATUS: 'tax.categories.status',
  RATES_LIST: 'tax.rates.list',
  RATES_RULE_OPTIONS: 'tax.rates.rule-options',
  RATES_CREATE: 'tax.rates.create',
  RATES_UPDATE: 'tax.rates.update',
  RATES_STATUS: 'tax.rates.status',
  RULES_LIST: 'tax.rules.list',
  RULES_CREATE: 'tax.rules.create',
  RULES_UPDATE: 'tax.rules.update',
  RULES_STATUS: 'tax.rules.status',
  EXEMPTIONS_LIST: 'tax.exemptions.list',
  EXEMPTIONS_CREATE: 'tax.exemptions.create',
  EXEMPTIONS_UPDATE: 'tax.exemptions.update',
  EXEMPTIONS_STATUS: 'tax.exemptions.status',
  CALCULATE: 'tax.calculate'
} as const

export const TAX_CATEGORY_STATUSES = ['ACTIVE', 'INACTIVE', 'ARCHIVED'] as const
export type TaxCategoryStatus = (typeof TAX_CATEGORY_STATUSES)[number]
export const TAX_RULE_STATUSES = [
  'DRAFT', 'ACTIVE', 'SUSPENDED', 'EXPIRED', 'SUPERSEDED', 'ARCHIVED'
] as const
export type TaxRuleStatus = (typeof TAX_RULE_STATUSES)[number]
export const TAX_RATE_STATUSES = [
  'DRAFT', 'APPROVED', 'ACTIVE', 'SUSPENDED',
  'EXPIRED', 'SUPERSEDED', 'REVOKED'
] as const
export type TaxRateStatus = (typeof TAX_RATE_STATUSES)[number]
export const TAX_EXEMPTION_STATUSES = [
  'DRAFT', 'PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED',
  'EXPIRED', 'REVOKED', 'ARCHIVED'
] as const
export type TaxExemptionStatus = (typeof TAX_EXEMPTION_STATUSES)[number]
export const TAX_TRANSACTION_TYPES = ['SALE', 'PURCHASE', 'BOTH'] as const
export type TaxTransactionType = (typeof TAX_TRANSACTION_TYPES)[number]
export const TAX_MECHANISMS = [
  'VAT', 'GST', 'SALES_TAX', 'EXCISE', 'WITHHOLDING', 'CUSTOMS', 'OTHER'
] as const
export type TaxMechanism = (typeof TAX_MECHANISMS)[number]
export const TAX_TREATMENTS = [
  'TAXABLE', 'ZERO_RATED', 'EXEMPT', 'OUT_OF_SCOPE'
] as const
export type TaxTreatment = (typeof TAX_TREATMENTS)[number]
export const TAX_INCLUSION_MODES = [
  'INHERIT_PRICE', 'EXCLUSIVE', 'INCLUSIVE'
] as const
export type TaxInclusionMode = (typeof TAX_INCLUSION_MODES)[number]
export const TAX_RATE_CALCULATIONS = ['PERCENTAGE', 'FIXED_PER_UNIT'] as const
export type TaxRateCalculation = (typeof TAX_RATE_CALCULATIONS)[number]
export const TAXABLE_BASE_TYPES = [
  'NET_AMOUNT', 'GROSS_AMOUNT', 'QUANTITY'
] as const
export type TaxableBaseType = (typeof TAXABLE_BASE_TYPES)[number]
export const TAX_EXEMPTION_TARGETS = [
  'PARTY', 'PRODUCT', 'CATEGORY', 'PARTY_PRODUCT', 'PARTY_CATEGORY'
] as const
export type TaxExemptionTarget = (typeof TAX_EXEMPTION_TARGETS)[number]
export const TAX_EXEMPTION_TYPES = ['FULL', 'PARTIAL', 'ZERO_RATED'] as const
export type TaxExemptionType = (typeof TAX_EXEMPTION_TYPES)[number]

export type TaxFilter<T extends string> = T | 'ALL'
export interface TaxPageRequest {
  readonly page: number
  readonly pageSize: number
}
export interface TaxPageResult<T> extends TaxPageRequest {
  readonly items: readonly T[]
  readonly total: number
}

export interface TaxCategoryValues {
  readonly code: string
  readonly name: string
  readonly description: string | null
  readonly classificationCode: string | null
  readonly classificationSystem: string | null
  readonly isDefault: boolean
  readonly sortOrder: number


}

export interface TaxCategoryRecord extends TaxCategoryValues {
  readonly id: string
  readonly tenantId: string
  readonly status: TaxCategoryStatus
  readonly isSystemProtected: boolean
  readonly version: number
  readonly productCount: number
  readonly ruleCount: number
  readonly exemptionCount: number
  readonly activatedAt: string | null
  readonly deactivatedAt: string | null
  readonly archivedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface TaxCategoryListRequest extends TaxPageRequest {
  readonly search?: string
  readonly status?: TaxFilter<TaxCategoryStatus>
}
export type TaxCategoryListResult = TaxPageResult<TaxCategoryRecord>
export interface TaxCategoryIdRequest {
  readonly categoryId: string
}
export interface CreateTaxCategoryRequest extends TaxCategoryValues {}
export interface UpdateTaxCategoryRequest extends TaxCategoryValues {
  readonly categoryId: string
  readonly version: number
}
export interface ChangeTaxCategoryStatusRequest {
  readonly categoryId: string
  readonly version: number
  readonly status: TaxCategoryStatus
}




export interface TaxRuleRecord {
  readonly id: string
  readonly tenantId: string
  readonly legalEntityId: string | null
  readonly taxCategoryId: string
  readonly productId: string | null
  readonly code: string
  readonly name: string
  readonly status: TaxRuleStatus
  readonly transactionType: TaxTransactionType
  readonly mechanism: TaxMechanism
  readonly treatment: TaxTreatment
  readonly inclusionMode: TaxInclusionMode
  readonly countryCode: string
  readonly regionCode: string | null
  readonly jurisdictionCode: string | null
  readonly priority: number
  readonly effectiveFrom: string
  readonly effectiveUntil: string | null
  readonly version: number
}

export interface TaxRateRecord {
  readonly id: string
  readonly tenantId: string
  readonly taxRuleId: string
  readonly rateKey: string
  readonly name: string | null
  readonly status: TaxRateStatus
  readonly calculation: TaxRateCalculation
  readonly taxableBase: TaxableBaseType
  readonly rateNumerator: string | null
  readonly rateDenominator: string | null
  readonly fixedAmountMinor: string | null
  readonly fixedCurrencyCode: string | null
  readonly fixedQuantityScale: number | null
  readonly effectiveFrom: string
  readonly effectiveUntil: string | null
  readonly version: number
}

export interface TaxExemptionRecord {
  readonly id: string
  readonly tenantId: string
  readonly legalEntityId: string | null
  readonly taxRuleId: string | null
  readonly taxCategoryId: string | null
  readonly partyId: string | null
  readonly productId: string | null
  readonly code: string
  readonly name: string
  readonly targetType: TaxExemptionTarget
  readonly exemptionType: TaxExemptionType
  readonly status: TaxExemptionStatus
  readonly exemptPercentageBasisPoints: number | null
  readonly effectiveFrom: string
  readonly effectiveUntil: string | null
  readonly version: number
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const CODE = /^[A-Z0-9][A-Z0-9._-]{0,39}$/
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function keys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key))
}
function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) &&
    value >= min && value <= max
}
function nullableText(value: unknown, max: number): value is string | null {
  return value === null || (typeof value === 'string' && value.length <= max)
}
function nonEmpty(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 &&
    value.length <= max && value === value.trim()
}
function oneOf<T extends string>(value: unknown, items: readonly T[]): value is T {
  return typeof value === 'string' && items.some((item) => item === value)
}
export function isTaxCategoryId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}
export function isTaxCategoryListRequest(value: unknown):
  value is TaxCategoryListRequest {
  return record(value) && keys(value, ['page', 'pageSize', 'search', 'status']) &&
    integer(value.page, 1, 1_000_000) && integer(value.pageSize, 1, 100) &&
    (value.search === undefined ||
      (typeof value.search === 'string' && value.search.length <= 120)) &&
    (value.status === undefined || value.status === 'ALL' ||
      oneOf(value.status, TAX_CATEGORY_STATUSES))
}
export function isTaxCategoryIdRequest(value: unknown):
  value is TaxCategoryIdRequest {
  return record(value) && keys(value, ['categoryId']) &&
    isTaxCategoryId(value.categoryId)
}
const CATEGORY_VALUE_KEYS = [
  'code', 'name', 'description', 'classificationCode',
  'classificationSystem', 'isDefault', 'sortOrder'
] as const
function categoryValues(value: unknown): value is TaxCategoryValues {
  return record(value) &&
    typeof value.code === 'string' && CODE.test(value.code) &&
    nonEmpty(value.name, 160) &&
    nullableText(value.description, 4_000) &&
    nullableText(value.classificationCode, 120) &&
    nullableText(value.classificationSystem, 120) &&
    typeof value.isDefault === 'boolean' &&
    integer(value.sortOrder, -100_000, 100_000)
}
export function isCreateTaxCategoryRequest(value: unknown):
  value is CreateTaxCategoryRequest {
  return record(value) && keys(value, CATEGORY_VALUE_KEYS) && categoryValues(value)
}
export function isUpdateTaxCategoryRequest(value: unknown):
  value is UpdateTaxCategoryRequest {
  return record(value) &&
    keys(value, [...CATEGORY_VALUE_KEYS, 'categoryId', 'version']) &&
    categoryValues(value) && isTaxCategoryId(value.categoryId) &&
    integer(value.version, 1, 2_147_483_647)
}
export function isChangeTaxCategoryStatusRequest(value: unknown):
  value is ChangeTaxCategoryStatusRequest {
  return record(value) && keys(value, ['categoryId', 'version', 'status']) &&
    isTaxCategoryId(value.categoryId) &&
    integer(value.version, 1, 2_147_483_647) &&
    oneOf(value.status, TAX_CATEGORY_STATUSES)
}



export interface TaxRateValues {
  readonly taxRuleId: string
  readonly rateKey: string
  readonly name: string | null
  readonly description: string | null
  readonly calculation: TaxRateCalculation
  readonly taxableBase: TaxableBaseType
  readonly rateNumerator: string | null
  readonly rateDenominator: string | null
  readonly fixedAmountMinor: string | null
  readonly fixedCurrencyCode: string | null
  readonly fixedQuantityScale: number | null
  readonly roundingMode: import('./money').MoneyRoundingMode
  readonly roundPerLine: boolean
  readonly minimumTaxableBaseMinor: string | null
  readonly maximumTaxableBaseMinor: string | null
  readonly effectiveFrom: string
  readonly effectiveUntil: string | null
  readonly legalReference: string | null
  readonly sourceReference: string | null
  readonly sourceDocumentVersion: string | null
}

export interface TaxRateDetailRecord extends TaxRateRecord {
  readonly taxRuleCode: string
  readonly taxRuleName: string
  readonly taxRuleStatus: TaxRuleStatus
  readonly description: string | null
  readonly roundingMode: import('./money').MoneyRoundingMode
  readonly roundPerLine: boolean
  readonly minimumTaxableBaseMinor: string | null
  readonly maximumTaxableBaseMinor: string | null
  readonly legalReference: string | null
  readonly sourceReference: string | null
  readonly sourceDocumentVersion: string | null
  readonly approvedAt: string | null
  readonly activatedAt: string | null
  readonly suspendedAt: string | null
  readonly expiredAt: string | null
  readonly supersededAt: string | null
  readonly revokedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export interface TaxRateListRequest extends TaxPageRequest {
  readonly taxRuleId?: string
  readonly search?: string
  readonly status?: TaxFilter<TaxRateStatus>
}
export type TaxRateListResult = TaxPageResult<TaxRateDetailRecord>
export interface CreateTaxRateRequest extends TaxRateValues {}
export interface UpdateTaxRateRequest extends TaxRateValues {
  readonly rateId: string
  readonly version: number
}
export interface ChangeTaxRateStatusRequest {
  readonly rateId: string
  readonly version: number
  readonly status: TaxRateStatus
  readonly approvalReference?: string | null
}
export interface TaxRateRuleOptionsRequest {
  readonly search?: string
  readonly page: number
  readonly pageSize: number
}
export interface TaxRateRuleOption {
  readonly id: string
  readonly code: string
  readonly name: string
  readonly status: TaxRuleStatus
  readonly taxCategoryId: string
  readonly taxCategoryName: string
  readonly effectiveFrom: string
  readonly effectiveUntil: string | null
}
export type TaxRateRuleOptionsResult = TaxPageResult<TaxRateRuleOption>

const RATE_VALUE_KEYS = [
  'taxRuleId', 'rateKey', 'name', 'description', 'calculation',
  'taxableBase', 'rateNumerator', 'rateDenominator', 'fixedAmountMinor',
  'fixedCurrencyCode', 'fixedQuantityScale', 'roundingMode', 'roundPerLine',
  'minimumTaxableBaseMinor', 'maximumTaxableBaseMinor', 'effectiveFrom',
  'effectiveUntil', 'legalReference', 'sourceReference', 'sourceDocumentVersion'
] as const
const POSITIVE_INTEGER_STRING = /^(?:[1-9][0-9]*)$/
const NONNEGATIVE_INTEGER_STRING = /^(?:0|[1-9][0-9]*)$/
const INT64_MAX_RATE = 9_223_372_036_854_775_807n
function boundedIntegerString(value: unknown, positive: boolean): value is string {
  if (typeof value !== 'string' || value.length > 19 ||
      !(positive ? POSITIVE_INTEGER_STRING : NONNEGATIVE_INTEGER_STRING).test(value)) return false
  try { return BigInt(value) <= INT64_MAX_RATE } catch { return false }
}
function validIso(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value
}
function rateValues(value: unknown): value is TaxRateValues {
  if (!record(value)) return false
  if (!isTaxCategoryId(value.taxRuleId) ||
      typeof value.rateKey !== 'string' || !CODE.test(value.rateKey) ||
      !nullableText(value.name, 160) || !nullableText(value.description, 4000) ||
      !oneOf(value.calculation, TAX_RATE_CALCULATIONS) ||
      !oneOf(value.taxableBase, TAXABLE_BASE_TYPES) ||
      !oneOf(value.roundingMode, ['HALF_UP','HALF_EVEN','DOWN','UP','TOWARD_ZERO'] as const) ||
      typeof value.roundPerLine !== 'boolean' ||
      !validIso(value.effectiveFrom) ||
      (value.effectiveUntil !== null && !validIso(value.effectiveUntil)) ||
      (value.effectiveUntil !== null && Date.parse(value.effectiveFrom) >= Date.parse(value.effectiveUntil)) ||
      !nullableText(value.legalReference, 1000) ||
      !nullableText(value.sourceReference, 500) ||
      !nullableText(value.sourceDocumentVersion, 160)) return false
  if (value.minimumTaxableBaseMinor !== null && !boundedIntegerString(value.minimumTaxableBaseMinor, false)) return false
  if (value.maximumTaxableBaseMinor !== null && !boundedIntegerString(value.maximumTaxableBaseMinor, false)) return false
  if (value.minimumTaxableBaseMinor !== null && value.maximumTaxableBaseMinor !== null &&
      BigInt(value.minimumTaxableBaseMinor) > BigInt(value.maximumTaxableBaseMinor)) return false
  if (value.calculation === 'PERCENTAGE') {
    return value.taxableBase !== 'QUANTITY' &&
      boundedIntegerString(value.rateNumerator, false) &&
      boundedIntegerString(value.rateDenominator, true) &&
      value.fixedAmountMinor === null && value.fixedCurrencyCode === null &&
      value.fixedQuantityScale === null
  }
  return value.taxableBase === 'QUANTITY' &&
    value.rateNumerator === null && value.rateDenominator === null &&
    boundedIntegerString(value.fixedAmountMinor, false) &&
    typeof value.fixedCurrencyCode === 'string' && /^[A-Z]{3}$/.test(value.fixedCurrencyCode) &&
    integer(value.fixedQuantityScale, 0, 12)
}
export function isTaxRateListRequest(value: unknown): value is TaxRateListRequest {
  return record(value) && keys(value, ['page','pageSize','taxRuleId','search','status']) &&
    integer(value.page, 1, 1_000_000) && integer(value.pageSize, 1, 100) &&
    (value.taxRuleId === undefined || isTaxCategoryId(value.taxRuleId)) &&
    (value.search === undefined || typeof value.search === 'string' && value.search.length <= 120) &&
    (value.status === undefined || value.status === 'ALL' || oneOf(value.status, TAX_RATE_STATUSES))
}
export function isCreateTaxRateRequest(value: unknown): value is CreateTaxRateRequest {
  return record(value) && keys(value, RATE_VALUE_KEYS) && rateValues(value)
}
export function isUpdateTaxRateRequest(value: unknown): value is UpdateTaxRateRequest {
  return record(value) && keys(value, [...RATE_VALUE_KEYS,'rateId','version']) && rateValues(value) &&
    isTaxCategoryId(value.rateId) && integer(value.version, 1, 2_147_483_647)
}
export function isChangeTaxRateStatusRequest(value: unknown): value is ChangeTaxRateStatusRequest {
  return record(value) && keys(value, ['rateId','version','status','approvalReference']) &&
    isTaxCategoryId(value.rateId) && integer(value.version, 1, 2_147_483_647) &&
    oneOf(value.status, TAX_RATE_STATUSES) &&
    (value.approvalReference === undefined || nullableText(value.approvalReference, 160))
}
export function isTaxRateRuleOptionsRequest(value: unknown): value is TaxRateRuleOptionsRequest {
  return record(value) && keys(value, ['page','pageSize','search']) &&
    integer(value.page, 1, 100_000) && integer(value.pageSize, 1, 100) &&
    (value.search === undefined || typeof value.search === 'string' && value.search.length <= 120)
}




export interface TaxRuleValues {
  readonly legalEntityId: string | null
  readonly taxCategoryId: string
  readonly productId: string | null
  readonly code: string
  readonly name: string
  readonly description: string | null
  readonly transactionType: TaxTransactionType
  readonly mechanism: TaxMechanism
  readonly treatment: TaxTreatment
  readonly inclusionMode: TaxInclusionMode
  readonly countryCode: string
  readonly regionCode: string | null
  readonly cityCode: string | null
  readonly jurisdictionCode: string | null
  readonly taxAuthorityCode: string | null
  readonly taxAuthorityName: string | null
  readonly legalReference: string | null
  readonly legalReferenceUrl: string | null
  readonly regulationVersion: string | null
  readonly isCompound: boolean
  readonly compoundSequence: number
  readonly isDefaultForCategory: boolean
  readonly requiresTaxIdentification: boolean
  readonly requiresExemptionCertificate: boolean
  readonly appliesToDomestic: boolean
  readonly appliesToImport: boolean
  readonly appliesToExport: boolean
  readonly priority: number
  readonly effectiveFrom: string
  readonly effectiveUntil: string | null
  readonly internalNotes: string | null
}
export interface TaxRuleDetailRecord extends TaxRuleRecord, TaxRuleValues {
  readonly taxCategoryName: string
  readonly productName: string | null
  readonly rateCount: number
  readonly exemptionCount: number
  readonly approvedAt: string | null
  readonly activatedAt: string | null
  readonly suspendedAt: string | null
  readonly expiredAt: string | null
  readonly supersededAt: string | null
  readonly archivedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}
export interface TaxRuleListRequest extends TaxPageRequest {
  readonly search?: string
  readonly status?: TaxFilter<TaxRuleStatus>
  readonly taxCategoryId?: string
}
export type TaxRuleListResult = TaxPageResult<TaxRuleDetailRecord>
export interface CreateTaxRuleRequest extends TaxRuleValues {}
export interface UpdateTaxRuleRequest extends TaxRuleValues {
  readonly ruleId: string
  readonly version: number
}
export interface ChangeTaxRuleStatusRequest {
  readonly ruleId: string
  readonly version: number
  readonly status: TaxRuleStatus
  readonly approvalReference?: string | null
}

export interface TaxExemptionValues {
  readonly legalEntityId: string | null
  readonly taxRuleId: string | null
  readonly taxCategoryId: string | null
  readonly partyId: string | null
  readonly productId: string | null
  readonly code: string
  readonly name: string
  readonly description: string | null
  readonly targetType: TaxExemptionTarget
  readonly exemptionType: TaxExemptionType
  readonly exemptPercentageBasisPoints: number | null
  readonly countryCode: string | null
  readonly regionCode: string | null
  readonly jurisdictionCode: string | null
  readonly certificateNumber: string | null
  readonly certificateIssuer: string | null
  readonly certificateReference: string | null
  readonly legalReference: string | null
  readonly legalReferenceUrl: string | null
  readonly reasonCode: string | null
  readonly reasonDetail: string | null
  readonly requiresCertificate: boolean
  readonly priority: number
  readonly effectiveFrom: string
  readonly effectiveUntil: string | null
  readonly certificateIssuedAt: string | null
  readonly certificateExpiresAt: string | null
}
export interface TaxExemptionDetailRecord extends TaxExemptionRecord, TaxExemptionValues {
  readonly taxRuleName: string | null
  readonly taxCategoryName: string | null
  readonly productName: string | null
  readonly isSystemProtected: boolean
  readonly approvedAt: string | null
  readonly activatedAt: string | null
  readonly suspendedAt: string | null
  readonly expiredAt: string | null
  readonly revokedAt: string | null
  readonly archivedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
}
export interface TaxExemptionListRequest extends TaxPageRequest {
  readonly search?: string
  readonly status?: TaxFilter<TaxExemptionStatus>
  readonly taxRuleId?: string
}
export type TaxExemptionListResult = TaxPageResult<TaxExemptionDetailRecord>
export interface CreateTaxExemptionRequest extends TaxExemptionValues {}
export interface UpdateTaxExemptionRequest extends TaxExemptionValues {
  readonly exemptionId: string
  readonly version: number
}
export interface ChangeTaxExemptionStatusRequest {
  readonly exemptionId: string
  readonly version: number
  readonly status: TaxExemptionStatus
  readonly approvalReference?: string | null
}

export type TaxMovement = 'DOMESTIC' | 'IMPORT' | 'EXPORT'
export interface TaxCalculateRequest {
  readonly productId: string
  readonly partyId: string | null
  readonly legalEntityId: string | null
  readonly currencyCode: string
  readonly amountMinor: string
  readonly quantityScaled: string
  readonly quantityScale: number
  readonly at: string
  readonly transactionType: 'SALE' | 'PURCHASE'
  readonly movement: TaxMovement
  readonly countryCode: string
  readonly regionCode: string | null
  readonly cityCode: string | null
  readonly jurisdictionCode: string | null
  readonly priceTaxIncluded: boolean
}
export interface TaxCalculationLine {
  readonly taxRuleId: string
  readonly taxRuleCode: string
  readonly taxRateId: string | null
  readonly rateKey: string | null
  readonly mechanism: TaxMechanism
  readonly treatment: TaxTreatment
  readonly taxableBaseMinor: string
  readonly taxBeforeExemptionMinor: string
  readonly exemptionId: string | null
  readonly exemptPercentageBasisPoints: number
  readonly taxMinor: string
  readonly inclusionMode: 'INCLUSIVE' | 'EXCLUSIVE'
}
export interface TaxCalculateResult {
  readonly status: 'CALCULATED' | 'NO_APPLICABLE_RULE'
  readonly currencyCode: string
  readonly currencyMinorUnits: number
  readonly inputAmountMinor: string
  readonly netAmountMinor: string
  readonly totalTaxMinor: string
  readonly totalWithholdingMinor: string
  readonly payableAmountMinor: string
  readonly at: string
  readonly lines: readonly TaxCalculationLine[]
  readonly previewOnly: true
}

const H_UUID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i
function hId(value: unknown): value is string { return typeof value === 'string' && H_UUID.test(value) }
function hNullableId(value: unknown): value is string | null { return value === null || hId(value) }
function hText(value: unknown, limit: number): value is string | null {
  return value === null || typeof value === 'string' && value.length <= limit && value.trim() === value
}
function hDate(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value
}
function hNullableDate(value: unknown): value is string | null { return value === null || hDate(value) }
function hBool(value: unknown): value is boolean { return typeof value === 'boolean' }
function hInt(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}
function hCountry(value: unknown): value is string { return typeof value === 'string' && /^[A-Z]{2}$/.test(value) }
function hNullableLocation(value: unknown): value is string | null {
  return value === null || typeof value === 'string' && /^[A-Za-z0-9._-]{1,40}$/.test(value)
}
function hCode(value: unknown): value is string { return typeof value === 'string' && /^[A-Z0-9][A-Z0-9._-]{0,39}$/.test(value) }
function hRequiredName(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 160 && value.length > 0 && value.trim() === value
}
function hList(value: unknown, additional: readonly string[], statuses: readonly string[]): boolean {
  return record(value) && keys(value, ['page','pageSize','search','status',...additional]) &&
    hInt(value.page, 1, 100_000) && hInt(value.pageSize, 1, 100) &&
    (value.search === undefined || typeof value.search === 'string' && value.search.length <= 120) &&
    (value.status === undefined || value.status === 'ALL' || typeof value.status === 'string' && statuses.includes(value.status)) &&
    additional.every(k => value[k] === undefined || hId(value[k]))
}
const RULE_KEYS = [
  'legalEntityId','taxCategoryId','productId','code','name','description','transactionType',
  'mechanism','treatment','inclusionMode','countryCode','regionCode','cityCode','jurisdictionCode',
  'taxAuthorityCode','taxAuthorityName','legalReference','legalReferenceUrl','regulationVersion',
  'isCompound','compoundSequence','isDefaultForCategory','requiresTaxIdentification',
  'requiresExemptionCertificate','appliesToDomestic','appliesToImport','appliesToExport',
  'priority','effectiveFrom','effectiveUntil','internalNotes'
] as const
function hRuleValues(value: Record<string, unknown>): boolean {
  return hNullableId(value.legalEntityId) && hId(value.taxCategoryId) && hNullableId(value.productId) &&
    hCode(value.code) && hRequiredName(value.name) && hText(value.description, 4000) &&
    oneOf(value.transactionType, TAX_TRANSACTION_TYPES) && oneOf(value.mechanism, TAX_MECHANISMS) &&
    oneOf(value.treatment, TAX_TREATMENTS) && oneOf(value.inclusionMode, TAX_INCLUSION_MODES) &&
    hCountry(value.countryCode) && hNullableLocation(value.regionCode) &&
    hNullableLocation(value.cityCode) && hNullableLocation(value.jurisdictionCode) &&
    hText(value.taxAuthorityCode, 120) && hText(value.taxAuthorityName, 200) &&
    hText(value.legalReference, 1000) && hText(value.legalReferenceUrl, 1000) &&
    hText(value.regulationVersion, 120) && hBool(value.isCompound) &&
    hInt(value.compoundSequence, 0, 10_000) && hBool(value.isDefaultForCategory) &&
    hBool(value.requiresTaxIdentification) && hBool(value.requiresExemptionCertificate) &&
    hBool(value.appliesToDomestic) && hBool(value.appliesToImport) &&
    hBool(value.appliesToExport) && hInt(value.priority, -100_000, 100_000) &&
    hDate(value.effectiveFrom) && hNullableDate(value.effectiveUntil) &&
    (value.effectiveUntil === null || Date.parse(value.effectiveFrom as string) < Date.parse(value.effectiveUntil as string)) &&
    hText(value.internalNotes, 4000) &&
    (value.appliesToDomestic === true || value.appliesToImport === true || value.appliesToExport === true)
}
export function isTaxRuleListRequest(value: unknown): value is TaxRuleListRequest {
  return hList(value, ['taxCategoryId'], TAX_RULE_STATUSES)
}
export function isCreateTaxRuleRequest(value: unknown): value is CreateTaxRuleRequest {
  return record(value) && keys(value, RULE_KEYS) && hRuleValues(value)
}
export function isUpdateTaxRuleRequest(value: unknown): value is UpdateTaxRuleRequest {
  return record(value) && keys(value, [...RULE_KEYS,'ruleId','version']) && hRuleValues(value) &&
    hId(value.ruleId) && hInt(value.version, 1, 2_147_483_647)
}
export function isChangeTaxRuleStatusRequest(value: unknown): value is ChangeTaxRuleStatusRequest {
  return record(value) && keys(value, ['ruleId','version','status','approvalReference']) &&
    hId(value.ruleId) && hInt(value.version, 1, 2_147_483_647) &&
    oneOf(value.status, TAX_RULE_STATUSES) &&
    (value.approvalReference === undefined || hText(value.approvalReference, 160))
}
const EXEMPT_KEYS = [
  'legalEntityId','taxRuleId','taxCategoryId','partyId','productId','code','name','description',
  'targetType','exemptionType','exemptPercentageBasisPoints','countryCode','regionCode',
  'jurisdictionCode','certificateNumber','certificateIssuer','certificateReference','legalReference',
  'legalReferenceUrl','reasonCode','reasonDetail','requiresCertificate','priority',
  'effectiveFrom','effectiveUntil','certificateIssuedAt','certificateExpiresAt'
] as const
function hExemptValues(value: Record<string, unknown>): boolean {
  if (!hNullableId(value.legalEntityId) || !hNullableId(value.taxRuleId) ||
      !hNullableId(value.taxCategoryId) || !hNullableId(value.partyId) ||
      !hNullableId(value.productId) || !hCode(value.code) || !hRequiredName(value.name) ||
      !hText(value.description, 4000) || !oneOf(value.targetType, TAX_EXEMPTION_TARGETS) ||
      !oneOf(value.exemptionType, TAX_EXEMPTION_TYPES) ||
      !(value.exemptPercentageBasisPoints === null || hInt(value.exemptPercentageBasisPoints, 0, 10_000)) ||
      !(value.countryCode === null || hCountry(value.countryCode)) ||
      !hNullableLocation(value.regionCode) || !hNullableLocation(value.jurisdictionCode) ||
      !hText(value.certificateNumber, 160) || !hText(value.certificateIssuer, 200) ||
      !hText(value.certificateReference, 300) || !hText(value.legalReference, 1000) ||
      !hText(value.legalReferenceUrl, 1000) || !hText(value.reasonCode, 120) ||
      !hText(value.reasonDetail, 4000) || !hBool(value.requiresCertificate) ||
      !hInt(value.priority, -100_000, 100_000) || !hDate(value.effectiveFrom) ||
      !hNullableDate(value.effectiveUntil) || !hNullableDate(value.certificateIssuedAt) ||
      !hNullableDate(value.certificateExpiresAt)) return false
  if (value.effectiveUntil !== null && Date.parse(value.effectiveFrom as string) >= Date.parse(value.effectiveUntil as string)) return false
  if (value.certificateIssuedAt !== null && value.certificateExpiresAt !== null &&
      Date.parse(value.certificateIssuedAt as string) >= Date.parse(value.certificateExpiresAt as string)) return false
  if (value.exemptionType === 'PARTIAL') {
    if (!hInt(value.exemptPercentageBasisPoints, 1, 9999)) return false
  } else if (value.exemptPercentageBasisPoints !== null) return false
  const party = value.partyId !== null, product = value.productId !== null, category = value.taxCategoryId !== null
  const target = value.targetType
  if (target === 'PARTY' && (!party || product || category)) return false
  if (target === 'PRODUCT' && (!product || party || category)) return false
  if (target === 'CATEGORY' && (!category || party || product)) return false
  if (target === 'PARTY_PRODUCT' && (!party || !product || category)) return false
  if (target === 'PARTY_CATEGORY' && (!party || !category || product)) return false
  return true
}
export function isTaxExemptionListRequest(value: unknown): value is TaxExemptionListRequest {
  return hList(value, ['taxRuleId'], TAX_EXEMPTION_STATUSES)
}
export function isCreateTaxExemptionRequest(value: unknown): value is CreateTaxExemptionRequest {
  return record(value) && keys(value, EXEMPT_KEYS) && hExemptValues(value)
}
export function isUpdateTaxExemptionRequest(value: unknown): value is UpdateTaxExemptionRequest {
  return record(value) && keys(value, [...EXEMPT_KEYS,'exemptionId','version']) && hExemptValues(value) &&
    hId(value.exemptionId) && hInt(value.version, 1, 2_147_483_647)
}
export function isChangeTaxExemptionStatusRequest(value: unknown): value is ChangeTaxExemptionStatusRequest {
  return record(value) && keys(value, ['exemptionId','version','status','approvalReference']) &&
    hId(value.exemptionId) && hInt(value.version, 1, 2_147_483_647) &&
    oneOf(value.status, TAX_EXEMPTION_STATUSES) &&
    (value.approvalReference === undefined || hText(value.approvalReference, 160))
}
const H_NONNEGATIVE = /^(?:0|[1-9][0-9]*)$/
function hMinor(value: unknown, positive: boolean): value is string {
  if (typeof value !== 'string' || value.length > 19 || !H_NONNEGATIVE.test(value)) return false
  try { return (positive ? BigInt(value) > 0n : BigInt(value) >= 0n) &&
    BigInt(value) <= 9_223_372_036_854_775_807n } catch { return false }
}
export function isTaxCalculateRequest(value: unknown): value is TaxCalculateRequest {
  return record(value) && keys(value, [
    'productId','partyId','legalEntityId','currencyCode','amountMinor','quantityScaled',
    'quantityScale','at','transactionType','movement','countryCode','regionCode',
    'cityCode','jurisdictionCode','priceTaxIncluded'
  ]) && hId(value.productId) && hNullableId(value.partyId) && hNullableId(value.legalEntityId) &&
    typeof value.currencyCode === 'string' && /^[A-Z]{3}$/.test(value.currencyCode) &&
    hMinor(value.amountMinor, false) && hMinor(value.quantityScaled, true) &&
    hInt(value.quantityScale, 0, 12) && hDate(value.at) &&
    oneOf(value.transactionType, ['SALE','PURCHASE'] as const) &&
    oneOf(value.movement, ['DOMESTIC','IMPORT','EXPORT'] as const) &&
    hCountry(value.countryCode) && hNullableLocation(value.regionCode) &&
    hNullableLocation(value.cityCode) && hNullableLocation(value.jurisdictionCode) &&
    hBool(value.priceTaxIncluded)
}
