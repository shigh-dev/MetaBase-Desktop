// src/shared/contracts/dashboard/dashboard.ts

export const DASHBOARD_METHODS = {
  CONTEXT: 'dashboard.overview.context',
  SNAPSHOT: 'dashboard.overview.snapshot',
  BRANCH_ANALYTICS: 'dashboard.branches.read',
  ANALYTICS: 'dashboard.analytics.read',
  ALERTS: 'dashboard.alerts.read',
  UPDATE_ALERT_SETTINGS: 'dashboard.alerts.settings.update',
  ACTIVITY: 'dashboard.activity.read'
} as const

export const DASHBOARD_PERIOD_PRESETS = [
  'TODAY', 'YESTERDAY', 'LAST_7_DAYS', 'THIS_MONTH', 'THIS_YEAR'
] as const

export type DashboardPeriodPreset = typeof DASHBOARD_PERIOD_PRESETS[number]

export type DashboardPeriodSelection =
  | { readonly kind: DashboardPeriodPreset }
  | { readonly kind: 'CUSTOM'; readonly fromDate: string; readonly toDate: string }

export interface DashboardBranchScope {
  readonly legalEntityId: string
  readonly branchId: string
}

export interface DashboardContextRequest extends DashboardBranchScope {
  readonly period: DashboardPeriodSelection
}

export interface DashboardResolvedPeriod {
  readonly kind: DashboardPeriodSelection['kind']
  readonly calendar: 'GREGORIAN'
  readonly timeZone: string
  readonly fromDate: string
  readonly toDate: string
  readonly fromInclusive: string
  readonly toExclusive: string
}

export interface DashboardContextResult extends DashboardBranchScope {
  readonly period: DashboardResolvedPeriod
  readonly asOfUtc: string
}

export const DASHBOARD_MAX_PERIOD_DAYS = 366

const DAY_MS = 86_400_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const DATE = /^(?:19[0-9]{2}|[2-9][0-9]{3})-\d{2}-\d{2}$/

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key))
}

export function isDashboardId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

export function isDashboardDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE.test(value) || value >= '9999-01-01') return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function isDashboardPeriodSelection(value: unknown): value is DashboardPeriodSelection {
  if (!isRecord(value)) return false
  if (value.kind === 'CUSTOM') {
    if (!hasExactKeys(value, ['kind', 'fromDate', 'toDate']) ||
      !isDashboardDate(value.fromDate) || !isDashboardDate(value.toDate)) return false
    const days = (Date.parse(value.toDate) - Date.parse(value.fromDate)) / DAY_MS + 1
    return days >= 1 && days <= DASHBOARD_MAX_PERIOD_DAYS
  }
  return hasExactKeys(value, ['kind']) &&
    DASHBOARD_PERIOD_PRESETS.some(kind => kind === value.kind)
}

export function isDashboardContextRequest(value: unknown): value is DashboardContextRequest {
  return isRecord(value) && hasExactKeys(value, ['legalEntityId', 'branchId', 'period']) &&
    isDashboardId(value.legalEntityId) && isDashboardId(value.branchId) &&
    isDashboardPeriodSelection(value.period)
}

export type DashboardUnavailableReason = 'SOURCE_NOT_VERIFIED' | 'INCOMPLETE_SOURCE' | 'UNSUPPORTED_SCOPE' | 'CONFIGURATION_REQUIRED'

export type DashboardMetric<T> =
  | { readonly status: 'READY'; readonly value: T }
  | { readonly status: 'DENIED' }
  | { readonly status: 'UNAVAILABLE'; readonly reason: DashboardUnavailableReason }

export interface DashboardCurrencyAmount {
  readonly currencyCode: string
  readonly minorUnits: number
  readonly amountMinor: string
}

export type DashboardMoney = DashboardMetric<readonly DashboardCurrencyAmount[]>
export type DashboardCount = DashboardMetric<number>

export interface DashboardCustomerCounts {
  readonly scope: 'TENANT'
  readonly total: number
  readonly active: number
  readonly newInPeriod: number
}

export interface DashboardKpis {
  readonly netSales: DashboardMoney
  readonly grossProfit: DashboardMoney
  readonly purchases: DashboardMoney
  readonly cashBalance: DashboardMoney
  readonly totalCustomers: DashboardMetric<DashboardCustomerCounts>
  readonly inventoryValue: DashboardMoney
  readonly receivables: DashboardMoney
  readonly payables: DashboardMoney
  readonly salesTransactions: DashboardCount
}

export interface DashboardComparisonWindow {
  readonly previousFromDate: string
  readonly previousToDate: string
  readonly previousFromInclusive: string
  readonly previousToExclusive: string
  readonly currentToExclusive: string
  readonly partialDay: boolean
}

export interface DashboardComparison extends DashboardComparisonWindow {
  readonly netSales: DashboardMoney
  readonly grossProfit: DashboardMoney
  readonly purchases: DashboardMoney
  readonly newCustomers: DashboardCount
  readonly salesTransactions: DashboardCount
}

export interface DashboardSnapshot extends DashboardContextResult {
  readonly kpis: DashboardKpis
  readonly comparison: DashboardComparison | null
}

