import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import { STOCK_COUNT_METHODS, isStockCountListRequest,
  isStockCountIdRequest, isStockCountLineListRequest
} from '../../../shared/contracts/stock-adjustments-counts'
import { INVENTORY_COUNT_WORKFLOW_METHODS,
  isInventoryCountCreateRequest, isInventoryCountVersionRequest,
  isInventoryCountMeasureRequest, isInventoryCountReviewRequest
} from '../../../shared/contracts/inventory-count-workflow'
import { INVENTORY_RPC_GATE_PERMISSION } from './inventory.rpc-policy'
import { inventoryCountsService } from './inventory.counts.service'

const policy = INVENTORY_RPC_GATE_PERMISSION
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: STOCK_COUNT_METHODS.LIST,
    access: 'session', policy, validate: isStockCountListRequest,
    handle: (context, input) => inventoryCountsService.list(context, input) }),
  defineRpcOperation({ method: STOCK_COUNT_METHODS.GET,
    access: 'session', policy, validate: isStockCountIdRequest,
    handle: (context, input) => inventoryCountsService.get(context, input) }),
  defineRpcOperation({ method: STOCK_COUNT_METHODS.LINES,
    access: 'session', policy, validate: isStockCountLineListRequest,
    handle: (context, input) => inventoryCountsService.lines(context, input) }),
  defineRpcOperation({ method: INVENTORY_COUNT_WORKFLOW_METHODS.CREATE,
    access: 'session', policy, validate: isInventoryCountCreateRequest,
    handle: (context, input) => inventoryCountsService.create(context, input) }),
  defineRpcOperation({ method: INVENTORY_COUNT_WORKFLOW_METHODS.START,
    access: 'session', policy, validate: isInventoryCountVersionRequest,
    handle: (context, input) => inventoryCountsService.start(context, input) }),
  defineRpcOperation({ method: INVENTORY_COUNT_WORKFLOW_METHODS.MEASURE,
    access: 'session', policy, validate: isInventoryCountMeasureRequest,
    handle: (context, input) => inventoryCountsService.measure(context, input) }),
  defineRpcOperation({ method: INVENTORY_COUNT_WORKFLOW_METHODS.REVIEW,
    access: 'session', policy, validate: isInventoryCountReviewRequest,
    handle: (context, input) => inventoryCountsService.review(context, input) }),
  defineRpcOperation({ method: INVENTORY_COUNT_WORKFLOW_METHODS.SUBMIT,
    access: 'session', policy, validate: isInventoryCountVersionRequest,
    handle: (context, input) => inventoryCountsService.submit(context, input) }),
  defineRpcOperation({ method: INVENTORY_COUNT_WORKFLOW_METHODS.APPROVE,
    access: 'session', policy, validate: isInventoryCountVersionRequest,
    handle: (context, input) => inventoryCountsService.approve(context, input) }),
  defineRpcOperation({ method: INVENTORY_COUNT_WORKFLOW_METHODS.POST,
    access: 'session', policy, validate: isInventoryCountVersionRequest,
    handle: (context, input) => inventoryCountsService.post(context, input) })
]
export default operations
