// All money is an exact integer string in the currency's minor unit.
import { isCurrencyCode } from './money'
import { isOpeningScale, openingRateFraction, type OpeningCurrencyConfig } from './inventory-opening-fx'
export const PARTY_OPENING_METHODS = {
  OPTIONS: 'parties.opening.options',
  LIST: 'parties.opening.list',
  POST: 'parties.opening.post',
  REVERSE: 'parties.opening.reverse'
} as const
export type PartyOpeningType = 'RECEIVABLE' | 'PAYABLE'
export interface PartyOpeningScope { readonly legalEntityId: string; readonly branchId: string }
export interface PartyOpeningLine {
  readonly accountType: PartyOpeningType
  readonly currencyCode: string
  readonly amountMinor: string
  readonly rate: string
  readonly paperDate: string
  readonly paperReference: string
  readonly description: string
}
export interface PartyOpeningBatch extends PartyOpeningScope {
  readonly operationId: string
  readonly lines: readonly PartyOpeningLine[]
}
export interface PartyOpeningPost extends PartyOpeningBatch {
  readonly partyId: string
  readonly partyVersion: number
}
export interface PartyOpeningList extends PartyOpeningScope {
  readonly partyId: string
  readonly page: number
  readonly pageSize: number
}
export interface PartyOpeningReverse extends PartyOpeningScope {
  readonly partyId: string
  readonly openingId: string
  readonly operationId: string
  readonly reason: string
}
export type PartyOpeningOptions = OpeningCurrencyConfig
export interface PartyOpeningRecord {
  readonly id: string
  readonly accountId: string
  readonly accountType: PartyOpeningType
  readonly documentCode: string
  readonly currencyCode: string
  readonly amountMinor: string
  readonly currencyMinorUnits: number
  readonly baseCurrencyCode: string
  readonly baseAmountMinor: string
  readonly baseMinorUnits: number
  readonly paperDate: string
  readonly paperReference: string
  readonly description: string
  readonly postedAt: string
  readonly journalId: string
  readonly reversesOpeningId: string | null
  readonly reversed: boolean
  readonly canReverse: boolean
}
export interface PartyFinancialAccountSummary {
  readonly id: string
  readonly accountCode: string
  readonly accountType: PartyOpeningType
  readonly currencyCode: string
  readonly currencyMinorUnits: number
  readonly balanceMinor: string
  readonly openingMinor: string
}
export interface PartyOpeningListResult {
  readonly accounts: readonly PartyFinancialAccountSummary[]
  readonly items: readonly PartyOpeningRecord[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
}
const MAX = 9223372036854775807n
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const controls = /[\u0000-\u001f\u007f-\u009f]/
const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const exact = (o: Record<string, unknown>, keys: readonly string[]) => Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o,k))
export const isPartyOpeningId = (v: unknown): v is string => typeof v === 'string' && uuid.test(v)
export function isPartyOpeningMoney(v: unknown): v is string {
  return typeof v === 'string' && /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v) <= MAX
}
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= max && !controls.test(v)
export function isPaperDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v < '1900-01-01') return false
  const d = new Date(v + 'T00:00:00.000Z')
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === v
}
export function isPartyOpeningLine(v: unknown): v is PartyOpeningLine {
  return obj(v) && exact(v,['accountType','currencyCode','amountMinor','rate','paperDate','paperReference','description']) &&
    (v.accountType === 'RECEIVABLE' || v.accountType === 'PAYABLE') && isCurrencyCode(v.currencyCode) &&
    isPartyOpeningMoney(v.amountMinor) && typeof v.rate === 'string' && openingRateFraction(v.rate)?.rate === v.rate &&
    isPaperDate(v.paperDate) && text(v.paperReference,120) && text(v.description,1000)
}
const scope = (v: Record<string,unknown>) => isPartyOpeningId(v.legalEntityId) && isPartyOpeningId(v.branchId)
export function isPartyOpeningScope(v: unknown): v is PartyOpeningScope {
  return obj(v) && exact(v,['legalEntityId','branchId']) && scope(v)
}
function batch(v: Record<string,unknown>): boolean {
  return scope(v) && isPartyOpeningId(v.operationId) &&
    Array.isArray(v.lines) && v.lines.length >= 1 && v.lines.length <= 50 && v.lines.every(isPartyOpeningLine) &&
    new Set(v.lines.map(l => JSON.stringify([l.accountType,l.currencyCode,l.paperReference.normalize('NFKC').toLowerCase(),l.paperDate,l.amountMinor]))).size === v.lines.length
}
export function isPartyOpeningBatch(v: unknown): v is PartyOpeningBatch {
  return obj(v) && exact(v,['legalEntityId','branchId','operationId','lines']) && batch(v)
}
export function isPartyOpeningPost(v: unknown): v is PartyOpeningPost {
  return obj(v) && exact(v,['legalEntityId','branchId','operationId','lines','partyId','partyVersion']) && batch(v) &&
    isPartyOpeningId(v.partyId) && typeof v.partyVersion === 'number' && Number.isSafeInteger(v.partyVersion) && v.partyVersion > 0
}
export function isPartyOpeningList(v: unknown): v is PartyOpeningList {
  return obj(v) && exact(v,['legalEntityId','branchId','partyId','page','pageSize']) && scope(v) && isPartyOpeningId(v.partyId) &&
    typeof v.page === 'number' && Number.isSafeInteger(v.page) && v.page >= 1 && v.page <= 100000 &&
    typeof v.pageSize === 'number' && Number.isSafeInteger(v.pageSize) && v.pageSize >= 1 && v.pageSize <= 100
}
export function isPartyOpeningReverse(v: unknown): v is PartyOpeningReverse {
  return obj(v) && exact(v,['legalEntityId','branchId','partyId','openingId','operationId','reason']) && scope(v) &&
    isPartyOpeningId(v.partyId) && isPartyOpeningId(v.openingId) && isPartyOpeningId(v.operationId) && text(v.reason,1000)
}
export function partyOpeningFx(amountMinor: string, rate: string, sourceScale: number, baseScale: number) {
  if (!isPartyOpeningMoney(amountMinor) || !isOpeningScale(sourceScale) || !isOpeningScale(baseScale)) return null
  const fraction = openingRateFraction(rate)
  if (!fraction || fraction.rate !== rate) return null
  let n = fraction.rateNumerator * 10n ** BigInt(baseScale)
  let d = fraction.rateDenominator * 10n ** BigInt(sourceScale)
  let a = n, b = d
  while (b) { const remainder = a % b; a = b; b = remainder }
  n /= a; d /= a
  const base = (BigInt(amountMinor) * n + d / 2n) / d
  return n <= MAX && d <= MAX && base > 0n && base <= MAX ? { numerator:n, denominator:d, amountMinor:BigInt(amountMinor), baseAmountMinor:base } : null
}
const signed = (v:unknown): v is string => typeof v==='string' && /^-?(?:0|[1-9][0-9]{0,19})$/.test(v)
const finiteCount=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const iso=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(new Date(v).getTime())
export function isPartyOpeningListResult(v:unknown):v is PartyOpeningListResult{
  if(!obj(v)||!Array.isArray(v.accounts)||!Array.isArray(v.items)||v.accounts.length>500||v.items.length>100||
    !finiteCount(v.total)||!finiteCount(v.page)||v.page<1||!finiteCount(v.pageSize)||v.pageSize<1||v.pageSize>100||v.items.length>v.pageSize)return false
  return v.accounts.every(a=>obj(a)&&isPartyOpeningId(a.id)&&typeof a.accountCode==='string'&&
    (a.accountType==='RECEIVABLE'||a.accountType==='PAYABLE')&&isCurrencyCode(a.currencyCode)&&typeof a.currencyMinorUnits==='number'&&Number.isInteger(a.currencyMinorUnits)&&a.currencyMinorUnits>=0&&a.currencyMinorUnits<=9&&signed(a.balanceMinor)&&signed(a.openingMinor))&&
    v.items.every(a=>obj(a)&&isPartyOpeningId(a.id)&&isPartyOpeningId(a.accountId)&&isPartyOpeningId(a.journalId)&&
    (a.accountType==='RECEIVABLE'||a.accountType==='PAYABLE')&&typeof a.documentCode==='string'&&
    isCurrencyCode(a.currencyCode)&&isCurrencyCode(a.baseCurrencyCode)&&isOpeningScale(a.currencyMinorUnits)&&isOpeningScale(a.baseMinorUnits)&&
    isPartyOpeningMoney(a.amountMinor)&&isPartyOpeningMoney(a.baseAmountMinor)&&isPaperDate(a.paperDate)&&
    typeof a.paperReference==='string'&&typeof a.description==='string'&&iso(a.postedAt)&&
    (a.reversesOpeningId===null||isPartyOpeningId(a.reversesOpeningId))&&typeof a.reversed==='boolean'&&typeof a.canReverse==='boolean')
}
