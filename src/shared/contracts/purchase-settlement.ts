// src/shared/contracts/purchase-settlement.ts
import { hasOnlyInventoryKeys, isInventoryRecord, isInventoryUuid, isInventoryVersion,
  isInventoryPositiveInt64, isInventoryEventKey, isPurchaseCurrency,
  isPurchaseNonnegativeInt64 } from './purchasing-validation'
import type { PurchaseInvoiceIdRequest } from './purchase-invoices'

export const PURCHASE_SETTLEMENT_METHODS = {
  GET: 'purchasing.settlement.get', POST: 'purchasing.settlement.post', SETUP: 'purchasing.settlement.setup', FUND_PREVIEW: 'purchasing.settlement.fund-preview', FUND_POST: 'purchasing.settlement.fund-post'
} as const

export interface PurchaseSettlementRequest extends PurchaseInvoiceIdRequest {
  readonly version: number
  readonly currencyCode: string
  readonly amountMinor: string
  readonly expectedOutstandingMinor: string
  readonly configurationFingerprint: string
  readonly idempotencyKey: string
  readonly confirmed: true
}

export type SettlementBlocker = 'RULES_NOT_READY' | 'CASH_ACCOUNT_NOT_READY' | 'PERIOD_NOT_READY' | 'PAYMENT_METHOD_NOT_READY' | 'INSUFFICIENT_CASH' | 'FULLY_PAID'
export interface PurchaseSettlementState extends PurchaseInvoiceIdRequest {
  readonly version: number
  readonly currencyCode: string
  readonly minorUnits: number
  readonly totalMinor: string
  readonly paidMinor: string
  readonly creditedMinor?: string
  readonly supplierCreditMinor?: string
  readonly outstandingMinor: string
  readonly cashAvailableMinor: string
  readonly cashAccountName: string | null
  readonly paymentMethodName: string | null
  readonly allowPartial: boolean
  readonly configurationFingerprint: string | null
  readonly blocker: SettlementBlocker | null
}
export interface PurchaseSettlementResult extends PurchaseInvoiceIdRequest {
  readonly paymentId: string
  readonly paymentCode: string
  readonly journalCode: string
  readonly currencyCode: string
  readonly amountMinor: string
  readonly idempotencyKey: string
}

export function isPurchaseSettlementRequest(value: unknown): value is PurchaseSettlementRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, ['legalEntityId','branchId','invoiceId','version','currencyCode','amountMinor','expectedOutstandingMinor','configurationFingerprint','idempotencyKey','confirmed']) &&
    isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) && isInventoryUuid(value.invoiceId) &&
    isInventoryVersion(value.version) && isPurchaseCurrency(value.currencyCode) && isInventoryPositiveInt64(value.amountMinor) &&
    isInventoryPositiveInt64(value.expectedOutstandingMinor) && BigInt(value.amountMinor) <= BigInt(value.expectedOutstandingMinor) &&
    typeof value.configurationFingerprint === 'string' && /^[a-f0-9]{64}$/.test(value.configurationFingerprint) &&
    isInventoryEventKey(value.idempotencyKey) && value.confirmed === true
}

