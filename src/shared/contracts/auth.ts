// src/shared/contracts/auth.ts

export const AUTH_METHODS = {
  LOGIN: 'auth.login',
  STATUS: 'auth.status',
  LOGOUT: 'auth.logout',
  LOCK: 'auth.lock',
  UNLOCK: 'auth.unlock',
  CHANGE_PASSWORD: 'auth.change-password'
} as const

export const AUTH_LIMITS = {
  usernameMax: 32,
  passwordMaxBytes: 512,
  passwordMin: 8,
  passwordMax: 128,
  maxFailedAttempts: 5,
  lockMinutes: 15,
  idleMinutes: 15,
  sessionHours: 8
} as const

export type AuthErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'RATE_LIMITED'
  | 'ACCOUNT_LOCKED'
  | 'AUTH_REQUIRED'
  | 'SESSION_LOCKED'
  | 'PASSWORD_CHANGE_REQUIRED'
  | 'ACCESS_DENIED'
  | 'UNAVAILABLE'

export interface AuthLoginRequest {
  username: string
  password: string
}

export interface AuthUnlockRequest {
  password: string
}

export interface AuthChangePasswordRequest {
  currentPassword: string
  newPassword: string
}

export interface AuthIdentity {
  userId: string
  tenantId: string
  deviceId: string
  username: string
  mustChangePassword: boolean
}

export interface AuthSessionInfo {
  expiresAt: string
  idleExpiresAt: string
}

export type AuthStatus =
  | {
      state: 'ANONYMOUS'
    }
  | {
      state: 'AUTHENTICATED' | 'LOCKED'
      identity: AuthIdentity
      session: AuthSessionInfo
    }

export type AuthLoginResult = Extract<
  AuthStatus,
  { state: 'AUTHENTICATED' | 'LOCKED' }
>

export type AuthLogoutResult = {
  state: 'ANONYMOUS'
}

export type AuthPasswordChangeResult = {
  state: 'ANONYMOUS'
}

export type AuthChangePasswordResult =
  AuthPasswordChangeResult

const USERNAME_PATTERN =
  /^[a-zA-Z][a-zA-Z0-9._-]{2,31}$/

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

function hasExactFields(
  value: Record<string, unknown>,
  fields: readonly string[]
): boolean {
  const actual = Object.keys(value)

  return (
    actual.length === fields.length &&
    fields.every((field) =>
      Object.hasOwn(value, field)
    )
  )
}

export function normalizeAuthUsername(
  value: string
): string {
  return value.toLowerCase()
}

export function isAuthUsername(
  value: unknown
): value is string {
  return (
    typeof value === 'string' &&
    value.length <= AUTH_LIMITS.usernameMax &&
    USERNAME_PATTERN.test(value)
  )
}

export function isAuthPasswordInput(
  value: unknown
): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= AUTH_LIMITS.passwordMaxBytes &&
    new TextEncoder().encode(value).byteLength <=
      AUTH_LIMITS.passwordMaxBytes
  )
}
export function isNewAuthPassword(
  value: unknown
): value is string {
  return (
    typeof value === 'string' &&
    value.length >= AUTH_LIMITS.passwordMin &&
    value.length <= AUTH_LIMITS.passwordMax &&
    !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value) &&
    new TextEncoder().encode(value).byteLength <=
      AUTH_LIMITS.passwordMaxBytes
  )
}

export type PasswordStrengthLevel =
  | 'empty'
  | 'weak'
  | 'medium'
  | 'strong'

export function getPasswordStrength(
  password: string
): PasswordStrengthLevel {
  if (!password) return 'empty'

  if (
    /^(.)\1+$/u.test(password) ||
    /(?:password|123456|qwerty|admin|metabase)/iu.test(password)
  ) {
    return 'weak'
  }

  const checks = [
    password.length >= 8,
    password.length >= 12,
    password.length >= 16,
    password.length >= 20,
    /[a-z]/u.test(password) && /[A-Z]/u.test(password),
    /\p{N}/u.test(password),
    /[^\p{L}\p{N}\s]/u.test(password)
  ]

  const score = checks.filter(Boolean).length

  if (score >= 5) return 'strong'
  if (score >= 3) return 'medium'

  return 'weak'
}
export function isAuthLoginRequest(
  value: unknown
): value is AuthLoginRequest {
  if (
    !isRecord(value) ||
    !hasExactFields(value, ['username', 'password'])
  ) {
    return false
  }

  return (
    isAuthUsername(value.username) &&
    isAuthPasswordInput(value.password)
  )
}

export function isAuthUnlockRequest(
  value: unknown
): value is AuthUnlockRequest {
  return (
    isRecord(value) &&
    hasExactFields(value, ['password']) &&
    isAuthPasswordInput(value.password)
  )
}

export function isAuthChangePasswordRequest(
  value: unknown
): value is AuthChangePasswordRequest {
  if (
    !isRecord(value) ||
    !hasExactFields(
      value,
      ['currentPassword', 'newPassword']
    )
  ) {
    return false
  }

    return (
    isAuthPasswordInput(value.currentPassword) &&
    isNewAuthPassword(value.newPassword)
  )
}

export function isAuthEmptyPayload(
  value: unknown
): value is null {
  return value === null
}