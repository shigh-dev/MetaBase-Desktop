// src/main/modules/pos/pos.events.ts

import type { BusinessEventManifest } from '../../platform/events/business-event-registry'
import { POS_SESSION_METHODS } from '../../../shared/contracts/pos/pos-sessions'
import { POS_TERMINAL_METHODS } from '../../../shared/contracts/pos/pos-terminals'
import { POS_CASH_CLOSE_METHODS } from '../../../shared/contracts/pos/pos-cash-close'
import { POS_CASH_METHODS } from '../../../shared/contracts/pos/pos-cash'
import { POS_CHECKOUT_METHODS } from '../../../shared/contracts/pos/pos-checkout'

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

function cashMovement(value: unknown): boolean {
  return object(value) && value.status === 'POSTED' &&
    ['id', 'posSessionId', 'currencyCode', 'movementSequence', 'amountMinor', 'occurredAt'].every(
      (key) => typeof value[key] === 'string' && (value[key] as string).length > 0
    ) && (value.direction === 'IN' || value.direction === 'OUT') &&
    /^[1-9][0-9]*$/.test(value.movementSequence as string) &&
    /^[1-9][0-9]*$/.test(value.amountMinor as string)
}

const manifest: BusinessEventManifest = {
  id: 'pos',
  rules: [
    { method: POS_SESSION_METHODS.OPEN,
      topics: ['pos'],
      didCommit: (result) => record(result, 'id', 'OPEN') },
    { method: POS_SESSION_METHODS.SUSPEND,
      topics: ['pos'],
      didCommit: (result) => record(result, 'id', 'SUSPENDED') },
    { method: POS_SESSION_METHODS.RESUME,
      topics: ['pos'],
      didCommit: (result) => record(result, 'id', 'OPEN') },
    { method: POS_TERMINAL_METHODS.CREATE,
      topics: ['pos'],
      didCommit: (result) => record(result) },
    { method: POS_TERMINAL_METHODS.UPDATE,
      topics: ['pos'],
      didCommit: (result) => record(result) },
    { method: POS_TERMINAL_METHODS.CHANGE_STATUS,
      topics: ['pos'],
      didCommit: (result) => record(result) },
    { method: POS_CASH_CLOSE_METHODS.COUNT,
      topics: ['pos'],
      didCommit: (result) => record(result, 'id', 'COUNTED') },
    { method: POS_CASH_CLOSE_METHODS.FINALIZE,
      topics: ['pos'],
      didCommit: (result) => record(result, 'id', 'FINALIZED') },
    { method: POS_CASH_METHODS.POST_MANUAL,
      topics: ['pos'],
      didCommit: (result) => cashMovement(result) },
    { method: POS_CHECKOUT_METHODS.CREATE_DRAFT,
      topics: ['pos', 'sales'],
      didCommit: (result) => record(result, 'invoiceId', 'DRAFT') },
  ]
}

export default manifest
