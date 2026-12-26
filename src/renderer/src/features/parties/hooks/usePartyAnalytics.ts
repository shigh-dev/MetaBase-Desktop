import { PARTY_ANALYTICS_METHOD,isPartyAnalyticsRequest,isPartyAnalyticsResult } from '../../../../../shared/contracts/party-analytics'
import type { PartyAnalyticsRequest,PartyAnalyticsResult } from '../../../../../shared/contracts/party-analytics'
import { useInvoiceAnalyticsResource } from '../../workspace/dashboard/hooks/useDashboardLabor'
export function usePartyAnalytics(query:PartyAnalyticsRequest|null,identity:string){
  return useInvoiceAnalyticsResource<PartyAnalyticsRequest,PartyAnalyticsResult>(PARTY_ANALYTICS_METHOD,query&&isPartyAnalyticsRequest(query)?query:null,identity,isPartyAnalyticsResult)
}
