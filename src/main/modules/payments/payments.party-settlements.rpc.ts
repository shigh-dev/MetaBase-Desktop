import { defineRpcOperation,type RpcOperation } from '../../platform/ipc/rpc-router'
import { PARTY_SETTLEMENT_METHODS as M,isPartySettlementAccountQuery,isPartySettlementTargetQuery,isPartySettlementHistoryQuery,isPartySettlementOptionsRequest,isPartySettlementPost,isPartySettlementReverse } from '../../../shared/contracts/payments/party-settlements'
import { PAYMENT_HISTORY_METHODS as H,isPaymentHistoryQuery,isPaymentHistoryPartyQuery,isPaymentHistoryReportQuery } from '../../../shared/contracts/payments/payment-history'
import { paymentHistoryService } from './payments.history-query.service'
import { PAYMENTS_RPC_GATE_PERMISSION as policy } from './payments.access'
import { partySettlementService as s } from './payments.party-settlements.service'
const operations:readonly RpcOperation[]=[
 defineRpcOperation({method:H.LIST,access:'session',policy,validate:isPaymentHistoryQuery,handle:paymentHistoryService.list}),
 defineRpcOperation({method:H.REPORT,access:'session',policy,validate:isPaymentHistoryReportQuery,handle:paymentHistoryService.report}),
 defineRpcOperation({method:H.PARTIES,access:'session',policy,validate:isPaymentHistoryPartyQuery,handle:paymentHistoryService.parties}),
 defineRpcOperation({method:M.ACCOUNTS,access:'session',policy,validate:isPartySettlementAccountQuery,handle:s.accounts}),
 defineRpcOperation({method:M.TARGETS,access:'session',policy,validate:isPartySettlementTargetQuery,handle:s.targets}),
 defineRpcOperation({method:M.HISTORY,access:'session',policy,validate:isPartySettlementHistoryQuery,handle:s.history}),
 defineRpcOperation({method:M.OPTIONS,access:'session',policy,validate:isPartySettlementOptionsRequest,handle:s.options}),
 defineRpcOperation({method:M.POST,access:'session',policy,validate:isPartySettlementPost,handle:s.post}),
 defineRpcOperation({method:M.REVERSE,access:'session',policy,validate:isPartySettlementReverse,handle:s.reverse})
]
export default operations
