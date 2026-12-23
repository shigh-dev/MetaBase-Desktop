import { isCurrencyCode } from '../../money'
// src/shared/contracts/sales/sales-invoices/sales-accounting-setup.ts
import { hasExactInventoryKeys, isInventoryBranchScope, isInventoryRecord, isInventoryUuid, isInventoryVersion } from '../../inventory-validation'

export const SALES_ACCOUNTING_SETUP_METHODS = {
  PREVIEW: 'sales.invoices.setup-preview',
  APPLY: 'sales.invoices.setup-apply'
} as const

export const SALES_ACCOUNTING_SETUP_ACTIONS = [
  'CREATE_RECEIVABLE_LEDGER', 'CREATE_REVENUE_LEDGER', 'CREATE_COGS_LEDGER',
  'EXPAND_RECEIVABLE_CURRENCY', 'CREATE_POSTING_RULES', 'CREATE_CUSTOMER_ACCOUNT', 'LINK_CUSTOMER_ACCOUNT'
] as const
export type SalesAccountingSetupAction = typeof SALES_ACCOUNTING_SETUP_ACTIONS[number]
export const SALES_ACCOUNTING_SETUP_BLOCKERS = [
  'OWNER_OR_SETTINGS_REQUIRED', 'INVOICE_NOT_ELIGIBLE', 'FUNCTIONAL_CURRENCY_REQUIRED',
  'OPEN_PERIOD_REQUIRED', 'INVENTORY_ACCOUNT_REQUIRED', 'LEDGER_CONFLICT',
  'RULE_CONFLICT', 'CUSTOMER_ACCOUNT_CONFLICT', 'CUSTOMER_CREDIT_POLICY_EXISTS'
] as const
export type SalesAccountingSetupBlocker = typeof SALES_ACCOUNTING_SETUP_BLOCKERS[number]
export interface SalesAccountingSetupScope {
  readonly legalEntityId: string
  readonly branchId: string
  readonly invoiceId: string
  readonly version: number
}
export interface ApplySalesAccountingSetupRequest extends SalesAccountingSetupScope {
  readonly fingerprint: string
  readonly confirmed: true
}
export interface SalesAccountingSetupResult extends SalesAccountingSetupScope {
  readonly status: 'BLOCKED' | 'PREVIEW' | 'READY' | 'APPLIED'
  readonly currencyCode: string | null
  readonly actions: readonly SalesAccountingSetupAction[]
  readonly blocker: SalesAccountingSetupBlocker | null
  readonly fingerprint: string | null
}
const scopeKeys = ['legalEntityId','branchId','invoiceId','version'] as const
const fingerprintValid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
const scopeValid = (value: Record<string, unknown>): boolean => isInventoryBranchScope(value) && isInventoryUuid(value.invoiceId) && isInventoryVersion(value.version)
export function isSalesAccountingSetupScope(value: unknown): value is SalesAccountingSetupScope {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, scopeKeys) && scopeValid(value)
}
export function isApplySalesAccountingSetupRequest(value: unknown): value is ApplySalesAccountingSetupRequest {
  return isInventoryRecord(value) && hasExactInventoryKeys(value, [...scopeKeys,'fingerprint','confirmed']) && scopeValid(value) && fingerprintValid(value.fingerprint) && value.confirmed === true
}
export function isSalesAccountingSetupResult(value: unknown): value is SalesAccountingSetupResult {
  if (!isInventoryRecord(value) || !hasExactInventoryKeys(value, [...scopeKeys,'status','currencyCode','actions','blocker','fingerprint']) || !scopeValid(value) ||
    !Array.isArray(value.actions) || value.actions.length > SALES_ACCOUNTING_SETUP_ACTIONS.length || new Set(value.actions).size !== value.actions.length ||
    !value.actions.every((action: unknown) => SALES_ACCOUNTING_SETUP_ACTIONS.some(known => known === action))) return false
  if (value.status === 'BLOCKED') return value.actions.length === 0 && value.fingerprint === null &&
    (value.currencyCode === null || isCurrencyCode(value.currencyCode)) && SALES_ACCOUNTING_SETUP_BLOCKERS.some(known => known === value.blocker)
  if (value.blocker !== null || !fingerprintValid(value.fingerprint) || (!isCurrencyCode(value.currencyCode))) return false
  return value.status === 'PREVIEW' ? value.actions.length > 0 : value.status === 'READY' ? value.actions.length === 0 : value.status === 'APPLIED' && value.actions.length > 0
}
