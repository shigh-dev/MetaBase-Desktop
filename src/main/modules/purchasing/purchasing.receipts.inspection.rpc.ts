// src\main\modules\purchasing\purchasing.receipts.inspection.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { GOODS_RECEIPT_INSPECTION_METHODS,
  isInspectGoodsReceiptRequest } from '../../../shared/contracts/goods-receipt-inspections'
import { PURCHASING_RPC_GATE_PERMISSION } from './purchasing.rpc-policy'
import { purchasingReceiptInspectionService } from './purchasing.receipts.inspection.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: GOODS_RECEIPT_INSPECTION_METHODS.INSPECT,
    access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isInspectGoodsReceiptRequest,
    handle: (context, request) => purchasingReceiptInspectionService.inspect(context, request) })
]

export default operations
