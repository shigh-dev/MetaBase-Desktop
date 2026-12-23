import { isCurrencyCode } from '../../money'
// src/shared/contracts/sales/sales-invoices/sales-settlement-setup.ts
import { hasExactInventoryKeys, isInventoryRecord } from '../../inventory-validation'
import { isSalesSettlementScope } from './sales-settlement'
import type { SalesSettlementScope } from './sales-settlement'
export const SALES_SETTLEMENT_SETUP_METHODS = { PREVIEW: 'sales.settlement.setup-preview', APPLY: 'sales.settlement.setup-apply' } as const
export const SALES_SETTLEMENT_SETUP_ACTIONS = ['CREATE_CASH_ACCOUNT','EXPAND_CASH_CURRENCY','CREATE_RECEIPT_METHOD','CREATE_RECEIPT_RULES'] as const
export type SalesSettlementSetupAction = typeof SALES_SETTLEMENT_SETUP_ACTIONS[number]
export const SALES_SETTLEMENT_SETUP_BLOCKERS = ['NO_OUTSTANDING','PERIOD_NOT_READY','RULE_CONFLICT','CASH_ACCOUNT_CONFLICT','PAYMENT_METHOD_CONFLICT','RECEIVABLE_CONFLICT'] as const
export type SalesSettlementSetupBlocker = typeof SALES_SETTLEMENT_SETUP_BLOCKERS[number]
export interface SalesSettlementSetupApply extends SalesSettlementScope { readonly fingerprint: string; readonly confirmed: true }
export interface SalesSettlementSetupResult extends SalesSettlementScope {
  readonly status: 'BLOCKED' | 'READY' | 'PREVIEW' | 'APPLIED'
  readonly currencyCode: string
  readonly actions: readonly SalesSettlementSetupAction[]
  readonly blocker: SalesSettlementSetupBlocker | null
  readonly fingerprint: string | null
  readonly cashAccountCode: string | null
  readonly paymentMethodCode: string | null
}
const keys = ['legalEntityId','branchId','invoiceId'] as const
const hash = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
export function isSalesSettlementSetupApply(v: unknown): v is SalesSettlementSetupApply {
  return isInventoryRecord(v) && hasExactInventoryKeys(v,[...keys,'fingerprint','confirmed']) && isSalesSettlementScope({legalEntityId:v.legalEntityId,branchId:v.branchId,invoiceId:v.invoiceId}) && hash(v.fingerprint) && v.confirmed === true
}
export function isMatchingSalesSettlementSetupResult(v: unknown, q: SalesSettlementScope): v is SalesSettlementSetupResult {
  if (!isInventoryRecord(v) || !hasExactInventoryKeys(v,[...keys,'status','currencyCode','actions','blocker','fingerprint','cashAccountCode','paymentMethodCode']) || v.legalEntityId !== q.legalEntityId || v.branchId !== q.branchId || v.invoiceId !== q.invoiceId || (!isCurrencyCode(v.currencyCode)) || !Array.isArray(v.actions) || v.actions.length > SALES_SETTLEMENT_SETUP_ACTIONS.length || new Set(v.actions).size !== v.actions.length || !v.actions.every((a:unknown)=>SALES_SETTLEMENT_SETUP_ACTIONS.some(k=>k===a))) return false
  if (v.status === 'BLOCKED') return v.actions.length === 0 && v.fingerprint === null && v.cashAccountCode === null && v.paymentMethodCode === null && SALES_SETTLEMENT_SETUP_BLOCKERS.some(k=>k===v.blocker)
  if (v.blocker !== null || !hash(v.fingerprint) || typeof v.cashAccountCode !== 'string' || !v.cashAccountCode || typeof v.paymentMethodCode !== 'string' || !v.paymentMethodCode) return false
  return v.status === 'READY' ? v.actions.length === 0 : (v.status === 'PREVIEW' || v.status === 'APPLIED') && (v.actions.includes('CREATE_RECEIPT_RULES') || v.actions.length===1&&v.actions.includes('EXPAND_CASH_CURRENCY'))
}
