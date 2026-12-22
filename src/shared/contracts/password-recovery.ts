// src/shared/contracts/password-recovery.ts

import { isAuthPasswordInput, isNewAuthPassword } from './auth'

export const RECOVERY_METHODS = {
  STATUS: 'password-recovery.status',
  VERIFY: 'password-recovery.verify',
  RESET: 'password-recovery.reset',
  CANCEL: 'password-recovery.cancel',
  SETTINGS_STATUS: 'password-recovery.settings-status',
  ENROLL_BEGIN: 'password-recovery.enroll-begin',
  ENROLL_CONFIRM: 'password-recovery.enroll-confirm',
  ENROLL_CANCEL: 'password-recovery.enroll-cancel',
  DISABLE: 'password-recovery.disable'
} as const

export const RECOVERY_SETTINGS_POLICY = 'password-recovery.self'
export const RECOVERY_SETTINGS_METHODS = [
  RECOVERY_METHODS.SETTINGS_STATUS,
  RECOVERY_METHODS.ENROLL_BEGIN,
  RECOVERY_METHODS.ENROLL_CONFIRM,
  RECOVERY_METHODS.ENROLL_CANCEL,
  RECOVERY_METHODS.DISABLE
] as const

export const RECOVERY_LIMITS = {
  digits: 6,
  periodSeconds: 30,
  maxAttempts: 5,
  attemptWindowMs: 15 * 60_000,
  enrollmentMs: 5 * 60_000,
  grantMs: 5 * 60_000
} as const

export type RecoveryError =
  | 'NOT_ENABLED' | 'INVALID_CODE' | 'RATE_LIMITED' | 'INVALID_PASSWORD'
  | 'PASSWORD_POLICY' | 'SAME_PASSWORD' | 'EXPIRED' | 'ACCESS_DENIED'
  | 'UNAVAILABLE' | 'BUSY' | 'ALREADY_ENABLED'

export type RecoveryResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: RecoveryError }

export type RecoveryStatus = {
  state: 'DISABLED' | 'ACTIVE' | 'UNAVAILABLE'
}

export interface RecoveryQr {
  size: number
  cells: string
}
export interface EnrollmentResult {
  token: string
  qr: RecoveryQr
  expiresInMs: number
}
export interface RecoveryGrant {
  token: string
  expiresInMs: number
}
export type RecoveryResetResult = { username: string }

export interface RecoveryPasswordRequest { password: string }
export type RecoveryDisableRequest = RecoveryPasswordRequest & RecoveryCodeRequest
export interface RecoveryCodeRequest { code: string }
export interface RecoveryTokenRequest { token: string }
export type RecoveryConfirmRequest = RecoveryTokenRequest & RecoveryCodeRequest
export interface RecoveryResetRequest extends RecoveryTokenRequest {
  newPassword: string
  confirmPassword: string
}

function exact(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype: unknown = Object.getPrototypeOf(value)
  return (prototype === Object.prototype || prototype === null) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

export function normalizeRecoveryCode(value: string): string {
  return value
    .replace(/[\u06f0-\u06f9]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[^0-9]/g, '')
    .slice(0, RECOVERY_LIMITS.digits)
}

export function isRecoveryCode(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9]{6}$/.test(value)
}

function isToken(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
}

export function isEmptyRecoveryRequest(value: unknown): value is null {
  return value === null
}
export function isRecoveryPasswordRequest(value: unknown): value is RecoveryPasswordRequest {
  return exact(value, ['password']) && isAuthPasswordInput(value.password)
}
export function isRecoveryDisableRequest(value: unknown): value is RecoveryDisableRequest {
  return exact(value, ['password', 'code']) && isAuthPasswordInput(value.password) && isRecoveryCode(value.code)
}
export function isRecoveryCodeRequest(value: unknown): value is RecoveryCodeRequest {
  return exact(value, ['code']) && isRecoveryCode(value.code)
}
export function isRecoveryTokenRequest(value: unknown): value is RecoveryTokenRequest {
  return exact(value, ['token']) && isToken(value.token)
}
export function isRecoveryConfirmRequest(value: unknown): value is RecoveryConfirmRequest {
  return exact(value, ['token', 'code']) && isToken(value.token) && isRecoveryCode(value.code)
}
export function isRecoveryResetRequest(value: unknown): value is RecoveryResetRequest {
  return exact(value, ['token', 'newPassword', 'confirmPassword']) &&
    isToken(value.token) && isNewAuthPassword(value.newPassword) &&
    value.confirmPassword === value.newPassword
}
export function isRecoveryQr(value: unknown): value is RecoveryQr {
  return exact(value, ['size', 'cells']) && typeof value.size === 'number' &&
    Number.isInteger(value.size) && value.size >= 21 && value.size <= 177 &&
    (value.size - 21) % 4 === 0 && typeof value.cells === 'string' &&
    value.cells.length === value.size * value.size && /^[01]+$/.test(value.cells)
}
