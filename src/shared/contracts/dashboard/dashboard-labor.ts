import { isDashboardContextRequest } from './dashboard'
import { isAnalyticsRecord, isInvoiceAnalyticsQuery } from '../invoice-analytics'
import type { InvoiceAnalyticsQuery } from '../invoice-analytics'
export const DASHBOARD_LABOR_METHOD = 'dashboard.labor.read'
export function isDashboardLaborRequest(v: unknown): v is InvoiceAnalyticsQuery {
  return isAnalyticsRecord(v) && Object.keys(v).length===7 &&
    isDashboardContextRequest({ legalEntityId:v.legalEntityId,branchId:v.branchId,period:v.period }) &&
    isInvoiceAnalyticsQuery(v)
}
