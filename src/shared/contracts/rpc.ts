// src/shared/contracts/rpc.ts
import {errors as updateErrors,type UpdateError} from './update/update'
import { CLOUD_ERRORS,CONNECT_OPERATION_ERRORS,type CloudError,type ConnectOperationError } from './connect/connect.cloud'

import { BACKUP_CONTROL_ERROR_CODES, type BackupControlErrorCode } from './backup/backup-control'

export const RPC_CHANNEL = 'metabase:rpc' as const
export const RPC_PROTOCOL_VERSION = 1 as const

export const RPC_LIMITS = {
  requestBytes: 65_536,
  responseBytes: 262_144,
  maxDepth: 16,
  maxNodes: 10_000
} as const

export const CATALOG_RPC_ERROR_CODES = [
  'CATALOG_BRAND_IN_USE',
  'CATALOG_BRAND_LOCKED_OR_CONFLICT',
  'CATALOG_BRAND_NOT_FOUND',
  'CATALOG_CATEGORY_CYCLE_OR_DEPTH',
  'CATALOG_CATEGORY_DEPTH_EXCEEDED',
  'CATALOG_CATEGORY_IN_USE',
  'CATALOG_CATEGORY_DELETE_IN_USE',
  'CATALOG_CATEGORY_ACTIVE_PRODUCTS',
  'CATALOG_CATEGORY_PRODUCT_DEPENDENCIES',
  'CATALOG_CATEGORY_DELETE_CHANGED',
  'CATALOG_CATEGORY_PRODUCT_PERMISSION',
  'CATALOG_CATEGORY_DELETE_REQUIRES_ARCHIVE',
  'CATALOG_CATEGORY_PROTECTED',
  'CATALOG_CATEGORY_RESTORE_REQUIRED',
  'CATALOG_CATEGORY_LOCKED_OR_CONFLICT',
  'CATALOG_CATEGORY_NOT_FOUND',
  'CATALOG_CATEGORY_PARENT_INACTIVE',
  'CATALOG_CATEGORY_TREE_CONFLICT',
  'CATALOG_CONCURRENT_MODIFICATION',
  'CATALOG_DUPLICATE_VALUE',
  'CATALOG_GLOBAL_UNIT_CODE_RESERVED',
  'CATALOG_INVALID_REQUEST',
  'CATALOG_UNIT_IN_USE',
  'CATALOG_UNIT_NOT_FOUND',
  'CATALOG_UNIT_READ_ONLY',
  'CATALOG_VERSION_CONFLICT'
] as const

export type CatalogRpcErrorCode =
  (typeof CATALOG_RPC_ERROR_CODES)[number]

