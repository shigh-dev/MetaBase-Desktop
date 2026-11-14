// src/shared/contracts/rpc.ts

export const RPC_CHANNEL = 'metabase:rpc' as const
export const RPC_PROTOCOL_VERSION = 1 as const

export const RPC_LIMITS = {
  requestBytes: 65_536,
  responseBytes: 262_144,
  maxDepth: 16,
  maxNodes: 10_000
} as const

export type RpcErrorCode =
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
  'INTERNAL_ERROR'
])

function isRecord(value: unknown): value is Record<string, unknown> {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    return false
  }

  const prototype: unknown = Object.getPrototypeOf(value)

  return prototype === Object.prototype || prototype === null
}

export function isRpcMethod(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 96 &&
    METHOD_PATTERN.test(value)
  )
}

export function isRpcRequestId(value: unknown): value is string {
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

  function inspect(current: unknown, depth: number): boolean {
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

      return current.every((item) => inspect(item, depth + 1))
    }

    if (!isRecord(current)) {
      return false
    }

    if (Object.getOwnPropertySymbols(current).length > 0) {
      return false
    }

    return Object.entries(current).every(([key, item]) => {
      if (
        key === '__proto__' ||
        key === 'constructor' ||
        key === 'prototype'
      ) {
        return false
      }

      return inspect(item, depth + 1)
    })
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

export function isRpcRequest(value: unknown): value is RpcRequest {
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

  return isBoundedRpcValue(value, RPC_LIMITS.requestBytes)
}

export function isRpcResponse(value: unknown): value is RpcResponse {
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
      ERROR_CODES.has(value.error.code as RpcErrorCode)
    )
  }

  return false
}