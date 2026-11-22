// src\shared\contracts\pos\pos-sessions.ts
import type { PosScope } from './pos-terminals'

export const POS_SESSION_METHODS = {
  LIST: 'pos.sessions.list',
  GET: 'pos.sessions.get',
  OPEN: 'pos.sessions.open',
  SUSPEND: 'pos.sessions.suspend',
  RESUME: 'pos.sessions.resume'
} as const
export const POS_SESSION_STATUSES = [
  'OPENING', 'OPEN', 'SUSPENDED', 'CLOSING', 'PENDING_APPROVAL',
  'CLOSED', 'FORCE_CLOSED', 'CANCELLED'
] as const
export type PosSessionStatus = (typeof POS_SESSION_STATUSES)[number]
export interface PosSessionListRequest extends PosScope {
  readonly posTerminalId: string
  readonly page: number
  readonly pageSize: number
}
export interface PosSessionIdRequest extends PosScope {
  readonly posSessionId: string
}
export interface PosSessionOpenRequest extends PosScope {
  readonly posTerminalId: string
  readonly idempotencyKey: string
}
export interface PosSessionTransitionRequest extends PosSessionIdRequest {
  readonly version: number
}
export interface PosSessionRecord extends PosScope {
  readonly id: string
  readonly posTerminalId: string
  readonly sessionKey: string
  readonly sessionNumber: string | null
  readonly shiftNumber: string | null
  readonly businessDate: string
  readonly status: PosSessionStatus
  readonly cashierUserId: string | null
  readonly version: number
  readonly openedAt: string | null
  readonly suspendedAt: string | null
  readonly resumedAt: string | null
  readonly allowNewSales: boolean
  readonly allowCashDrawerAccess: boolean
  readonly isOfflineSession: boolean
}
export interface PosSessionListResult {
  readonly items: readonly PosSessionRecord[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
}
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const keys = (v: Record<string, unknown>, items: readonly string[]): boolean =>
  Object.keys(v).length === items.length &&
  items.every((k) => Object.prototype.hasOwnProperty.call(v, k))
const uuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const scope = (v: Record<string, unknown>): boolean => uuid(v.legalEntityId) && uuid(v.branchId)
export function isPosSessionListRequest(v: unknown): v is PosSessionListRequest {
  return isRecord(v) && keys(v,
    ['legalEntityId', 'branchId', 'posTerminalId', 'page', 'pageSize']) &&
    scope(v) && uuid(v.posTerminalId) && Number.isSafeInteger(v.page) &&
    Number(v.page) >= 1 && Number(v.page) <= 100000 &&
    Number.isSafeInteger(v.pageSize) && Number(v.pageSize) >= 1 && Number(v.pageSize) <= 100
}
export function isPosSessionIdRequest(v: unknown): v is PosSessionIdRequest {
  return isRecord(v) && keys(v, ['legalEntityId', 'branchId', 'posSessionId']) &&
    scope(v) && uuid(v.posSessionId)
}
export function isPosSessionOpenRequest(v: unknown): v is PosSessionOpenRequest {
  return isRecord(v) && keys(v,
    ['legalEntityId', 'branchId', 'posTerminalId', 'idempotencyKey']) &&
    scope(v) && uuid(v.posTerminalId) && typeof v.idempotencyKey === 'string' &&
    /^[A-Za-z0-9][A-Za-z0-9_-]{11,95}$/.test(v.idempotencyKey)
}
export function isPosSessionTransitionRequest(v: unknown): v is PosSessionTransitionRequest {
  return isRecord(v) && keys(v,
    ['legalEntityId', 'branchId', 'posSessionId', 'version']) &&
    scope(v) && uuid(v.posSessionId) && Number.isSafeInteger(v.version) && Number(v.version) > 0
}