export function isMatchingPurchaseSettlementState(value: unknown, scope: PurchaseInvoiceIdRequest): value is PurchaseSettlementState {
  return isInventoryRecord(value) && value.legalEntityId === scope.legalEntityId && value.branchId === scope.branchId && value.invoiceId === scope.invoiceId &&
    isInventoryVersion(value.version) && isPurchaseCurrency(value.currencyCode) && typeof value.minorUnits === 'number' && Number.isInteger(value.minorUnits) && value.minorUnits >= 0 && value.minorUnits <= 6 &&
    isPurchaseNonnegativeInt64(value.totalMinor) && isPurchaseNonnegativeInt64(value.paidMinor) && isPurchaseNonnegativeInt64(value.outstandingMinor) && isPurchaseNonnegativeInt64(value.cashAvailableMinor) &&
    (value.creditedMinor === undefined || isPurchaseNonnegativeInt64(value.creditedMinor)) &&
    (value.supplierCreditMinor === undefined || isPurchaseNonnegativeInt64(value.supplierCreditMinor)) &&
    BigInt(value.creditedMinor ?? '0') <= BigInt(value.totalMinor) && BigInt(value.paidMinor) <= BigInt(value.totalMinor) &&
    BigInt(value.totalMinor) + BigInt(value.supplierCreditMinor ?? '0') === BigInt(value.paidMinor) + BigInt(value.creditedMinor ?? '0') + BigInt(value.outstandingMinor) &&
    (BigInt(value.supplierCreditMinor ?? '0') === 0n || BigInt(value.outstandingMinor) === 0n) &&
    (value.cashAccountName === null || typeof value.cashAccountName === 'string') && (value.paymentMethodName === null || typeof value.paymentMethodName === 'string') && typeof value.allowPartial === 'boolean' &&
    (value.blocker === null ? typeof value.configurationFingerprint === 'string' && /^[a-f0-9]{64}$/.test(value.configurationFingerprint) && BigInt(value.outstandingMinor) > 0n && BigInt(value.cashAvailableMinor) > 0n :
      ['RULES_NOT_READY','CASH_ACCOUNT_NOT_READY','PERIOD_NOT_READY','PAYMENT_METHOD_NOT_READY','INSUFFICIENT_CASH','FULLY_PAID'].some(code => code === value.blocker) && value.configurationFingerprint === null)
}

export function isMatchingPurchaseSettlementResult(value: unknown, request: PurchaseSettlementRequest): value is PurchaseSettlementResult {
  return isInventoryRecord(value) && value.legalEntityId === request.legalEntityId && value.branchId === request.branchId && value.invoiceId === request.invoiceId &&
    isInventoryUuid(value.paymentId) && typeof value.paymentCode === 'string' && /^PP-\d{6,12}$/.test(value.paymentCode) && typeof value.journalCode === 'string' && /^PPJ-\d{6,12}$/.test(value.journalCode) &&
    value.currencyCode === request.currencyCode && value.amountMinor === request.amountMinor && value.idempotencyKey === request.idempotencyKey
}

export const PURCHASE_SETTLEMENT_SETUP_ACTIONS = ['CREATE_CASH_ACCOUNT','CREATE_CASH_METHOD','CREATE_PAYMENT_RULES'] as const
export type PurchaseSettlementSetupAction = typeof PURCHASE_SETTLEMENT_SETUP_ACTIONS[number]
export type PurchaseSettlementSetupRequest = PurchaseInvoiceIdRequest & (
  { readonly action: 'PREVIEW' } |
  { readonly action: 'APPLY'; readonly fingerprint: string; readonly confirmed: true }
)
export interface PurchaseSettlementSetupResult extends PurchaseInvoiceIdRequest {
  readonly currencyCode: string
  readonly cashAccountCode: string
  readonly cashAccountName: string
  readonly paymentMethodCode: string
  readonly paymentMethodName: string
  readonly payableAccountCode: string
  readonly actions: readonly PurchaseSettlementSetupAction[]
  readonly fingerprint: string
  readonly applied: boolean
}
const validFingerprint = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
export function isPurchaseSettlementSetupRequest(v: unknown): v is PurchaseSettlementSetupRequest {
  if (!isInventoryRecord(v) || !isInventoryUuid(v.legalEntityId) || !isInventoryUuid(v.branchId) || !isInventoryUuid(v.invoiceId)) return false
  const keys = ['legalEntityId','branchId','invoiceId','action']
  return v.action === 'PREVIEW' ? hasOnlyInventoryKeys(v,keys) : v.action === 'APPLY' &&
    hasOnlyInventoryKeys(v,[...keys,'fingerprint','confirmed']) && validFingerprint(v.fingerprint) && v.confirmed === true
}
export function isMatchingPurchaseSettlementSetup(v: unknown, q: PurchaseSettlementSetupRequest): v is PurchaseSettlementSetupResult {
  if (!isInventoryRecord(v) || v.legalEntityId !== q.legalEntityId || v.branchId !== q.branchId || v.invoiceId !== q.invoiceId ||
    !isPurchaseCurrency(v.currencyCode) || !validFingerprint(v.fingerprint) || !Array.isArray(v.actions) || v.actions.length > 3 ||
    new Set(v.actions).size !== v.actions.length || !v.actions.every(a => PURCHASE_SETTLEMENT_SETUP_ACTIONS.some(k => k === a)) ||
    (q.action === 'APPLY' ? v.applied !== true || v.fingerprint !== q.fingerprint || v.actions.length === 0 : v.applied !== false)) return false
  return [v.cashAccountCode,v.cashAccountName,v.paymentMethodCode,v.paymentMethodName,v.payableAccountCode].every(x => typeof x === 'string' && x.trim().length > 0 && x.length <= 300)
}

