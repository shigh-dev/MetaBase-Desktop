// src\shared\contracts\accounting\accounting-period-lifecycle.ts
import { accountingObject, accountingKeys, accountingId, accountingScope,
  accountingVersion } from './accounting-common'
import type { AccountingScope } from './accounting-common'

export const ACCOUNTING_PERIOD_LIFECYCLE_METHODS = {
  PREVIEW_OPEN: 'accounting.periods.preview-open',
  OPEN_READ_ONLY: 'accounting.periods.open-read-only'
} as const

export interface AccountingPeriodOpenRequest extends AccountingScope {
  readonly periodId: string
  readonly expectedVersion: number
}

export type AccountingPeriodOpenBlocker =
  'PERIOD_NOT_PLANNED' | 'PERIOD_VERSION_CHANGED' | 'PERIOD_NOT_REGULAR' |
  'FISCAL_YEAR_NOT_OPEN' | 'BASE_CURRENCY_CHANGED' | 'CURRENCY_INACTIVE' |
  'PERIOD_OVERLAP' | 'PERIOD_POSTED_ACTIVITY' | 'PERIOD_FLAGS_INCONSISTENT' |
  'PERIOD_SYSTEM_PROTECTED' | 'PERIOD_NOT_FOUND'

export interface AccountingPeriodOpenPreview {
  readonly periodId: string
  readonly currentStatus: string | null
  readonly version: number | null
  readonly canOpenReadOnly: boolean
  readonly blockers: readonly AccountingPeriodOpenBlocker[]
  readonly manualPostingEnabled: false
  readonly automaticPostingEnabled: false
  readonly financialPostingPerformed: false
}

export interface AccountingPeriodOpenResult {
  readonly id: string
  readonly status: 'OPEN'
  readonly version: number
  readonly openedAt: string
  readonly manualPostingEnabled: false
  readonly automaticPostingEnabled: false
  readonly financialPostingPerformed: false
}

export function isAccountingPeriodOpenRequest(value: unknown): value is AccountingPeriodOpenRequest {
  return accountingObject(value) &&
    accountingKeys(value, ['legalEntityId', 'periodId', 'expectedVersion']) &&
    accountingScope(value) && accountingId(value.periodId) &&
    accountingVersion(value.expectedVersion)
}
