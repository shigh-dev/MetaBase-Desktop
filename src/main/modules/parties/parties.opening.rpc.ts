import { defineRpcOperation,type RpcOperation } from '../../platform/ipc/rpc-router'
import { PARTY_OPENING_METHODS,isPartyOpeningScope,isPartyOpeningList,isPartyOpeningPost,isPartyOpeningReverse } from '../../../shared/contracts/party-opening'
import { PARTIES_PERMISSIONS } from './parties.permissions'
import { partyOpeningService } from './parties.opening.service'
import { PARTY_FINANCIAL_METHODS,isPartyDirectoryRequest,isPartyStatementRequest } from '../../../shared/contracts/party-financial-account'
import { partyFinancialAccountService } from './parties.financial-account.service'
const operations:readonly RpcOperation[]=[
  defineRpcOperation({method:PARTY_FINANCIAL_METHODS.DIRECTORY,access:'session',policy:PARTIES_PERMISSIONS.SENSITIVE_VIEW,validate:isPartyDirectoryRequest,handle:partyFinancialAccountService.directory}),
  defineRpcOperation({method:PARTY_FINANCIAL_METHODS.STATEMENT,access:'session',policy:PARTIES_PERMISSIONS.SENSITIVE_VIEW,validate:isPartyStatementRequest,handle:partyFinancialAccountService.statement}),
  defineRpcOperation({method:PARTY_OPENING_METHODS.OPTIONS,access:'session',policy:PARTIES_PERMISSIONS.SENSITIVE_MANAGE,validate:isPartyOpeningScope,handle:partyOpeningService.options}),
  defineRpcOperation({method:PARTY_OPENING_METHODS.LIST,access:'session',policy:PARTIES_PERMISSIONS.SENSITIVE_VIEW,validate:isPartyOpeningList,handle:partyOpeningService.list}),
  defineRpcOperation({method:PARTY_OPENING_METHODS.POST,access:'session',policy:PARTIES_PERMISSIONS.SENSITIVE_MANAGE,validate:isPartyOpeningPost,handle:partyOpeningService.post}),
  defineRpcOperation({method:PARTY_OPENING_METHODS.REVERSE,access:'session',policy:PARTIES_PERMISSIONS.SENSITIVE_MANAGE,validate:isPartyOpeningReverse,handle:partyOpeningService.reverse})
]
export default operations
