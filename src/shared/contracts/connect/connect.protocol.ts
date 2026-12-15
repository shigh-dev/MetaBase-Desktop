// src/shared/contracts/connect/connect.protocol.ts
export const CONNECT_PROTOCOL = '/metabase/connect/control/4.0.0'
export const CONNECT_READ_PROTOCOL = '/metabase/connect/read/4.0.0'
export const CONNECT_VERSION = 1 as const
export const CONNECT_MAX_FRAME = 96 * 1024
export const CONNECT_TIMEOUT_MS = 15_000
export const CONNECT_INVITE_MS = 5 * 60_000
export function connectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
export function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}
export function isConnectPeerId(value: unknown): value is string {
  return typeof value === 'string' && /^12D3KooW[1-9A-HJ-NP-Za-km-z]{44}$/.test(value)
}
export function isConnectLabel(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 96 && !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(value)
}
