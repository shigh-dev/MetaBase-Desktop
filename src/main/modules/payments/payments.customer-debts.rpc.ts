// src/main/modules/payments/payments.customer-debts.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { CUSTOMER_DEBT_METHODS as M,isDebtList,isDebtScope,isDebtPost,isDebtPrint } from '../../../shared/contracts/payments/customer-debts'
import { PAYMENTS_RPC_GATE_PERMISSION as policy } from './payments.access'
import { customerDebtsService as s } from './payments.customer-debts.service'
import { printDebtReceipt } from './payments.receipt.print'
const operations:readonly RpcOperation[]=[
 defineRpcOperation({method:M.LIST,access:'session',policy,validate:isDebtList,handle:(ctx,q)=>s.list(ctx,q)}),
 defineRpcOperation({method:M.DETAIL,access:'session',policy,validate:isDebtScope,handle:(ctx,q)=>s.detail(ctx,q)}),
 defineRpcOperation({method:M.POST,access:'session',policy,validate:isDebtPost,handle:(ctx,q)=>s.post(ctx,q)}),
 defineRpcOperation({method:M.PRINT,access:'session',policy,validate:isDebtPrint,handle:printDebtReceipt}),
 defineRpcOperation({method:M.CASH,access:'session',policy,validate:isDebtList,handle:(ctx,q)=>s.cash(ctx,q)})
]
export default operations
