import { isDashboardId } from './dashboard/dashboard'
import { isCurrencyCode, isCurrencyMinorUnits } from './money'
import type { DashboardContextRequest, DashboardContextResult, DashboardCurrencyAmount } from './dashboard/dashboard'

export type InvoiceAnalyticsKind = 'ALL' | 'SALE' | 'PURCHASE'
export interface InvoiceAnalyticsQuery extends DashboardContextRequest {
  readonly kind: InvoiceAnalyticsKind
  readonly page: number
  readonly pageSize: number
  readonly search: string
}
export interface InvoiceAnalyticsRow {
  readonly id: string
  readonly kind: Exclude<InvoiceAnalyticsKind,'ALL'>
  readonly branchId: string
  readonly branchName: string
  readonly invoiceCode: string
  readonly partyName: string
  readonly date: string
  readonly itemCount: number
  readonly quantities: readonly { unit: string; scaled: string; scale: number }[]
  readonly currencyCode: string
  readonly minorUnits: number
  readonly goodsMinor: string
  readonly laborMinor: string
  readonly totalMinor: string
  readonly paidMinor: string | null
  readonly returnedMinor: string | null
  readonly refundedMinor: string | null
  readonly outstandingMinor: string | null
  readonly creditMinor: string | null
  /** Only the authorized single-party report includes these account balances. */
  readonly accountBeforeMinor?: string | null
  readonly accountCurrentMinor?: string | null
}
export interface InvoiceAnalyticsResult extends DashboardContextResult {
  readonly sales: readonly DashboardCurrencyAmount[]
  readonly purchases: readonly DashboardCurrencyAmount[]
  readonly salesLabor: readonly DashboardCurrencyAmount[]
  readonly purchaseLabor: readonly DashboardCurrencyAmount[]
  readonly saleCount: number
  readonly purchaseCount: number
  readonly branchCount: number
  readonly rows: readonly InvoiceAnalyticsRow[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
}
export const isAnalyticsRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
export const isAnalyticsAmount = (v: unknown): v is string => typeof v === 'string' && /^-?(?:0|[1-9]\d{0,29})$/.test(v)
export const isAnalyticsCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
export function isInvoiceAnalyticsQuery(v: unknown): v is InvoiceAnalyticsQuery {
  return isAnalyticsRecord(v) && (v.kind === 'ALL' || v.kind === 'SALE' || v.kind === 'PURCHASE') &&
    isAnalyticsCount(v.page) && v.page >= 1 && v.page <= 10000 &&
    isAnalyticsCount(v.pageSize) && v.pageSize >= 1 && v.pageSize <= 20 &&
    typeof v.search === 'string' && v.search.length <= 100
}
export function isAnalyticsMoney(v: unknown): v is readonly DashboardCurrencyAmount[] {
  return Array.isArray(v) && v.length <= 100 && v.every(r => isAnalyticsRecord(r) &&
    isCurrencyCode(r.currencyCode) && isCurrencyMinorUnits(r.minorUnits) && isAnalyticsAmount(r.amountMinor)) &&
    new Set(v.map(r=>r.currencyCode)).size === v.length
}
export function isInvoiceAnalyticsResult(v: unknown, q: InvoiceAnalyticsQuery): v is InvoiceAnalyticsResult {
  if (!isAnalyticsRecord(v) || v.legalEntityId !== q.legalEntityId || v.branchId !== q.branchId ||
    !isAnalyticsRecord(v.period) || v.period.kind !== q.period.kind || typeof v.period.timeZone !== 'string' ||
    typeof v.asOfUtc !== 'string' || !Number.isFinite(Date.parse(v.asOfUtc)) ||
    v.page !== q.page || v.pageSize !== q.pageSize || !isAnalyticsCount(v.total) ||
    !isAnalyticsCount(v.saleCount) || !isAnalyticsCount(v.purchaseCount) || !isAnalyticsCount(v.branchCount) ||
    ![v.sales,v.purchases,v.salesLabor,v.purchaseLabor].every(isAnalyticsMoney) ||
    !Array.isArray(v.rows) || v.rows.length > q.pageSize) return false
  return v.rows.every(r => {
    if (!isAnalyticsRecord(r) || !isDashboardId(r.id) || !isDashboardId(r.branchId) ||
      (r.kind !== 'SALE' && r.kind !== 'PURCHASE') || (q.kind !== 'ALL' && q.kind !== r.kind) ||
      ![r.branchName,r.invoiceCode,r.partyName,r.date].every(x => typeof x === 'string') || typeof r.date !== 'string' || !Number.isFinite(Date.parse(r.date)) ||
      !isAnalyticsCount(r.itemCount) || !Array.isArray(r.quantities) || r.quantities.length>100 || !r.quantities.every(unit=>isAnalyticsRecord(unit)&&typeof unit.unit==='string'&&unit.unit.length<=512&&isAnalyticsAmount(unit.scaled)&&BigInt(unit.scaled)>0n&&isAnalyticsCount(unit.scale)&&unit.scale<=12) || !isCurrencyCode(r.currencyCode) || !isCurrencyMinorUnits(r.minorUnits) ||
      !isAnalyticsAmount(r.goodsMinor) || !isAnalyticsAmount(r.laborMinor) || !isAnalyticsAmount(r.totalMinor) ||
      BigInt(r.goodsMinor) < 0n || BigInt(r.laborMinor) < 0n || BigInt(r.goodsMinor) + BigInt(r.laborMinor) !== BigInt(r.totalMinor)) return false
    if([r.accountBeforeMinor,r.accountCurrentMinor].some(x=>x!==undefined&&x!==null&&!isAnalyticsAmount(x)))return false
    const values=[r.paidMinor,r.returnedMinor,r.refundedMinor,r.outstandingMinor,r.creditMinor]
    if (values.every(x=>x===null)) return true
    if (!values.every(x=>isAnalyticsAmount(x) && BigInt(x)>=0n)) return false
    return BigInt(r.totalMinor)-BigInt(r.paidMinor as string)-BigInt(r.returnedMinor as string)+BigInt(r.refundedMinor as string) === BigInt(r.outstandingMinor as string)-BigInt(r.creditMinor as string)
  })
}
