// src/main/modules/sales-returns/sales-returns.events.ts

import type { BusinessEventManifest } from '../../platform/events/business-event-registry'
import { SALES_RETURN_INSPECTION_METHODS } from '../../../shared/contracts/sales/sales-returns/sales-return-inspection'
import { SALES_RETURN_POSTING_METHODS } from '../../../shared/contracts/sales/sales-returns/sales-return-posting'
import { SALES_RETURN_METHODS } from '../../../shared/contracts/sales/sales-returns/sales-returns'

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

function strings(value: unknown, keys: readonly string[]): boolean {
  return object(value) && keys.every((key) =>
    typeof value[key] === 'string' && (value[key] as string).length > 0)
}

const manifest: BusinessEventManifest = {
  id: 'sales-returns',
  rules: [
    { method: SALES_RETURN_METHODS.CREATE,
      topics: ['sales-returns'],
      didCommit: (result) => record(result) },
    { method: SALES_RETURN_INSPECTION_METHODS.INSPECT,
      topics: ['sales-returns'],
      didCommit: (result) => record(result, 'salesReturnId', 'DRAFT') },
    { method: SALES_RETURN_INSPECTION_METHODS.STOCK_POST,
      topics: ['sales-returns', 'inventory', 'sales'],
      didCommit: (result) => record(result, 'salesReturnId', 'APPROVED') },
    { method: SALES_RETURN_POSTING_METHODS.POST,
      topics: ['sales-returns', 'sales', 'inventory', 'accounting', 'parties', 'payments'],
      didCommit: (result) => record(result, 'salesReturnId', 'POSTED') && strings(result, ['journalCode']) },
  ]
}

export default manifest
