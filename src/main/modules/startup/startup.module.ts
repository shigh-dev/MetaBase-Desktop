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

import { STARTUP_METHODS } from '../../../shared/contracts/startup/startup'
import type { StartupResult, StartupState, StartupReason } from '../../../shared/contracts/startup/startup'
import { connectDatabase, DatabaseStartupError } from '../../database/client'
import { DatabasePathError } from '../../database/paths'
import { InstallationStateError } from '../../database/installation-state'
import { RegistrationFailure } from '../registration/registration.security'

function startupFailure(error: unknown): StartupReason {
  if (error instanceof InstallationStateError) return error.code
  if (error instanceof RegistrationFailure) return 'INSTALLATION_IDENTITY_MISMATCH'
  if (error instanceof DatabasePathError) {
    return error.code === 'DATABASE_NOT_FOUND' ? 'DATABASE_UNAVAILABLE' : 'DATABASE_INTEGRITY_FAILED'
  }
  if (error instanceof DatabaseStartupError) {
    return error.code === 'DATABASE_MIGRATION_REQUIRED' ? error.code : 'DATABASE_INTEGRITY_FAILED'
  }
  if (error instanceof Error && error.message.startsWith('DATABASE_MIGRATION_')) return 'DATABASE_MIGRATION_REQUIRED'
  if (error instanceof Error && error.message === 'DATABASE_INTEGRITY_FAILED') return 'DATABASE_INTEGRITY_FAILED'
  if (error instanceof Error && error.message === 'DATABASE_FOREIGN_KEYS_DISABLED') return 'DATABASE_INTEGRITY_FAILED'
  if (typeof error === 'object' && error !== null && 'code' in error &&
      (error.code === 'P2021' || error.code === 'P2022')) return 'DATABASE_MIGRATION_REQUIRED'
  return 'DATABASE_UNAVAILABLE'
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

  // Database initialization and security reconciliation must complete before
  // any registration seal or license is interpreted.
  try {
    await connectDatabase()
  } catch (error: unknown) {
    const reason = startupFailure(error)
    console.error('[MetaBase] Database initialization failed:', { reason, name: error instanceof Error ? error.name : 'Unknown' })
    return decision('BLOCKED', reason)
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