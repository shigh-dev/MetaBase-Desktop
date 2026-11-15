// src/main/modules/startup/startup.module.ts

import {
  defineRpcOperation
} from '../../platform/ipc/rpc-router'
import {
  defineBackendModule
} from '../../platform/modules/registry'

import {
  RegistrationService
} from '../registration/registration.service'
import {
  licenseService
} from '../license/license.service'
import {
  authSessionService
} from '../auth/auth.session'

export const STARTUP_METHODS = {
  STATUS: 'startup.status'
} as const

export type StartupState =
  | 'REGISTRATION_REQUIRED'
  | 'LICENSE_REQUIRED'
  | 'LOGIN_REQUIRED'
  | 'LOCK_REQUIRED'
  | 'APP_READY'
  | 'BLOCKED'

export type StartupReason =
  | 'REGISTRATION_STATE_INVALID'
  | 'LICENSE_REQUIRED'
  | 'LICENSE_EXPIRED'
  | 'LICENSE_INVALID'
  | 'LICENSE_REVOKED'
  | 'LICENSE_DEVICE_MISMATCH'
  | 'LICENSE_TENANT_MISMATCH'
  | 'LICENSE_CLOCK_UNTRUSTED'
  | 'LICENSE_BLOCKED'
  | 'PASSWORD_CHANGE_REQUIRED'
  | 'SESSION_UNAVAILABLE'
  | 'STARTUP_UNAVAILABLE'

export interface StartupResult {
  state: StartupState
  checkedAt: string
  reason: StartupReason | null
}

const registrationService = new RegistrationService()

function isEmptyPayload(value: unknown): value is null {
  return value === null
}

function decision(
  state: StartupState,
  reason: StartupReason | null = null
): StartupResult {
  return {
    state,
    checkedAt: new Date().toISOString(),
    reason
  }
}

async function inspectStartup(
  senderId: number
): Promise<StartupResult> {
  if (
    !Number.isSafeInteger(senderId) ||
    senderId <= 0
  ) {
    return decision('BLOCKED', 'STARTUP_UNAVAILABLE')
  }

  try {
    const registration =
      await registrationService.getStatus()

    switch (registration.state) {
      case 'OPEN':
        return decision('REGISTRATION_REQUIRED')

      case 'BLOCKED':
        return decision(
          'BLOCKED',
          'REGISTRATION_STATE_INVALID'
        )

      case 'CLOSED':
        break

      default:
        return decision('BLOCKED', 'STARTUP_UNAVAILABLE')
    }

    const license = await licenseService.getStatus()

    switch (license.state) {
      case 'REQUIRED':
        return decision(
          'LICENSE_REQUIRED',
          'LICENSE_REQUIRED'
        )

      case 'EXPIRED':
        return decision(
          'LICENSE_REQUIRED',
          'LICENSE_EXPIRED'
        )

      case 'INVALID':
        return decision(
          'LICENSE_REQUIRED',
          'LICENSE_INVALID'
        )

      case 'REVOKED':
        return decision(
          'LICENSE_REQUIRED',
          'LICENSE_REVOKED'
        )

      case 'DEVICE_MISMATCH':
        return decision(
          'BLOCKED',
          'LICENSE_DEVICE_MISMATCH'
        )

      case 'TENANT_MISMATCH':
        return decision(
          'BLOCKED',
          'LICENSE_TENANT_MISMATCH'
        )

      case 'CLOCK_UNTRUSTED':
        return decision(
          'BLOCKED',
          'LICENSE_CLOCK_UNTRUSTED'
        )

      case 'BLOCKED':
        return decision('BLOCKED', 'LICENSE_BLOCKED')

      case 'ACTIVE':
        break

      default:
        return decision('BLOCKED', 'LICENSE_BLOCKED')
    }

    try {
      const auth =
        await authSessionService.inspect(senderId)

      switch (auth.state) {
        case 'ANONYMOUS':
          return decision('LOGIN_REQUIRED')

        case 'LOCKED':
          return decision('LOCK_REQUIRED')

        case 'AUTHENTICATED':
          if (auth.identity.mustChangePassword) {
            return decision(
              'LOGIN_REQUIRED',
              'PASSWORD_CHANGE_REQUIRED'
            )
          }

          return decision('APP_READY')

        default:
          return decision(
            'BLOCKED',
            'SESSION_UNAVAILABLE'
          )
      }
    } catch {
      return decision(
        'BLOCKED',
        'SESSION_UNAVAILABLE'
      )
    }
  } catch (error: unknown) {
    console.error('[MetaBase] Startup verification failed:', {
      name: error instanceof Error
        ? error.name
        : 'Unknown'
    })

    return decision('BLOCKED', 'STARTUP_UNAVAILABLE')
  }
}

export default defineBackendModule({
  id: 'startup',

  operations: [
    defineRpcOperation({
      method: STARTUP_METHODS.STATUS,
      access: 'public',
      validate: isEmptyPayload,
      handle: (context) =>
        inspectStartup(context.senderId)
    })
  ]
})