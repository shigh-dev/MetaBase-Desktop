import {defineRpcOperation,type RpcOperation} from '../../platform/ipc/rpc-router'
import {TRADE_RETURN_METHODS as M,isPaperReturnQuery,isPaperSourceQuery} from '../../../shared/contracts/trade-returns'
import {isPaperReturnPreview,isPaperReturnPost,isPaperReturnCorrection} from '../../../shared/contracts/legacy-trade-evidence'
import {tradeReturnsService as s} from './trade-returns.service'
import {TRADE_RETURNS_GATE as policy} from './trade-returns.access'
export const tradeReturnsOperations:readonly RpcOperation[]=[
 defineRpcOperation({method:M.PREVIEW,access:'session',policy,validate:isPaperReturnPreview,handle:s.preview}),
 defineRpcOperation({method:M.POST,access:'session',policy,validate:isPaperReturnPost,handle:s.post}),
 defineRpcOperation({method:M.CORRECT,access:'session',policy,validate:isPaperReturnCorrection,handle:s.correct}),
 defineRpcOperation({method:M.HISTORY,access:'session',policy,validate:isPaperReturnQuery,handle:s.history}),
 defineRpcOperation({method:M.SOURCES,access:'session',policy,validate:isPaperSourceQuery,handle:s.sources})
]
