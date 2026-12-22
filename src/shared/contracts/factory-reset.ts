// Factory reset is an installation-local, owner-only operation.
import { isRecoveryPasswordRequest, isRecoveryCode, isRecoveryTokenRequest } from './password-recovery'
import type { RecoveryError, RecoveryGrant } from './password-recovery'

export const FACTORY_RESET_POLICY = 'factory-reset.owner'
export const FACTORY_RESET_METHODS = {
  BEGIN: 'factory-reset.begin',
  COMMIT: 'factory-reset.commit',
  CANCEL: 'factory-reset.cancel'
} as const
export const FACTORY_RESET_PHRASE = 'RESET'
export const FACTORY_RESET_GRANT_MS = 120_000
export const FACTORY_RESET_COOLDOWN_MS = 24 * 60 * 60_000
export type FactoryResetError = RecoveryError | 'COOLDOWN' | 'UNSAFE_STORAGE' | 'SCHEMA_MISMATCH'
export type FactoryResetResult<T> = { ok: true; data: T } | { ok: false; error: FactoryResetError }
export type FactoryResetGrant = RecoveryGrant
export interface FactoryResetCommit {
  token: string
  code: string
  confirmation: typeof FACTORY_RESET_PHRASE
}
export type FactoryResetQueued = { state: 'RESTART_REQUIRED' }
export const isFactoryResetBegin = isRecoveryPasswordRequest
export const isFactoryResetCancel = isRecoveryTokenRequest
export function isFactoryResetCommit(value: unknown): value is FactoryResetCommit {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const v = value as Record<string, unknown>
  const prototype = Object.getPrototypeOf(v)
  return (prototype === Object.prototype || prototype === null) &&
    Object.keys(v).length === 3 && ['token', 'code', 'confirmation'].every(k => Object.hasOwn(v, k)) &&
    isRecoveryTokenRequest({ token: v.token }) && isRecoveryCode(v.code) &&
    v.confirmation === FACTORY_RESET_PHRASE
}
