// src/main/modules/connect/connect.errors.ts
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcErrorCode } from '../../../shared/contracts/rpc'
const codes: Readonly<Record<string, RpcErrorCode>> = Object.freeze({
  CONNECT_ID_INVALID: 'CONNECT_ID_INVALID',
  CONNECT_ID_COLLISION: 'CONNECT_ID_COLLISION',
  CONNECT_DISCOVERY_FAILED: 'CONNECT_DISCOVERY_FAILED',
  CONNECT_ALREADY_PAIRED: 'CONNECT_ALREADY_PAIRED',
  CONNECT_NO_ADDRESS: 'CONNECT_NO_ADDRESS', CONNECT_INVITE_INVALID: 'CONNECT_INVITE_INVALID',
  CONNECT_INVITE_EXPIRED: 'CONNECT_INVITE_EXPIRED', CONNECT_SELF: 'CONNECT_SELF',
  CONNECT_REVOCATION_LIMIT: 'BUSY', CONNECT_PAIRING_BUSY: 'BUSY', CONNECT_SYNC_BUSY: 'BUSY', CONNECT_TIMEOUT: 'CONNECT_TIMEOUT',
  CONNECT_UNREACHABLE: 'CONNECT_UNREACHABLE', CONNECT_PORT_BUSY: 'CONNECT_PORT_BUSY',
  CONNECT_ACCESS_DENIED: 'CONNECT_ACCESS_DENIED', CONNECT_CACHE_UNAVAILABLE: 'CONNECT_CACHE_UNAVAILABLE',
  CONNECT_CLIPBOARD_FAILED: 'CONNECT_CLIPBOARD_FAILED', CONNECT_ENDPOINT_INVALID: 'CONNECT_INVITE_INVALID'
})
export function connectFault(error: unknown): RpcFault {
  if (error instanceof RpcFault) return error
  if (error instanceof Error && Object.hasOwn(codes,error.message)) return new RpcFault(codes[error.message])
  return new RpcFault('UNAVAILABLE')
}
export function transportFault(error: unknown, timedOut: boolean, stopped: boolean): Error {
  if (stopped) return new Error('CONNECT_ACCESS_DENIED')
  if (timedOut) return new Error('CONNECT_TIMEOUT')
  return error instanceof Error && Object.hasOwn(codes,error.message) ? error : new Error('CONNECT_UNREACHABLE')
}
