// src/main/modules/inventory/inventory.transfers.rpc.ts
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import type { RpcOperation } from '../../platform/ipc/rpc-router'
import {
  INVENTORY_TRANSFER_METHODS, isInventoryTransferListRequest,
  isInventoryTransferIdRequest, isInventoryTransferLineListRequest,
  isInventoryTransferCreateRequest, isInventoryTransferAddLineRequest,
  isInventoryTransferVersionRequest, isInventoryTransferShipRequest,
  isInventoryTransferReceiveRequest, isInventoryTransferSource, isInventoryTransferOptionsRequest,
  isInventoryLocalTransferRequest, isInventoryLocalReceiveRequest
} from '../../../shared/contracts/inventory-transfers'
import { INVENTORY_RPC_GATE_PERMISSION } from './inventory.rpc-policy'
import { inventoryTransfersService } from './inventory.transfers.service'

const policy = INVENTORY_RPC_GATE_PERMISSION
const operations: readonly RpcOperation[] = [
  defineRpcOperation({ method: INVENTORY_TRANSFER_METHODS.PREVIEW, access: 'session', policy,
    validate: isInventoryTransferSource, handle: (c, v) => inventoryTransfersService.preview(c, v) }),
  defineRpcOperation({ method: INVENTORY_TRANSFER_METHODS.OPTIONS, access: 'session', policy,
    validate: isInventoryTransferOptionsRequest, handle: (c, v) => inventoryTransfersService.options(c, v) }),
  defineRpcOperation({ method: INVENTORY_TRANSFER_METHODS.LOCAL_EXECUTE, access: 'session', policy,
    validate: isInventoryLocalTransferRequest, handle: (c, v) => inventoryTransfersService.localExecute(c, v) }),
  defineRpcOperation({ method: INVENTORY_TRANSFER_METHODS.LOCAL_RECEIVE, access: 'session', policy,
    validate: isInventoryLocalReceiveRequest, handle: (c, v) => inventoryTransfersService.localReceive(c, v) }),
  defineRpcOperation({ method: INVENTORY_TRANSFER_METHODS.LIST, access: 'session', policy,
    validate: isInventoryTransferListRequest, handle: (c, v) => inventoryTransfersService.list(c, v) }),
  defineRpcOperation({ method: INVENTORY_TRANSFER_METHODS.GET, access: 'session', policy,
    validate: isInventoryTransferIdRequest, handle: (c, v) => inventoryTransfersService.get(c, v) }),
  defineRpcOperation({ method: INVENTORY_TRANSFER_METHODS.LINES, access: 'session', policy,
    validate: isInventoryTransferLineListRequest, handle: (c, v) => inventoryTransfersService.lines(c, v) }),
  defineRpcOperation({ method: INVENTORY_TRANSFER_METHODS.CREATE, access: 'session', policy,
    validate: isInventoryTransferCreateRequest, handle: (c, v) => inventoryTransfersService.create(c, v) }),
  defineRpcOperation({ method: INVENTORY_TRANSFER_METHODS.ADD_LINE, access: 'session', policy,
    validate: isInventoryTransferAddLineRequest, handle: (c, v) => inventoryTransfersService.addLine(c, v) }),
  defineRpcOperation({ method: INVENTORY_TRANSFER_METHODS.SUBMIT, access: 'session', policy,
    validate: isInventoryTransferVersionRequest, handle: (c, v) => inventoryTransfersService.submit(c, v) }),
  defineRpcOperation({ method: INVENTORY_TRANSFER_METHODS.APPROVE, access: 'session', policy,
    validate: isInventoryTransferVersionRequest, handle: (c, v) => inventoryTransfersService.approve(c, v) }),
  defineRpcOperation({ method: INVENTORY_TRANSFER_METHODS.SHIP, access: 'session', policy,
    validate: isInventoryTransferShipRequest, handle: (c, v) => inventoryTransfersService.ship(c, v) }),
  defineRpcOperation({ method: INVENTORY_TRANSFER_METHODS.RECEIVE, access: 'session', policy,
    validate: isInventoryTransferReceiveRequest, handle: (c, v) => inventoryTransfersService.receive(c, v) })
]
export default operations
