// src\shared\contracts\pos\pos-terminals.ts
export const POS_TERMINAL_METHODS = {
  LIST: 'pos.terminals.list',
  GET: 'pos.terminals.get',
  CREATE: 'pos.terminals.create',
  UPDATE: 'pos.terminals.update',
  CHANGE_STATUS: 'pos.terminals.change-status'
} as const

export const POS_TERMINAL_TYPES = ['FIXED', 'MOBILE', 'SELF_SERVICE', 'VIRTUAL'] as const
export type PosTerminalType = (typeof POS_TERMINAL_TYPES)[number]
export const POS_TERMINAL_STATUSES = [
  'DRAFT', 'ACTIVE', 'SUSPENDED', 'DISABLED', 'RETIRED', 'ARCHIVED'
] as const
export type PosTerminalStatus = (typeof POS_TERMINAL_STATUSES)[number]
export const POS_TERMINAL_TARGET_STATUSES = [
  'ACTIVE', 'SUSPENDED', 'DISABLED', 'RETIRED', 'ARCHIVED'
] as const
export type PosTerminalTargetStatus = (typeof POS_TERMINAL_TARGET_STATUSES)[number]

export interface PosScope {
  readonly legalEntityId: string
  readonly branchId: string
}

export interface PosTerminalListRequest extends PosScope {
  readonly page: number
  readonly pageSize: number
  readonly status?: PosTerminalStatus
}
export interface PosTerminalIdRequest extends PosScope {
  readonly terminalId: string
}
export interface PosTerminalCreateRequest extends PosScope {
  readonly code: string
  readonly name: string
  readonly type: PosTerminalType
  readonly defaultWarehouseId: string
  readonly defaultCurrencyCode: string
  readonly defaultPriceListId: string
  readonly allowsCashPayments?: boolean
  readonly allowsNonCashPayments?: boolean
  readonly allowsReturns?: boolean
}
export interface PosTerminalUpdateRequest extends PosTerminalIdRequest {
  readonly version: number
  readonly name: string
  readonly defaultWarehouseId: string
  readonly defaultCurrencyCode: string
  readonly defaultPriceListId: string
  readonly allowsCashPayments?: boolean
  readonly allowsNonCashPayments?: boolean
  readonly allowsReturns?: boolean
}
export interface PosTerminalChangeStatusRequest extends PosTerminalIdRequest {
  readonly version: number
  readonly status: PosTerminalTargetStatus
}
export interface PosTerminalRecord extends PosScope {
  readonly id: string
  readonly code: string
  readonly name: string
  readonly type: PosTerminalType
  readonly status: PosTerminalStatus
  readonly defaultWarehouseId: string | null
  readonly defaultCurrencyCode: string | null
  readonly defaultPriceListId: string | null
  readonly allowsCashPayments: boolean
  readonly allowsNonCashPayments: boolean
  readonly allowsReturns: boolean
  readonly requiresDeviceBinding: boolean
  readonly isOfflineEnabled: boolean
  readonly version: number
  readonly createdAt: string
  readonly updatedAt: string
}
export interface PosTerminalListResult {
  readonly items: readonly PosTerminalRecord[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const keys = (v: Record<string, unknown>, required: readonly string[], optional: readonly string[] = []): boolean =>
  required.every((k) => Object.prototype.hasOwnProperty.call(v, k)) &&
  Object.keys(v).every((k) => required.includes(k) || optional.includes(k))
const id = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const code = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Z][A-Z0-9_-]{1,39}$/.test(v)
const name = (v: unknown): v is string =>
  typeof v === 'string' && v.trim().length >= 2 && v.trim().length <= 120 && !/[\x00-\x1f]/.test(v)
const bool = (v: unknown): v is boolean => typeof v === 'boolean'
const optionalFlags = (v: Record<string, unknown>): boolean =>
  ['allowsCashPayments', 'allowsNonCashPayments', 'allowsReturns']
    .every((k) => v[k] === undefined || bool(v[k])) &&
  (v.allowsCashPayments !== false || v.allowsNonCashPayments !== false)
const scope = (v: Record<string, unknown>): boolean => id(v.legalEntityId) && id(v.branchId)
const selector = (v: Record<string, unknown>): boolean =>
  id(v.defaultWarehouseId) && id(v.defaultPriceListId) &&
  typeof v.defaultCurrencyCode === 'string' && /^(AFN|USD)$/.test(v.defaultCurrencyCode)
const typeValue = (v: unknown): v is PosTerminalType =>
  typeof v === 'string' && POS_TERMINAL_TYPES.some((t) => t === v)
const statusValue = (v: unknown): v is PosTerminalStatus =>
  typeof v === 'string' && POS_TERMINAL_STATUSES.some((t) => t === v)
const targetStatus = (v: unknown): v is PosTerminalTargetStatus =>
  typeof v === 'string' && POS_TERMINAL_TARGET_STATUSES.some((t) => t === v)
const version = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0

export function isPosTerminalListRequest(v: unknown): v is PosTerminalListRequest {
  return isRecord(v) && keys(v, ['legalEntityId', 'branchId', 'page', 'pageSize'], ['status']) &&
    scope(v) && Number.isSafeInteger(v.page) && Number(v.page) >= 1 && Number(v.page) <= 100000 &&
    Number.isSafeInteger(v.pageSize) && Number(v.pageSize) >= 1 && Number(v.pageSize) <= 100 &&
    (v.status === undefined || statusValue(v.status))
}
export function isPosTerminalIdRequest(v: unknown): v is PosTerminalIdRequest {
  return isRecord(v) && keys(v, ['legalEntityId', 'branchId', 'terminalId']) && scope(v) && id(v.terminalId)
}
export function isPosTerminalCreateRequest(v: unknown): v is PosTerminalCreateRequest {
  return isRecord(v) && keys(v,
    ['legalEntityId', 'branchId', 'code', 'name', 'type', 'defaultWarehouseId',
      'defaultCurrencyCode', 'defaultPriceListId'],
    ['allowsCashPayments', 'allowsNonCashPayments', 'allowsReturns']) &&
    scope(v) && code(v.code) && name(v.name) && typeValue(v.type) && selector(v) && optionalFlags(v)
}
export function isPosTerminalUpdateRequest(v: unknown): v is PosTerminalUpdateRequest {
  return isRecord(v) && keys(v,
    ['legalEntityId', 'branchId', 'terminalId', 'version', 'name', 'defaultWarehouseId',
      'defaultCurrencyCode', 'defaultPriceListId'],
    ['allowsCashPayments', 'allowsNonCashPayments', 'allowsReturns']) &&
    scope(v) && id(v.terminalId) && version(v.version) && name(v.name) &&
    selector(v) && optionalFlags(v)
}
export function isPosTerminalChangeStatusRequest(v: unknown): v is PosTerminalChangeStatusRequest {
  return isRecord(v) && keys(v, ['legalEntityId', 'branchId', 'terminalId', 'version', 'status']) &&
    scope(v) && id(v.terminalId) && version(v.version) && targetStatus(v.status)
}
