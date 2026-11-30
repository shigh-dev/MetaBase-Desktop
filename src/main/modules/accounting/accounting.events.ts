// src/main/modules/accounting/accounting.events.ts

import type { BusinessEventManifest } from '../../platform/events/business-event-registry'
import { ACCOUNTING_ACCOUNT_METHODS } from '../../../shared/contracts/accounting/ledger-accounts'
import { ACCOUNTING_ACCOUNT_LIFECYCLE_METHODS } from '../../../shared/contracts/accounting/ledger-account-lifecycle'
import { ACCOUNTING_PERIOD_METHODS } from '../../../shared/contracts/accounting/accounting-periods'
import { ACCOUNTING_PERIOD_LIFECYCLE_METHODS } from '../../../shared/contracts/accounting/accounting-period-lifecycle'
import { ACCOUNTING_JOURNAL_METHODS } from '../../../shared/contracts/accounting/journal-drafts'
import { ACCOUNTING_RULE_METHODS } from '../../../shared/contracts/accounting/posting-rules'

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
  id: 'accounting',
  rules: [
    { method: ACCOUNTING_ACCOUNT_METHODS.CREATE_DRAFT,
      topics: ['accounting'],
      didCommit: (result) => record(result, 'id', 'DRAFT') },
    { method: ACCOUNTING_ACCOUNT_LIFECYCLE_METHODS.ACTIVATE,
      topics: ['accounting'],
      didCommit: (result) => record(result, 'id', 'ACTIVE') },
    { method: ACCOUNTING_ACCOUNT_LIFECYCLE_METHODS.DEACTIVATE,
      topics: ['accounting'],
      didCommit: (result) => record(result, 'id', 'INACTIVE') },
    { method: ACCOUNTING_PERIOD_METHODS.PLAN,
      topics: ['accounting'],
      didCommit: (result) => record(result, 'id', 'PLANNED') },
    { method: ACCOUNTING_PERIOD_LIFECYCLE_METHODS.OPEN_READ_ONLY,
      topics: ['accounting'],
      didCommit: (result) => record(result, 'id', 'OPEN') },
    { method: ACCOUNTING_JOURNAL_METHODS.CREATE_DRAFT,
      topics: ['accounting'],
      didCommit: (result) => record(result, 'id', 'DRAFT') },
    { method: ACCOUNTING_RULE_METHODS.CREATE_DRAFT,
      topics: ['accounting'],
      didCommit: (result) => record(result, 'id', 'DRAFT') },
  ]
}

export default manifest