export interface PurchaseCashFundingPreviewRequest extends PurchaseInvoiceIdRequest {
  readonly amountMinor: string
  readonly reference: string
}
export interface PurchaseCashFundingRequest extends PurchaseCashFundingPreviewRequest {
  readonly fingerprint: string
  readonly idempotencyKey: string
  readonly confirmed: true
}
export interface PurchaseCashFundingPreview extends PurchaseCashFundingPreviewRequest {
  readonly currencyCode: string
  readonly minorUnits: number
  readonly cashAccountCode: string
  readonly cashAccountName: string
  readonly capitalAccountCode: string
  readonly createCapitalAccount: boolean
  readonly cashBeforeMinor: string
  readonly cashAfterMinor: string
  readonly fingerprint: string
}
export interface PurchaseCashFundingResult extends PurchaseCashFundingPreviewRequest {
  readonly currencyCode: string
  readonly journalId: string
  readonly journalCode: string
  readonly idempotencyKey: string
}
const fundingKeys = ['legalEntityId','branchId','invoiceId','amountMinor','reference'] as const
function fundingFields(v: Record<string, unknown>): boolean {
  return isInventoryUuid(v.legalEntityId) && isInventoryUuid(v.branchId) && isInventoryUuid(v.invoiceId) &&
    isInventoryPositiveInt64(v.amountMinor) && typeof v.reference === 'string' && v.reference.length >= 1 && v.reference.length <= 80 &&
    v.reference === v.reference.trim() && v.reference === v.reference.normalize('NFKC') && !/[\u0000-\u001f\u007f-\u009f]/u.test(v.reference)
}
export function isPurchaseCashFundingPreviewRequest(v: unknown): v is PurchaseCashFundingPreviewRequest {
  return isInventoryRecord(v) && hasOnlyInventoryKeys(v,fundingKeys) && fundingFields(v)
}
export function isPurchaseCashFundingRequest(v: unknown): v is PurchaseCashFundingRequest {
  return isInventoryRecord(v) && hasOnlyInventoryKeys(v,[...fundingKeys,'fingerprint','idempotencyKey','confirmed']) && fundingFields(v) &&
    validFingerprint(v.fingerprint) && isInventoryUuid(v.idempotencyKey) && v.confirmed === true
}
function matchingFunding(v: Record<string, unknown>, q: PurchaseCashFundingPreviewRequest): boolean {
  return v.legalEntityId === q.legalEntityId && v.branchId === q.branchId && v.invoiceId === q.invoiceId && v.amountMinor === q.amountMinor && v.reference === q.reference && isPurchaseCurrency(v.currencyCode)
}
export function isMatchingPurchaseCashFundingPreview(v: unknown,q: PurchaseCashFundingPreviewRequest): v is PurchaseCashFundingPreview {
  return isInventoryRecord(v) && matchingFunding(v,q) && validFingerprint(v.fingerprint) &&
    typeof v.minorUnits === 'number' && Number.isInteger(v.minorUnits) && v.minorUnits >= 0 && v.minorUnits <= 6 &&
    [v.cashAccountCode,v.cashAccountName,v.capitalAccountCode].every(x=>typeof x === 'string' && x.trim().length > 0 && x.length <= 300) &&
    typeof v.createCapitalAccount === 'boolean' && isPurchaseNonnegativeInt64(v.cashBeforeMinor) && isPurchaseNonnegativeInt64(v.cashAfterMinor) &&
    BigInt(v.cashAfterMinor) === BigInt(v.cashBeforeMinor)+BigInt(q.amountMinor)
}
export function isMatchingPurchaseCashFundingResult(v: unknown,q: PurchaseCashFundingRequest): v is PurchaseCashFundingResult {
  return isInventoryRecord(v) && matchingFunding(v,q) && v.idempotencyKey === q.idempotencyKey && isInventoryUuid(v.journalId) &&
    typeof v.journalCode === 'string' && /^PCF-\d{6,12}$/.test(v.journalCode)
}
