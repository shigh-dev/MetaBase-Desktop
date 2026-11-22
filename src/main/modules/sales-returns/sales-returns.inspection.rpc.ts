// src\main\modules\sales-returns\sales-returns.inspection.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { SALES_RETURNS_RPC_GATE } from './sales-returns.access'
import { SALES_RETURN_INSPECTION_METHODS, isSalesReturnInspectionRequest,
  isSalesReturnStockRequest } from
  '../../../shared/contracts/sales/sales-returns/sales-return-inspection'
import { salesReturnInspectionService } from './sales-returns.inspection.service'
import { salesReturnStockService } from './sales-returns.stock.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: SALES_RETURN_INSPECTION_METHODS.INSPECT,
    access: 'session', policy: SALES_RETURNS_RPC_GATE,
    validate: isSalesReturnInspectionRequest,
    handle: (context, input) => salesReturnInspectionService.inspect(context, input) }),
  defineRpcOperation({ method: SALES_RETURN_INSPECTION_METHODS.STOCK_PREVIEW,
    access: 'session', policy: SALES_RETURNS_RPC_GATE,
    validate: isSalesReturnStockRequest,
    handle: (context, input) => salesReturnStockService.preview(context, input) }),
  defineRpcOperation({ method: SALES_RETURN_INSPECTION_METHODS.STOCK_POST,
    access: 'session', policy: SALES_RETURNS_RPC_GATE,
    validate: isSalesReturnStockRequest,
    handle: (context, input) => salesReturnStockService.post(context, input) })
]
export default operations