export const PRODUCT_RPC_ERROR_CODES = [
  'PRODUCT_OPENING_WAREHOUSE_INVALID',
  'PRODUCT_OPENING_PERMISSION',
  'PRODUCT_OPENING_QUANTITY_INVALID',
  'PRODUCT_OPENING_CONFLICT',
  'PRODUCT_OPENING_CURRENCY_INVALID',
  'PRODUCT_OPENING_COST_INVALID',
  'PRODUCT_OPENING_PERIOD_REQUIRED',
  'PRODUCT_OPENING_ACCOUNTS_REQUIRED',
  'PRODUCT_OPENING_NOT_ELIGIBLE',
  'PRODUCT_ATTRIBUTE_DATE_INVALID',
  'PRODUCT_ATTRIBUTE_DECIMAL_PRECISION',
  'PRODUCT_ATTRIBUTE_IN_USE',
  'PRODUCT_ATTRIBUTE_NOT_ACTIVE',
  'PRODUCT_ATTRIBUTE_NOT_FOUND',
  'PRODUCT_ATTRIBUTE_OPTION_INVALID',
  'PRODUCT_ATTRIBUTE_SCHEMA_IN_USE',
  'PRODUCT_ATTRIBUTE_SCOPE_INVALID',
  'PRODUCT_ATTRIBUTE_TYPE_MISMATCH',
  'PRODUCT_ATTRIBUTE_VALUE_NOT_FOUND',
  'PRODUCT_ATTRIBUTE_VALUE_OUT_OF_RANGE',
  'PRODUCT_BARCODE_NOT_FOUND',
  'PRODUCT_BASE_CONFIGURATION_REQUIRED',
  'PRODUCT_BASE_FRACTION_MISMATCH',
  'PRODUCT_BASE_UNIT_INVALID',
  'PRODUCT_BASE_UNIT_REQUIRED',
  'PRODUCT_BRAND_INVALID',
  'PRODUCT_CATEGORY_INVALID',
  'PRODUCT_CONCURRENT_MODIFICATION',
  'PRODUCT_CONVERSION_LOCKED',
  'PRODUCT_CONVERSION_NOT_FOUND',
  'PRODUCT_CONVERSION_PERIOD_OVERLAP',
  'PRODUCT_CONVERSION_UNIT_INCOMPATIBLE',
  'PRODUCT_CONVERSION_UNIT_NOT_ASSIGNED',
  'PRODUCT_DEFAULT_VARIANT_REQUIRED',
  'PRODUCT_DEPENDENCIES_EXIST',
  'PRODUCT_DELETE_INVENTORY',
'PRODUCT_DELETE_OPENING_PERIOD',
'PRODUCT_DELETE_OPENING_INVALID',
'PRODUCT_DELETE_COMMERCIAL',
  'PRODUCT_DELETE_PRICE_HISTORY',
  'PRODUCT_DELETE_FISCAL',
  'PRODUCT_DELETE_MEDIA_SHARED',
  'PRODUCT_DELETE_MEDIA_BUSY',
  'PRODUCT_DELETE_CONFIGURATION_PERMISSION',
  'PRODUCT_DELETE_CHANGED',
  'PRODUCT_DELETE_PROTECTED_CHILD',
  'PRODUCT_DUPLICATE_VALUE',
  'PRODUCT_EXPIRY_REQUIRES_LOTS',
  'PRODUCT_FRACTIONAL_UNIT_INVALID',
  'PRODUCT_INVALID_REQUEST',
  'PRODUCT_INVENTORY_FLAGS_INVALID',
  'PRODUCT_MEDIA_DECODE_FAILED',
  'PRODUCT_MEDIA_DIMENSIONS_INVALID',
  'PRODUCT_MEDIA_FILE_MISSING',
  'PRODUCT_MEDIA_FILE_UNAVAILABLE',
  'PRODUCT_MEDIA_FORMAT_UNSUPPORTED',
  'PRODUCT_MEDIA_INPUT_INVALID',
  'PRODUCT_MEDIA_INTEGRITY_FAILED',
  'PRODUCT_MEDIA_LOCAL_COPY_UNAVAILABLE',
  'PRODUCT_MEDIA_NOT_FOUND',
  'PRODUCT_MEDIA_PROCESSING_FAILED',
  'PRODUCT_MEDIA_SELECTION_CANCELLED',
  'PRODUCT_MEDIA_SESSION_CHANGED',
  'PRODUCT_MEDIA_TARGET_INVALID',
  'PRODUCT_MEDIA_TOO_LARGE',
  'PRODUCT_MEDIA_VARIANT_INVALID',
  'PRODUCT_MEDIA_VARIANT_NOT_FOUND',
  'PRODUCT_MEDIA_VERSION_CONFLICT',
  'PRODUCT_MEDIA_WINDOW_INVALID',
  'PRODUCT_NOT_FOUND',
  'PRODUCT_PURCHASE_UNIT_REQUIRED',
  'PRODUCT_READ_ONLY',
  'PRODUCT_REFERENCE_CONFLICT',
  'PRODUCT_REQUIRED_FIELDS_MISSING',
  'PRODUCT_SALES_UNIT_REQUIRED',
  'PRODUCT_STATUS_TRANSITION_INVALID',
  'PRODUCT_STOCK_UNIT_NOT_ALLOWED',
  'PRODUCT_STOCK_UNIT_REQUIRED',
  'PRODUCT_UNIT_IDENTITY_LOCKED',
  'PRODUCT_UNIT_INVALID',
  'PRODUCT_UNIT_IN_USE',
  'PRODUCT_UNIT_NOT_FOUND',
  'PRODUCT_UNIT_RANGE_INVALID',
  'PRODUCT_UNIT_SCALE_INVALID',
  'PRODUCT_VARIANTS_NOT_ALLOWED',
  'PRODUCT_VARIANT_IDENTITY_LOCKED',
  'PRODUCT_VARIANT_IN_USE',
  'PRODUCT_VARIANT_NOT_FOUND',
  'PRODUCT_VERSION_CONFLICT'
] as const

