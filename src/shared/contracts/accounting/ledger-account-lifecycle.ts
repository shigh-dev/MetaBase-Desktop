// src\shared\contracts\accounting\ledger-account-lifecycle.ts
import { accountingObject, accountingKeys, accountingId, accountingScope,
  accountingVersion } from './accounting-common'
import type { AccountingScope } from './accounting-common'

export const ACCOUNTING_ACCOUNT_LIFECYCLE_METHODS = {
  ACTIVATE: 'accounting.accounts.activate',
  DEACTIVATE: 'accounting.accounts.deactivate'
} as const

export interface LedgerAccountTransitionRequest extends AccountingScope {
  readonly accountId: string
  readonly expectedVersion: number
}

export interface LedgerAccountTransitionResult {
  readonly id: string
  readonly code: string
  readonly status: 'ACTIVE' | 'INACTIVE'
  readonly version: number
  readonly updatedAt: string
  readonly postingPerformed: false
}

export function isLedgerAccountTransitionRequest(value: unknown): value is LedgerAccountTransitionRequest {
  return accountingObject(value) &&
    accountingKeys(value, ['legalEntityId', 'accountId', 'expectedVersion']) &&
    accountingScope(value) && accountingId(value.accountId) &&
    accountingVersion(value.expectedVersion)
}
