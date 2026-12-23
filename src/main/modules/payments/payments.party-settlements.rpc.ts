import { defineRpcOperation,type RpcOperation } from '../../platform/ipc/rpc-router'
import { PARTY_SETTLEMENT_METHODS as M,isPartySettlementAccountQuery,isPartySettlementTargetQuery,isPartySettlementHistoryQuery,isPartySettlementOptionsRequest,isPartySettlementPost,isPartySettlementReverse } from '../../../shared/contracts/payments/party-settlements'
import { PAYMENTS_RPC_GATE_PERMISSION as policy } from './payments.access'
import { partySettlementService as s } from './payments.party-settlements.service'
const operations:readonly RpcOperation[]=[
 defineRpcOperation({method:M.ACCOUNTS,access:'session',policy,validate:isPartySettlementAccountQuery,handle:s.accounts}),
 defineRpcOperation({method:M.TARGETS,access:'session',policy,validate:isPartySettlementTargetQuery,handle:s.targets}),
 defineRpcOperation({method:M.HISTORY,access:'session',policy,validate:isPartySettlementHistoryQuery,handle:s.history}),
 defineRpcOperation({method:M.OPTIONS,access:'session',policy,validate:isPartySettlementOptionsRequest,handle:s.options}),
 defineRpcOperation({method:M.POST,access:'session',policy,validate:isPartySettlementPost,handle:s.post}),
 defineRpcOperation({method:M.REVERSE,access:'session',policy,validate:isPartySettlementReverse,handle:s.reverse})
]
export default operations
