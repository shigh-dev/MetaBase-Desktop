// src/main/modules/registration/registration.module.ts

import {
  REGISTRATION_METHODS,
  isRegistrationRequest
} from '../../../shared/contracts/registration'
import { defineRpcOperation, RpcFault } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'
import { RegistrationService } from './registration.service'
import { RegistrationFailure } from './registration.security'

const service = new RegistrationService()

function isEmptyPayload(value: unknown): value is null {
  return value === null
}

function handleRegistrationError(error: unknown): never {
  if (error instanceof RegistrationFailure) {
    switch (error.code) {
      case 'CLOSED':
        throw new RpcFault('CONFLICT')

      case 'BUSY':
        throw new RpcFault('RATE_LIMITED')

      case 'INVALID_PASSWORD':
        throw new RpcFault('INVALID_PAYLOAD')

      case 'BLOCKED':
        throw new RpcFault('ACCESS_DENIED')

      case 'UNAVAILABLE':
        throw new RpcFault('UNAVAILABLE')
    }
  }

  console.error('[MetaBase] Registration operation failed:', {
    errorName: error instanceof Error ? error.name : 'Unknown'
  })

  throw new RpcFault('INTERNAL_ERROR')
}

export default defineBackendModule({
  id: 'registration',

  operations: [
    defineRpcOperation({
      method: REGISTRATION_METHODS.STATUS,
      access: 'public',
      validate: isEmptyPayload,
      handle: async () => {
        return service.getStatus()
      }
    }),

    defineRpcOperation({
      method: REGISTRATION_METHODS.CREATE,
      access: 'public',
      validate: isRegistrationRequest,
      handle: async (_context, payload) => {
        try {
          return await service.register(payload)
        } catch (error: unknown) {
          return handleRegistrationError(error)
        }
      }
    })
  ]
})