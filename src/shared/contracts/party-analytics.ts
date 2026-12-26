import { isDashboardId } from './dashboard/dashboard'
import type { DashboardCurrencyAmount } from './dashboard/dashboard'
import { isDashboardLaborRequest } from './dashboard/dashboard-labor'
import { isAnalyticsRecord, isAnalyticsMoney, isInvoiceAnalyticsResult } from './invoice-analytics'
import type { InvoiceAnalyticsQuery, InvoiceAnalyticsResult } from './invoice-analytics'
export const PARTY_ANALYTICS_METHOD = 'parties.analytics.read'
export interface PartyAnalyticsRequest extends InvoiceAnalyticsQuery { readonly partyId: string }
export interface PartyAnalyticsResult extends InvoiceAnalyticsResult {
  readonly partyId: string
  readonly received: readonly DashboardCurrencyAmount[]
  readonly paid: readonly DashboardCurrencyAmount[]
  readonly salesReturns: readonly DashboardCurrencyAmount[]
  readonly purchaseReturns: readonly DashboardCurrencyAmount[]
  readonly receivables: readonly DashboardCurrencyAmount[]
  readonly payables: readonly DashboardCurrencyAmount[]
}
export function isPartyAnalyticsRequest(v: unknown): v is PartyAnalyticsRequest {
  if (!isAnalyticsRecord(v) || !isDashboardId(v.partyId)) return false
  const {partyId:_,...rest}=v
  return isDashboardLaborRequest(rest)
}
export function isPartyAnalyticsResult(v: unknown,q:PartyAnalyticsRequest):v is PartyAnalyticsResult {
  return isAnalyticsRecord(v) && v.partyId===q.partyId && isInvoiceAnalyticsResult(v,q) &&
    [v.received,v.paid,v.salesReturns,v.purchaseReturns,v.receivables,v.payables].every(isAnalyticsMoney) &&
    v.rows.every(row=>row.branchId===q.branchId)
}