export function dashboardReady<T>(value: T): DashboardMetric<T> {
  return { status: 'READY', value }
}

export function dashboardDenied(): DashboardMetric<never> {
  return { status: 'DENIED' }
}

export function dashboardUnavailable(reason: DashboardUnavailableReason): DashboardMetric<never> {
  return { status: 'UNAVAILABLE', reason }
}

export interface DashboardTrendPoint {
  readonly fromDate: string
  readonly toDate: string
  readonly sales: DashboardMoney
  readonly purchases: DashboardMoney
  readonly profit: DashboardMoney
  readonly customers: DashboardCount
}

export interface DashboardRankedAmount extends DashboardCurrencyAmount {
  readonly id: string
  readonly name: string
}

export interface DashboardAnalytics extends DashboardContextResult {
  readonly trend: readonly DashboardTrendPoint[]
  readonly topProducts: DashboardMetric<readonly DashboardRankedAmount[]>
  readonly paymentMethods: DashboardMetric<readonly DashboardRankedAmount[]>
}

export type DashboardAlertKind = 'outOfStock' | 'lowStock' | 'expired' | 'expiringSoon' | 'overdueReceivables' | 'overduePayables' | 'openTills' | 'incompleteDocuments' | 'pendingApproval'
export type DashboardDestination = 'sales' | 'purchasing' | 'products' | 'newProduct' | 'parties' | 'payments' | 'pos' | 'inventory' | 'reports' | 'salesReturns' | 'purchaseReturns'
export interface DashboardAlert {
  readonly kind: DashboardAlertKind
  readonly count: DashboardCount
  readonly destination?: DashboardDestination
}
export interface DashboardAlertSettings {
  readonly lowStockUnits: number | null
  readonly expiryWarningDays: number | null
}

export interface DashboardAlertConfiguration extends DashboardAlertSettings {
  readonly version: number
}

export interface DashboardAlertSettingsRequest extends DashboardBranchScope, DashboardAlertConfiguration {}

export interface DashboardAlertSettingsResult extends DashboardBranchScope {
  readonly configuration: DashboardAlertConfiguration
  readonly changed: boolean
}

export const DASHBOARD_MAX_LOW_STOCK_UNITS = 1_000_000
export const DASHBOARD_MAX_EXPIRY_WARNING_DAYS = 365

function isOptionalThreshold(value: unknown, maximum: number): value is number | null {
  return value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= maximum)
}

export function isDashboardAlertSettings(value: unknown): value is DashboardAlertSettings {
  return isRecord(value) && hasExactKeys(value, ['lowStockUnits', 'expiryWarningDays']) &&
    isOptionalThreshold(value.lowStockUnits, DASHBOARD_MAX_LOW_STOCK_UNITS) &&
    isOptionalThreshold(value.expiryWarningDays, DASHBOARD_MAX_EXPIRY_WARNING_DAYS)
}

export function isDashboardAlertSettingsRequest(value: unknown): value is DashboardAlertSettingsRequest {
  return isRecord(value) && hasExactKeys(value, ['legalEntityId', 'branchId', 'version', 'lowStockUnits', 'expiryWarningDays']) &&
    isDashboardId(value.legalEntityId) && isDashboardId(value.branchId) &&
    typeof value.version === 'number' && Number.isSafeInteger(value.version) && value.version >= 1 && value.version < 2_147_483_647 &&
    isDashboardAlertSettings({ lowStockUnits: value.lowStockUnits, expiryWarningDays: value.expiryWarningDays })
}

export interface DashboardAlertsResult extends DashboardContextResult {
  readonly configuration: DashboardAlertConfiguration | null
  readonly canConfigure: boolean
  readonly nextRefreshAtUtc: string | null
  readonly alerts: readonly DashboardAlert[]
}
export type DashboardActivityKind = 'sale' | 'salesReturn' | 'purchase' | 'purchaseReturn' | 'receipt' | 'payment' | 'customerCreated' | 'inventoryMovement' | 'pos'
export interface DashboardActivityItem {
  readonly id: string
  readonly kind: DashboardActivityKind
  readonly reference: string | null
  readonly occurredAt: string
  readonly destination: DashboardDestination
}
export type DashboardActionKind = 'newSale' | 'newPurchase' | 'newProduct' | 'newCustomer' | 'receivePayment' | 'makePayment' | 'pos' | 'inventory' | 'reports'
export interface DashboardAction {
  readonly kind: DashboardActionKind
  readonly destination: DashboardDestination
}
export interface DashboardActivityResult extends DashboardContextResult {
  readonly items: readonly DashboardActivityItem[]
  readonly actions: readonly DashboardAction[]
  readonly restricted: boolean
}

export interface DashboardBranchMetrics {
  readonly netSales: DashboardMoney
  readonly purchases: DashboardMoney
  readonly grossProfit: DashboardMoney
  readonly salesTransactions: DashboardCount
}

export interface DashboardBranchAnalyticsRow extends DashboardBranchScope {
  readonly name: string
  readonly code: string
  readonly metrics: DashboardBranchMetrics
}

export interface DashboardBranchAnalytics extends DashboardContextResult {
  readonly branches: readonly DashboardBranchAnalyticsRow[]
  readonly totals: DashboardBranchMetrics
}
