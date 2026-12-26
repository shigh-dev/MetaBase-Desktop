import { defineRpcOperation,type RpcOperation } from '../../platform/ipc/rpc-router'
import { PARTY_ANALYTICS_METHOD,isPartyAnalyticsRequest } from '../../../shared/contracts/party-analytics'
import { PARTIES_PERMISSIONS } from './parties.permissions'
import { readPartyAnalytics } from './parties.analytics.service'
const operations:readonly RpcOperation[]=[defineRpcOperation({
  method:PARTY_ANALYTICS_METHOD,access:'session',policy:PARTIES_PERMISSIONS.SENSITIVE_VIEW,
  validate:isPartyAnalyticsRequest,handle:readPartyAnalytics
})]
export default operations
