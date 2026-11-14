// src/main/modules/startup/startup.module.ts

import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'
import { RegistrationService } from '../registration/registration.service'
import { licenseService } from '../license/license.service'

export const STARTUP_METHODS = {
  STATUS: 'startup.status'
} as const

export type StartupState =
  | 'REGISTRATION_REQUIRED'
  | 'LICENSE_REQUIRED'
  | 'LOGIN_REQUIRED'
  | 'BLOCKED'

export interface StartupResult {
  state: StartupState
  checkedAt: string
  reason: string | null
}

const registrationService = new RegistrationService()

function emptyPayload(value: unknown): value is null {
  return value === null
}

function result(
  state: StartupState,
  reason: string | null = null
): StartupResult {
  return {
    state,
    checkedAt: new Date().toISOString(),
    reason
  }
}

async function inspectStartup(): Promise<StartupResult> {
  const registration = await registrationService.getStatus()

  if (registration.state === 'BLOCKED') {
    return result('BLOCKED', 'REGISTRATION_STATE_INVALID')
  }

  if (registration.state === 'OPEN') {
    return result('REGISTRATION_REQUIRED')
  }

  const license = await licenseService.getStatus()

  switch (license.state) {
    case 'ACTIVE':
      return result('LOGIN_REQUIRED')

    case 'REQUIRED':
    case 'EXPIRED':
    case 'INVALID':
    case 'REVOKED':
      return result('LICENSE_REQUIRED', license.state)

    case 'DEVICE_MISMATCH':
    case 'TENANT_MISMATCH':
    case 'CLOCK_UNTRUSTED':
    case 'BLOCKED':
      return result('BLOCKED', license.state)
  }
}

export default defineBackendModule({
  id: 'startup',

  operations: [
    defineRpcOperation({
      method: STARTUP_METHODS.STATUS,
      access: 'public',
      validate: emptyPayload,
      handle: inspectStartup
    })
  ]
})