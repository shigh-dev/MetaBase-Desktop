// src/main/modules/inventory/inventory.events.ts

import type { BusinessEventManifest } from '../../platform/events/business-event-registry'
import { INVENTORY_COUNT_WORKFLOW_METHODS } from '../../../shared/contracts/inventory-count-workflow'
import { INVENTORY_OPENING_METHODS } from '../../../shared/contracts/inventory-opening'
import { INVENTORY_OWNER_COUNT_METHODS } from '../../../shared/contracts/inventory-owner-count'
import { INVENTORY_TRANSFER_METHODS } from '../../../shared/contracts/inventory-transfers'

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function record(value: unknown, idKey = 'id', status?: string): boolean {
  return object(value) && typeof value[idKey] === 'string' &&
    (value[idKey] as string).length > 0 && typeof value.version === 'number' &&
    Number.isSafeInteger(value.version) && value.version > 0 &&
    typeof value.status === 'string' && value.status.length > 0 &&
    (status === undefined || value.status === status)
}

const manifest: BusinessEventManifest = {
  id: 'inventory',
  rules: [
    { method: INVENTORY_OPENING_METHODS.REDUCE, topics: ['inventory', 'accounting', 'pricing'],
      didCommit: result => object(result) && result.performed === true },
    { method: INVENTORY_OPENING_METHODS.RESET, topics: ['inventory', 'accounting', 'pricing'],
      didCommit: result => object(result) && result.performed === true },
    { method: INVENTORY_OPENING_METHODS.CREATE_BATCH,
      topics: ['inventory', 'accounting'],
      didCommit: (result) => object(result) && Array.isArray(result.items) && result.items.length > 0 && result.items.every((item: unknown) => object(item) && record(item.record)) },
    { method: INVENTORY_OWNER_COUNT_METHODS.POST,
      topics: ['inventory', 'accounting'],
      didCommit: (result) => record(result, 'id', 'POSTED') },
    { method: INVENTORY_COUNT_WORKFLOW_METHODS.CREATE,
      topics: ['inventory', 'accounting'],
      didCommit: (result) => record(result) },
    { method: INVENTORY_COUNT_WORKFLOW_METHODS.START,
      topics: ['inventory'],
      didCommit: (result) => record(result) },
    { method: INVENTORY_COUNT_WORKFLOW_METHODS.MEASURE,
      topics: ['inventory'],
      didCommit: (result) => record(result) },
    { method: INVENTORY_COUNT_WORKFLOW_METHODS.REVIEW,
      topics: ['inventory'],
      didCommit: (result) => record(result) },
    { method: INVENTORY_COUNT_WORKFLOW_METHODS.SUBMIT,
      topics: ['inventory'],
      didCommit: (result) => record(result) },
    { method: INVENTORY_COUNT_WORKFLOW_METHODS.APPROVE,
      topics: ['inventory'],
      didCommit: (result) => record(result) },
    { method: INVENTORY_COUNT_WORKFLOW_METHODS.POST,
      topics: ['inventory', 'accounting'],
      didCommit: (result) => record(result, 'id', 'POSTED') },
    { method: INVENTORY_TRANSFER_METHODS.CREATE,
      topics: ['inventory'],
      didCommit: (result) => record(result) },
    { method: INVENTORY_TRANSFER_METHODS.ADD_LINE,
      topics: ['inventory'],
      didCommit: (result) => record(result) },
    { method: INVENTORY_TRANSFER_METHODS.SUBMIT,
      topics: ['inventory'],
      didCommit: (result) => record(result) },
    { method: INVENTORY_TRANSFER_METHODS.APPROVE,
      topics: ['inventory'],
      didCommit: (result) => record(result) },
    { method: INVENTORY_TRANSFER_METHODS.LOCAL_EXECUTE,
      topics: ['inventory'],
      didCommit: (result) => record(result) },
    { method: INVENTORY_TRANSFER_METHODS.LOCAL_RECEIVE,
      topics: ['inventory'],
      didCommit: (result) => record(result) },
    { method: INVENTORY_TRANSFER_METHODS.SHIP,
      topics: ['inventory'],
      didCommit: (result) => record(result) },
    { method: INVENTORY_TRANSFER_METHODS.RECEIVE,
      topics: ['inventory'],
      didCommit: (result) => record(result) },
  ]
}

export default manifest
