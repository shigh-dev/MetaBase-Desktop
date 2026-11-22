// src\shared\contracts\pos\pos-cash-close.ts
import type { PosSessionIdRequest } from './pos-sessions'
import type { PosCashSummary } from './pos-cash'

export const POS_CASH_CLOSE_METHODS = {
  PREVIEW: 'pos.cash-close.preview',
  COUNT: 'pos.cash-close.count',
  FINALIZE: 'pos.cash-close.finalize'
} as const
export interface PosCashClosePreviewRequest extends PosSessionIdRequest {}
export interface PosCashCountRequest extends PosSessionIdRequest {
  readonly sessionVersion: number
  readonly countedCashMinor: string
  readonly idempotencyKey: string
}
export interface PosCashFinalizeRequest extends PosSessionIdRequest {
  readonly sessionVersion: number
  readonly closeVersion: number
}
export interface PosCashCloseRecord {
  readonly id: string
  readonly posSessionId: string
  readonly currencyCode: string
  readonly status: string
  readonly varianceStatus: string
  readonly expectedCashMinor: string
  readonly countedCashMinor: string | null
  readonly varianceMinor: string | null
  readonly sourceMovementSequence: string | null
  readonly requiresApproval: boolean
  readonly version: number
  readonly finalizedAt: string | null
}
export interface PosCashClosePreview {
  readonly sessionStatus: string
  readonly sessionVersion: number
  readonly ledger: PosCashSummary
  readonly close: PosCashCloseRecord | null
  readonly canCount: boolean
  readonly canFinalize: boolean
  readonly blockers: readonly string[]
}
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const exact = (o: Record<string, unknown>, names: readonly string[]) =>
  Object.keys(o).length === names.length && names.every(k => Object.prototype.hasOwnProperty.call(o, k))
const uuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const scoped = (v: Record<string, unknown>) => uuid(v.legalEntityId) && uuid(v.branchId) && uuid(v.posSessionId)
const version = (v: unknown) => Number.isSafeInteger(v) && Number(v) > 0
const minor = (v: unknown): v is string =>
  typeof v === 'string' && /^(0|[1-9][0-9]{0,18})$/.test(v) && BigInt(v) <= 9223372036854775807n
export function isPosCashClosePreviewRequest(v: unknown): v is PosCashClosePreviewRequest {
  return object(v) && exact(v, ['legalEntityId', 'branchId', 'posSessionId']) && scoped(v)
}
export function isPosCashCountRequest(v: unknown): v is PosCashCountRequest {
  return object(v) && exact(v, ['legalEntityId', 'branchId', 'posSessionId', 'sessionVersion',
    'countedCashMinor', 'idempotencyKey']) && scoped(v) && version(v.sessionVersion) && minor(v.countedCashMinor) &&
    typeof v.idempotencyKey === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{11,95}$/.test(v.idempotencyKey)
}
export function isPosCashFinalizeRequest(v: unknown): v is PosCashFinalizeRequest {
  return object(v) && exact(v, ['legalEntityId', 'branchId', 'posSessionId', 'sessionVersion', 'closeVersion']) &&
    scoped(v) && version(v.sessionVersion) && version(v.closeVersion)
}
