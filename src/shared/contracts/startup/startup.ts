// src/shared/contracts/startup.ts

export const STARTUP_METHODS = { STATUS: 'startup.status' } as const

export const STARTUP_DESTINATIONS = {
  REGISTRATION_REQUIRED: '/registration',
  LICENSE_REQUIRED: '/license',
  LOGIN_REQUIRED: '/login',
  LOCK_REQUIRED: '/lock',
  APP_READY: '/workspace',
  BLOCKED: '/startup'
} as const

export type StartupState = keyof typeof STARTUP_DESTINATIONS

export const STARTUP_REASONS = [
  'DATABASE_UNAVAILABLE',
  'DATABASE_MIGRATION_REQUIRED',
  'DATABASE_INTEGRITY_FAILED',
  'INSTALLATION_RESET_REQUIRES_RECOVERY',
  'INSTALLATION_IDENTITY_MISMATCH',
  'REGISTRATION_STATE_INVALID',
  'LICENSE_REQUIRED',
  'LICENSE_EXPIRED',
  'LICENSE_INVALID',
  'LICENSE_REVOKED',
  'LICENSE_DEVICE_MISMATCH',
  'LICENSE_TENANT_MISMATCH',
  'LICENSE_CLOCK_UNTRUSTED',
  'LICENSE_BLOCKED',
  'PASSWORD_CHANGE_REQUIRED',
  'SESSION_UNAVAILABLE',
  'STARTUP_UNAVAILABLE'
] as const

export type StartupReason = (typeof STARTUP_REASONS)[number]

export interface StartupResult {
  state: StartupState
  checkedAt: string
  reason: StartupReason | null
}

export function isStartupResult(value: unknown): value is StartupResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const item = value as Record<string, unknown>
  return (
    typeof item.state === 'string' &&
    Object.hasOwn(STARTUP_DESTINATIONS, item.state) &&
    typeof item.checkedAt === 'string' &&
    (item.reason === null || STARTUP_REASONS.some((reason) => reason === item.reason)) &&
    (item.state !== 'BLOCKED' || item.reason !== null)
  )
}
