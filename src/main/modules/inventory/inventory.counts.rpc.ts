
// src/main/modules/inventory/inventory.counts.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  STOCK_COUNT_METHODS,
  isStockCountListRequest,
  isStockCountIdRequest,
  isStockCountLineListRequest
} from '../../../shared/contracts/stock-adjustments-counts'
import {
  INVENTORY_COUNT_WORKFLOW_METHODS,
  isInventoryCountVersionRequest,
  isInventoryCountMeasureRequest,
  isInventoryCountReviewRequest
} from '../../../shared/contracts/inventory-count-workflow'
import {
  INVENTORY_OWNER_COUNT_METHODS,
  isOwnerCountPolicyRequest,
  isOwnerCountPostRequest
} from '../../../shared/contracts/inventory-owner-count'
import {
  INVENTORY_OPENING_METHODS,
  isInventoryCountIntakeRequest,
  isStockResetRequest,
  isStockReductionRequest,
  isInventoryOpeningRequest,
  isInventoryOpeningOptionsRequest,
  isInventoryOpeningBatchRequest
} from '../../../shared/contracts/inventory-opening'
import { INVENTORY_RPC_GATE_PERMISSION } from './inventory.rpc-policy'
import { inventoryCountsService } from './inventory.counts.service'
import { inventoryOpeningService } from './inventory.opening.service'
import { inventoryOwnerCountService } from './inventory.owner-count.service'

import { isInventoryBranchScope, hasExactInventoryKeys, isInventoryRecord, type InventoryBranchScope } from '../../../shared/contracts/inventory-validation'

const policy = INVENTORY_RPC_GATE_PERMISSION

const operations: readonly RpcOperation[] = [
  defineRpcOperation({
    method: INVENTORY_OPENING_METHODS.REDUCE, access: 'session', policy, validate: isStockReductionRequest,
    handle: (context, input) => inventoryOpeningService.reduce(context, input)
  }),
  defineRpcOperation({
    method: INVENTORY_OPENING_METHODS.RESET,
    access: 'session', policy, validate: isStockResetRequest,
    handle: (context, input) => inventoryOpeningService.reset(context, input)
  }),
  defineRpcOperation({
    method: INVENTORY_OPENING_METHODS.CURRENCIES,
    access: 'session',
    policy,
    validate: (value: unknown): value is InventoryBranchScope => isInventoryRecord(value) && hasExactInventoryKeys(value, ['legalEntityId','branchId']) && isInventoryBranchScope(value),
    handle: (context, input) => inventoryOpeningService.currencies(context, input)
  }),
  defineRpcOperation({
    method: INVENTORY_OPENING_METHODS.OPTIONS,
    access: 'session',
    policy,
    validate: isInventoryOpeningOptionsRequest,
    handle: (context, input) =>
      inventoryOpeningService.options(context, input)
  }),

  defineRpcOperation({
    method: INVENTORY_OPENING_METHODS.CREATE_BATCH,
    access: 'session',
    policy,
    validate: isInventoryOpeningBatchRequest,
    handle: (context, input) =>
      inventoryOpeningService.createBatch(context, input)
  }),

  defineRpcOperation({
    method: INVENTORY_OWNER_COUNT_METHODS.POLICY,
    access: 'session',
    policy,
    validate: isOwnerCountPolicyRequest,
    handle: (context, input) =>
      inventoryOwnerCountService.policy(context, input)
  }),

  defineRpcOperation({
    method: INVENTORY_OWNER_COUNT_METHODS.POST,
    access: 'session',
    policy,
    validate: isOwnerCountPostRequest,
    handle: (context, input) =>
      inventoryOwnerCountService.post(context, input)
  }),

  defineRpcOperation({
    method: STOCK_COUNT_METHODS.LIST,
    access: 'session',
    policy,
    validate: isStockCountListRequest,
    handle: (context, input) =>
      inventoryCountsService.list(context, input)
  }),

  defineRpcOperation({
    method: STOCK_COUNT_METHODS.GET,
    access: 'session',
    policy,
    validate: isStockCountIdRequest,
    handle: (context, input) =>
      inventoryCountsService.get(context, input)
  }),

  defineRpcOperation({
    method: STOCK_COUNT_METHODS.LINES,
    access: 'session',
    policy,
    validate: isStockCountLineListRequest,
    handle: (context, input) =>
      inventoryCountsService.lines(context, input)
  }),

  defineRpcOperation({
    method: INVENTORY_COUNT_WORKFLOW_METHODS.CREATE,
    access: 'session',
    policy,
    validate: isInventoryCountIntakeRequest,
    handle: (context, input) =>
      isInventoryOpeningRequest(input)
        ? inventoryOpeningService.create(context, input)
        : inventoryCountsService.create(context, input)
  }),

  defineRpcOperation({
    method: INVENTORY_COUNT_WORKFLOW_METHODS.START,
    access: 'session',
    policy,
    validate: isInventoryCountVersionRequest,
    handle: (context, input) =>
      inventoryCountsService.start(context, input)
  }),

  defineRpcOperation({
    method: INVENTORY_COUNT_WORKFLOW_METHODS.MEASURE,
    access: 'session',
    policy,
    validate: isInventoryCountMeasureRequest,
    handle: (context, input) =>
      inventoryCountsService.measure(context, input)
  }),

  defineRpcOperation({
    method: INVENTORY_COUNT_WORKFLOW_METHODS.REVIEW,
    access: 'session',
    policy,
    validate: isInventoryCountReviewRequest,
    handle: (context, input) =>
      inventoryCountsService.review(context, input)
  }),

  defineRpcOperation({
    method: INVENTORY_COUNT_WORKFLOW_METHODS.SUBMIT,
    access: 'session',
    policy,
    validate: isInventoryCountVersionRequest,
    handle: (context, input) =>
      inventoryCountsService.submit(context, input)
  }),

  defineRpcOperation({
    method: INVENTORY_COUNT_WORKFLOW_METHODS.APPROVE,
    access: 'session',
    policy,
    validate: isInventoryCountVersionRequest,
    handle: (context, input) =>
      inventoryCountsService.approve(context, input)
  }),

  defineRpcOperation({
    method: INVENTORY_COUNT_WORKFLOW_METHODS.POST,
    access: 'session',
    policy,
    validate: isInventoryCountVersionRequest,
    handle: (context, input) =>
      inventoryCountsService.post(context, input)
  })
]

export default operations
