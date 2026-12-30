// src/main/modules/purchasing/purchasing.direct.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { PURCHASE_DIRECT_METHOD, isDirectPurchaseRequest, PURCHASE_DIRECT_CASH_METHOD, isDirectPurchaseCashRequest } from '../../../shared/contracts/purchase-direct'
import { PURCHASING_RPC_GATE_PERMISSION } from './purchasing.rpc-policy'
import { executeDirectPurchase, readDirectPurchaseCash } from './purchasing.direct.service'
const operations: readonly RpcOperation[] = [defineRpcOperation({ method: PURCHASE_DIRECT_METHOD,
  access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
  validate: isDirectPurchaseRequest, handle: executeDirectPurchase }),
  defineRpcOperation({ method: PURCHASE_DIRECT_CASH_METHOD, access: 'session', policy: PURCHASING_RPC_GATE_PERMISSION,
    validate: isDirectPurchaseCashRequest, handle: readDirectPurchaseCash })]
export default operations
