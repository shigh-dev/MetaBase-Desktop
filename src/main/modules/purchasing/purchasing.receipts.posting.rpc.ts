// src\main\modules\purchasing\purchasing.receipts.posting.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { GOODS_RECEIPT_POST_METHODS,
  isPostGoodsReceiptRequest } from '../../../shared/contracts/goods-receipt-posting'
import { PURCHASING_RPC_GATE_PERMISSION } from './purchasing.rpc-policy'
import { purchasingReceiptPostingService } from './purchasing.receipts.posting.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: GOODS_RECEIPT_POST_METHODS.POST,
    access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isPostGoodsReceiptRequest,
    handle: (context, request) => purchasingReceiptPostingService.post(context, request) })
]

export default operations
