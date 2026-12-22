// src/main/modules/password-recovery/password-recovery.module.ts

import {
  RECOVERY_METHODS as M, RECOVERY_SETTINGS_POLICY as POLICY,
  isEmptyRecoveryRequest, isRecoveryDisableRequest, isRecoveryCodeRequest, isRecoveryConfirmRequest,
  isRecoveryPasswordRequest, isRecoveryResetRequest, isRecoveryTokenRequest
} from '../../../shared/contracts/password-recovery'
import type { RecoveryError, RecoveryResult } from '../../../shared/contracts/password-recovery'
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'
import { AuthFault } from '../auth/auth.security'
import { LicenseFault } from '../license/license.service'
import { RecoveryFault, passwordRecoveryService as service } from './password-recovery.service'

async function execute<T>(operation: () => Promise<T>): Promise<RecoveryResult<T>> {
  try {
    return { ok: true, data: await operation() }
  } catch (error) {
    if (error instanceof RecoveryFault) return { ok: false, error: error.code }
    if (error instanceof AuthFault) {
      const code: RecoveryError = error.code === 'RATE_LIMITED' || error.code === 'ACCOUNT_LOCKED'
        ? 'RATE_LIMITED' : error.code === 'INVALID_CREDENTIALS' ? 'INVALID_PASSWORD'
          : error.code === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'ACCESS_DENIED'
      return { ok: false, error: code }
    }
    if (error instanceof LicenseFault) return { ok: false, error: 'ACCESS_DENIED' }
    // Never log credentials, TOTP values, QR material, storage paths or grants.
    console.error('[MetaBase] Password recovery unavailable', {
      name: error instanceof Error ? error.name : 'Unknown'
    })
    return { ok: false, error: 'UNAVAILABLE' }
  }
}

export default defineBackendModule({
  id: 'password-recovery',
  operations: [
    defineRpcOperation({ method: M.STATUS, access: 'public', validate: isEmptyRecoveryRequest,
      handle: context => execute(() => service.status(context.senderId, false)) }),
    defineRpcOperation({ method: M.VERIFY, access: 'public', validate: isRecoveryCodeRequest,
      handle: (context, input) => execute(() => service.verify(context.senderId, input.code)) }),
    defineRpcOperation({ method: M.RESET, access: 'public', validate: isRecoveryResetRequest,
      handle: (context, input) => execute(() => service.reset(context.senderId, input)) }),
    defineRpcOperation({ method: M.CANCEL, access: 'public', validate: isRecoveryTokenRequest,
      handle: (context, input) => execute(() => service.cancel(context.senderId, input.token)) }),
    defineRpcOperation({ method: M.SETTINGS_STATUS, access: 'session', policy: POLICY, validate: isEmptyRecoveryRequest,
      handle: context => execute(() => service.status(context.senderId, true)) }),
    defineRpcOperation({ method: M.ENROLL_BEGIN, access: 'session', policy: POLICY, validate: isRecoveryPasswordRequest,
      handle: (context, input) => execute(() => service.beginEnrollment(context.senderId, input.password)) }),
    defineRpcOperation({ method: M.ENROLL_CONFIRM, access: 'session', policy: POLICY, validate: isRecoveryConfirmRequest,
      handle: (context, input) => execute(() => service.confirmEnrollment(context.senderId, input)) }),
    defineRpcOperation({ method: M.ENROLL_CANCEL, access: 'session', policy: POLICY, validate: isRecoveryTokenRequest,
      handle: (context, input) => execute(() => service.cancelEnrollment(context.senderId, input.token)) }),
    defineRpcOperation({ method: M.DISABLE, access: 'session', policy: POLICY, validate: isRecoveryDisableRequest,
      handle: (context, input) => execute(() => service.disable(context.senderId, input.password, input.code)) })
  ]
})
