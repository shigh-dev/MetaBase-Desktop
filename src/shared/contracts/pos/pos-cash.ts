// src\shared\contracts\pos\pos-cash.ts
import type { PosSessionIdRequest } from './pos-sessions'

export const POS_CASH_METHODS = {
  SUMMARY: 'pos.cash.summary',
  LIST: 'pos.cash.list',
  POST_MANUAL: 'pos.cash.post-manual'
} as const
export const POS_MANUAL_CASH_TYPES = ['OPENING_FLOAT', 'CASH_IN', 'CASH_OUT', 'CASH_DROP'] as const
export type PosManualCashType = (typeof POS_MANUAL_CASH_TYPES)[number]
export interface PosCashSummaryRequest extends PosSessionIdRequest {}
export interface PosCashListRequest extends PosSessionIdRequest {
  readonly page: number
  readonly pageSize: number
}
export interface PosCashPostManualRequest extends PosSessionIdRequest {
  readonly type: PosManualCashType
  readonly amountMinor: string
  readonly idempotencyKey: string
  readonly referenceNumber?: string
  readonly reasonCode?: string
}
export interface PosCashMovementRecord {
  readonly id: string
  readonly posSessionId: string
  readonly currencyCode: string
  readonly movementSequence: string
  readonly type: string
  readonly direction: 'IN' | 'OUT'
  readonly status: string
  readonly amountMinor: string
  readonly occurredAt: string
  readonly referenceNumber: string | null
}
export interface PosCashSummary {
  readonly posSessionId: string
  readonly currencyCode: string
  readonly openingFloatMinor: string
  readonly cashInMinor: string
  readonly cashOutMinor: string
  readonly cashDropsMinor: string
  readonly expectedCashMinor: string
  readonly movementCount: string
  readonly lastMovementSequence: string
  readonly lastMovementId: string | null
  readonly lastEventId: string | null
  readonly postingSupported: boolean
}
export interface PosCashListResult {
  readonly items: readonly PosCashMovementRecord[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
}
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const exact = (o: Record<string, unknown>, required: readonly string[], optional: readonly string[] = []) =>
  required.every(k => Object.prototype.hasOwnProperty.call(o, k)) &&
  Object.keys(o).every(k => required.includes(k) || optional.includes(k))
const uuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const scoped = (v: Record<string, unknown>) => uuid(v.legalEntityId) && uuid(v.branchId) && uuid(v.posSessionId)
const positiveMinor = (v: unknown): v is string =>
  typeof v === 'string' && /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n
export function isPosCashSummaryRequest(v: unknown): v is PosCashSummaryRequest {
  return object(v) && exact(v, ['legalEntityId', 'branchId', 'posSessionId']) && scoped(v)
}
export function isPosCashListRequest(v: unknown): v is PosCashListRequest {
  return object(v) && exact(v, ['legalEntityId', 'branchId', 'posSessionId', 'page', 'pageSize']) &&
    scoped(v) && Number.isSafeInteger(v.page) && Number(v.page) >= 1 && Number(v.page) <= 100000 &&
    Number.isSafeInteger(v.pageSize) && Number(v.pageSize) >= 1 && Number(v.pageSize) <= 100
}
export function isPosCashPostManualRequest(v: unknown): v is PosCashPostManualRequest {
  return object(v) && exact(v, ['legalEntityId', 'branchId', 'posSessionId', 'type', 'amountMinor', 'idempotencyKey'],
    ['referenceNumber', 'reasonCode']) && scoped(v) &&
    POS_MANUAL_CASH_TYPES.some(type => type === v.type) && positiveMinor(v.amountMinor) &&
    typeof v.idempotencyKey === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{11,95}$/.test(v.idempotencyKey) &&
    (v.referenceNumber === undefined || (typeof v.referenceNumber === 'string' &&
      /^[A-Za-z0-9][A-Za-z0-9 ._\/-]{0,79}$/.test(v.referenceNumber))) &&
    (v.reasonCode === undefined || (typeof v.reasonCode === 'string' &&
      /^[A-Z][A-Z0-9_]{1,39}$/.test(v.reasonCode)))
}
