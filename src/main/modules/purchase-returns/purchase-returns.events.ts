// src/main/modules/purchase-returns/purchase-returns.events.ts

import type { BusinessEventManifest } from '../../platform/events/business-event-registry'
import { PURCHASE_RETURN_CREDIT_METHODS } from '../../../shared/contracts/purchase-return-credit-readiness'
import { PURCHASE_RETURN_LIFECYCLE_METHODS } from '../../../shared/contracts/purchase-return-lifecycle-requests'
import { PURCHASE_RETURN_POSTING_METHODS } from '../../../shared/contracts/purchase-return-posting'
import { PURCHASE_RETURN_DRAFT_METHODS } from '../../../shared/contracts/purchase-returns'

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
  id: 'purchase-returns',
  rules: [
    { method: PURCHASE_RETURN_DRAFT_METHODS.CREATE,
      topics: ['purchase-returns'],
      didCommit: (result) => record(result) },
    { method: PURCHASE_RETURN_DRAFT_METHODS.REPLACE_DRAFT,
      topics: ['purchase-returns'],
      didCommit: (result) => record(result) },
    { method: PURCHASE_RETURN_LIFECYCLE_METHODS.TRANSITION,
      topics: ['purchase-returns', 'purchasing', 'inventory', 'accounting', 'parties', 'payments'],
      didCommit: (result) => record(result) },
    { method: PURCHASE_RETURN_POSTING_METHODS.POST,
      topics: ['purchase-returns', 'purchasing', 'inventory','accounting','parties','payments'],
      didCommit: (result) => record(result, 'returnId', 'POSTED') },
    { method: PURCHASE_RETURN_CREDIT_METHODS.POST,
      topics: ['purchase-returns', 'purchasing', 'accounting', 'parties', 'payments'],
      didCommit: (result) => record(result, 'returnId', 'POSTED') && object(result) && result.creditApplied === true },
  ]
}

export default manifest