export type ProductRpcErrorCode =
  (typeof PRODUCT_RPC_ERROR_CODES)[number]

export const SALES_RPC_ERROR_CODES = ['SALES_PRICE_REQUIRED', 'SALES_PRICE_UNAVAILABLE', 'SALES_PRICE_CHANGED', 'SALES_CURRENCY_UNSUPPORTED', 'SALES_FX_RATE_REQUIRED', 'SALES_TAX_UNSUPPORTED', 'SALES_STOCK_INSUFFICIENT', 'SALES_STOCK_UNVERIFIED', 'SALES_ACCOUNTING_BLOCKED', 'SALES_RECEIPT_BLOCKED', 'SALES_ORDER_BLOCKED', 'SALES_DELIVERY_BLOCKED'] as const
export type SalesRpcErrorCode = (typeof SALES_RPC_ERROR_CODES)[number]

export type RpcErrorCode =
  | SalesRpcErrorCode
  | UpdateError
  | CloudError
  | ConnectOperationError
  | ProductRpcErrorCode
  | CatalogRpcErrorCode
  | BackupControlErrorCode
  | 'INVALID_REQUEST'
  | 'METHOD_NOT_FOUND'
  | 'INVALID_PAYLOAD'
  | 'ACCESS_DENIED'
  | 'AUTH_REQUIRED'
  | 'SETUP_REQUIRED'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'BUSY'
  | 'UNAVAILABLE'
  | 'INTERNAL_ERROR'
  | 'CONNECT_NO_ADDRESS'
  | 'CONNECT_INVITE_INVALID'
  | 'CONNECT_INVITE_EXPIRED'
  | 'CONNECT_SELF'
  | 'CONNECT_TIMEOUT'
  | 'CONNECT_UNREACHABLE'
  | 'CONNECT_PORT_BUSY'
  | 'CONNECT_ACCESS_DENIED'
  | 'CONNECT_CACHE_UNAVAILABLE'
  | 'CONNECT_CLIPBOARD_FAILED'
  | 'CONNECT_ID_INVALID'
  | 'CONNECT_ID_COLLISION'
  | 'CONNECT_DISCOVERY_FAILED'
  | 'CONNECT_ALREADY_PAIRED'

export type RpcAccess = 'public' | 'setup' | 'session'

export interface RpcRequest {
  readonly version: typeof RPC_PROTOCOL_VERSION
  readonly requestId: string
  readonly method: string
  readonly payload: unknown
}

export type RpcResponse<T = unknown> =
  | {
      readonly version: typeof RPC_PROTOCOL_VERSION
      readonly requestId: string
      readonly ok: true
      readonly data: T
    }
  | {
      readonly version: typeof RPC_PROTOCOL_VERSION
      readonly requestId: string
      readonly ok: false
      readonly error: {
        readonly code: RpcErrorCode
      }
    }

const METHOD_PATTERN =
  /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*){1,3}$/

const REQUEST_ID_PATTERN = /^[a-zA-Z0-9_-]{8,80}$/

const ERROR_CODES = new Set<RpcErrorCode>([
  'INVALID_REQUEST',
  'METHOD_NOT_FOUND',
  'INVALID_PAYLOAD',
  'ACCESS_DENIED',
  'AUTH_REQUIRED',
  'SETUP_REQUIRED',
  'CONFLICT',
  'RATE_LIMITED',
  'BUSY',
  'UNAVAILABLE',
  'INTERNAL_ERROR',
  'CONNECT_NO_ADDRESS',
  'CONNECT_INVITE_INVALID',
  'CONNECT_INVITE_EXPIRED',
  'CONNECT_SELF',
  'CONNECT_TIMEOUT',
  'CONNECT_UNREACHABLE',
  'CONNECT_PORT_BUSY',
  'CONNECT_ACCESS_DENIED',
  'CONNECT_CACHE_UNAVAILABLE',
  'CONNECT_CLIPBOARD_FAILED',
  'CONNECT_ID_INVALID',
  'CONNECT_ID_COLLISION',
  'CONNECT_DISCOVERY_FAILED',
  'CONNECT_ALREADY_PAIRED',
  ...SALES_RPC_ERROR_CODES,
  ...updateErrors,
  ...CLOUD_ERRORS,
  ...CONNECT_OPERATION_ERRORS,
  ...CATALOG_RPC_ERROR_CODES,
  ...PRODUCT_RPC_ERROR_CODES,
  ...BACKUP_CONTROL_ERROR_CODES
])

