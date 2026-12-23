import { isCurrencyCode } from '../../money'
// src/shared/contracts/sales/sales-invoices/sales-settlement.ts
import { hasExactInventoryKeys, isInventoryRecord, isInventoryUuid, isInventoryVersion } from '../../inventory-validation'
import { isPaymentKey, isPaymentMinor } from '../../payments/payment-common'

export const SALES_SETTLEMENT_METHODS = { GET: 'sales.settlement.get', POST: 'sales.settlement.post' } as const
export interface SalesSettlementScope {
  readonly legalEntityId: string
  readonly branchId: string
  readonly invoiceId: string
}
export interface SalesSettlementRequest extends SalesSettlementScope {
  readonly version: number
  readonly currencyCode: string
  readonly amountMinor: string
  readonly expectedOutstandingMinor: string
  readonly configurationFingerprint: string
  readonly idempotencyKey: string
  readonly confirmed: true
}
export const SALES_SETTLEMENT_BLOCKERS = ['RULES_NOT_READY','CASH_ACCOUNT_NOT_READY','PERIOD_NOT_READY','PAYMENT_METHOD_NOT_READY','FULLY_PAID'] as const
export type SettlementBlocker = typeof SALES_SETTLEMENT_BLOCKERS[number]
export interface SalesSettlementState extends SalesSettlementScope {
  readonly version: number
  readonly currencyCode: string
  readonly minorUnits: number
  readonly totalMinor: string
  readonly paidMinor: string
  readonly creditedMinor: string
  readonly customerCreditMinor: string
  readonly outstandingMinor: string
  readonly cashAccountName: string | null
  readonly paymentMethodName: string | null
  readonly allowPartial: boolean
  readonly configurationFingerprint: string | null
  readonly blocker: SettlementBlocker | null
}
export interface SalesSettlementResult extends SalesSettlementScope {
  readonly paymentId: string
  readonly paymentCode: string
  readonly journalCode: string
  readonly currencyCode: string
  readonly amountMinor: string
  readonly idempotencyKey: string
}
const keys = ['legalEntityId','branchId','invoiceId'] as const
const scope = (v: Record<string, unknown>): boolean => isInventoryUuid(v.legalEntityId) && isInventoryUuid(v.branchId) && isInventoryUuid(v.invoiceId)
const currency = (v: unknown): v is string => isCurrencyCode(v)
const fingerprint = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
const nonnegative = (v: unknown): v is string => v === '0' || isPaymentMinor(v)
export function isSalesSettlementScope(v: unknown): v is SalesSettlementScope {
  return isInventoryRecord(v) && hasExactInventoryKeys(v, keys) && scope(v)
}
export function isSalesSettlementRequest(v: unknown): v is SalesSettlementRequest {
  return isInventoryRecord(v) && hasExactInventoryKeys(v,[...keys,'version','currencyCode','amountMinor','expectedOutstandingMinor','configurationFingerprint','idempotencyKey','confirmed']) &&
    scope(v) && isInventoryVersion(v.version) && currency(v.currencyCode) && isPaymentMinor(v.amountMinor) && isPaymentMinor(v.expectedOutstandingMinor) &&
    BigInt(v.amountMinor) <= BigInt(v.expectedOutstandingMinor) && fingerprint(v.configurationFingerprint) && isPaymentKey(v.idempotencyKey) && v.confirmed === true
}
export function calculateSalesOutstanding(total: bigint, paid: bigint, credited: bigint): { outstanding: bigint; customerCredit: bigint } {
  const max = 9223372036854775807n
  if (total <= 0n || total > max || paid < 0n || paid > total || credited < 0n || credited > total) throw new RangeError('INVALID_SETTLEMENT_TOTALS')
  const difference = total - paid - credited
  return { outstanding: difference > 0n ? difference : 0n, customerCredit: difference < 0n ? -difference : 0n }
}
export function isMatchingSalesSettlementState(v: unknown, q: SalesSettlementScope): v is SalesSettlementState {
  if (!isInventoryRecord(v) || !hasExactInventoryKeys(v,[...keys,'version','currencyCode','minorUnits','totalMinor','paidMinor','creditedMinor','customerCreditMinor','outstandingMinor','cashAccountName','paymentMethodName','allowPartial','configurationFingerprint','blocker']) ||
    v.legalEntityId !== q.legalEntityId || v.branchId !== q.branchId || v.invoiceId !== q.invoiceId || !isInventoryVersion(v.version) || !currency(v.currencyCode) ||
    typeof v.minorUnits !== 'number' || !Number.isInteger(v.minorUnits) || v.minorUnits < 0 || v.minorUnits > 6 || !isPaymentMinor(v.totalMinor) ||
    !nonnegative(v.paidMinor) || !nonnegative(v.creditedMinor) || !nonnegative(v.outstandingMinor) || !nonnegative(v.customerCreditMinor) ||
    BigInt(v.paidMinor) > BigInt(v.totalMinor) || BigInt(v.creditedMinor) > BigInt(v.totalMinor) || typeof v.allowPartial !== 'boolean' ||
    !(v.cashAccountName === null || typeof v.cashAccountName === 'string') || !(v.paymentMethodName === null || typeof v.paymentMethodName === 'string')) return false
  const sums = calculateSalesOutstanding(BigInt(v.totalMinor),BigInt(v.paidMinor),BigInt(v.creditedMinor))
  if (sums.outstanding.toString() !== v.outstandingMinor || sums.customerCredit.toString() !== v.customerCreditMinor) return false
  if (v.blocker === null) return sums.outstanding > 0n && fingerprint(v.configurationFingerprint) && !!v.cashAccountName && !!v.paymentMethodName
  return SALES_SETTLEMENT_BLOCKERS.some(k => k === v.blocker) && v.configurationFingerprint === null && !v.allowPartial && (v.blocker === 'FULLY_PAID' ? sums.outstanding === 0n : sums.outstanding > 0n)
}
export function isMatchingSalesSettlementResult(v: unknown, q: SalesSettlementRequest): v is SalesSettlementResult {
  return isInventoryRecord(v) && hasExactInventoryKeys(v,[...keys,'paymentId','paymentCode','journalCode','currencyCode','amountMinor','idempotencyKey']) &&
    v.legalEntityId === q.legalEntityId && v.branchId === q.branchId && v.invoiceId === q.invoiceId && isInventoryUuid(v.paymentId) &&
    typeof v.paymentCode === 'string' && /^SR-\d{6,12}$/.test(v.paymentCode) && typeof v.journalCode === 'string' && /^SRJ-\d{6,12}$/.test(v.journalCode) &&
    v.currencyCode === q.currencyCode && v.amountMinor === q.amountMinor && v.idempotencyKey === q.idempotencyKey
}
