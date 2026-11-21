// src\main\modules\purchasing\purchasing.receipts.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { GOODS_RECEIPT_DRAFT_METHODS, isGoodsReceiptDraftListRequest,
  isGoodsReceiptDraftIdRequest,
  isCreateGoodsReceiptDraftRequest } from '../../../shared/contracts/goods-receipt-drafts'
import { PURCHASING_RPC_GATE_PERMISSION } from './purchasing.rpc-policy'
import { purchasingReceiptsService } from './purchasing.receipts.service'

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: GOODS_RECEIPT_DRAFT_METHODS.LIST, access: 'session',
    policy: PURCHASING_RPC_GATE_PERMISSION, validate: isGoodsReceiptDraftListRequest,
    handle: (context, request) => purchasingReceiptsService.list(context, request)
  }),
  defineRpcOperation({
    method: GOODS_RECEIPT_DRAFT_METHODS.GET, access: 'session',
    policy: PURCHASING_RPC_GATE_PERMISSION, validate: isGoodsReceiptDraftIdRequest,
    handle: (context, request) => purchasingReceiptsService.get(context, request)
  }),
  defineRpcOperation({
    method: GOODS_RECEIPT_DRAFT_METHODS.CREATE, access: 'session',
    policy: PURCHASING_RPC_GATE_PERMISSION, validate: isCreateGoodsReceiptDraftRequest,
    handle: (context, request) => purchasingReceiptsService.create(context, request)
  })
]

export default operations