export function isRpcErrorCode(
  value: unknown
): value is RpcErrorCode {
  return (
    typeof value === 'string' &&
    ERROR_CODES.has(value as RpcErrorCode)
  )
}

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    return false
  }

  const prototype: unknown = Object.getPrototypeOf(value)

  return (
    prototype === Object.prototype ||
    prototype === null
  )
}

export function isRpcMethod(
  value: unknown
): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 96 &&
    METHOD_PATTERN.test(value)
  )
}

export function isRpcRequestId(
  value: unknown
): value is string {
  return (
    typeof value === 'string' &&
    REQUEST_ID_PATTERN.test(value)
  )
}

export function isBoundedRpcValue(
  value: unknown,
  maxBytes: number
): boolean {
  const visited = new Set<object>()
  let nodes = 0

  function inspect(
    current: unknown,
    depth: number
  ): boolean {
    nodes += 1

    if (
      nodes > RPC_LIMITS.maxNodes ||
      depth > RPC_LIMITS.maxDepth
    ) {
      return false
    }

    if (
      current === null ||
      typeof current === 'string' ||
      typeof current === 'boolean'
    ) {
      return true
    }

    if (typeof current === 'number') {
      return Number.isFinite(current)
    }

    if (typeof current !== 'object') {
      return false
    }

    if (visited.has(current)) {
      return false
    }

    visited.add(current)

    if (Array.isArray(current)) {
      if (current.length > RPC_LIMITS.maxNodes) {
        return false
      }

      return current.every(
        (item) => inspect(item, depth + 1)
      )
    }

    if (!isRecord(current)) {
      return false
    }

    if (Object.getOwnPropertySymbols(current).length > 0) {
      return false
    }

    return Object.entries(current).every(
      ([key, item]) => {
        if (
          key === '__proto__' ||
          key === 'constructor' ||
          key === 'prototype'
        ) {
          return false
        }

        return inspect(item, depth + 1)
      }
    )
  }

  try {
    if (!inspect(value, 0)) {
      return false
    }

    const serialized = JSON.stringify(value)

    return (
      typeof serialized === 'string' &&
      new TextEncoder().encode(serialized).byteLength <= maxBytes
    )
  } catch {
    return false
  }
}

export function isRpcRequest(
  value: unknown
): value is RpcRequest {
  if (!isRecord(value)) {
    return false
  }

  if (
    value.version !== RPC_PROTOCOL_VERSION ||
    !isRpcRequestId(value.requestId) ||
    !isRpcMethod(value.method) ||
    !Object.hasOwn(value, 'payload')
  ) {
    return false
  }

  if (Object.keys(value).length !== 4) {
    return false
  }

  return isBoundedRpcValue(
    value,
    RPC_LIMITS.requestBytes
  )
}

export function isRpcResponse(
  value: unknown
): value is RpcResponse {
  if (
    !isRecord(value) ||
    value.version !== RPC_PROTOCOL_VERSION ||
    !isRpcRequestId(value.requestId)
  ) {
    return false
  }

  if (value.ok === true) {
    return (
      Object.keys(value).length === 4 &&
      Object.hasOwn(value, 'data') &&
      isBoundedRpcValue(value, RPC_LIMITS.responseBytes)
    )
  }

  if (value.ok === false) {
    return (
      Object.keys(value).length === 4 &&
      isRecord(value.error) &&
      Object.keys(value.error).length === 1 &&
      isRpcErrorCode(value.error.code)
    )
  }

  return false
}
