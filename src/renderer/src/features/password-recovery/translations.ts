// src/renderer/src/features/password-recovery/translations.ts

import { registerFeatureTranslations } from '../../i18n'
import fa from '../../i18n/password-recovery/fa'
import ps from '../../i18n/password-recovery/ps'
import en from '../../i18n/password-recovery/en'
import type { RecoveryError, RecoveryResult } from '../../../../shared/contracts/password-recovery'

export const RECOVERY_NS = 'password-recovery'
let registered = false

/** Called after application i18n initialization, before any recovery screen renders. */
export function ensureRecoveryTranslations(): void {
  if (registered) return
  registerFeatureTranslations(RECOVERY_NS, { fa, ps, en })
  registered = true
}

export async function invokeRecovery<T>(method: string, payload: unknown): Promise<RecoveryResult<T>> {
  try {
    const result = await window.api.rpc.invoke<RecoveryResult<T>>(method, payload)
    if (result && typeof result === 'object' && (result.ok === true || result.ok === false)) return result
    return { ok: false, error: 'UNAVAILABLE' }
  } catch (reason) {
    const code = reason instanceof Error ? reason.message : ''
    const error: RecoveryError = code === 'RATE_LIMITED' ? 'RATE_LIMITED'
      : code === 'BUSY' ? 'BUSY'
        : code === 'ACCESS_DENIED' || code === 'AUTH_REQUIRED' ? 'ACCESS_DENIED'
          : code === 'INVALID_PAYLOAD' ? 'PASSWORD_POLICY' : 'UNAVAILABLE'
    return { ok: false, error }
  }
}
