// src/main/modules/auth/auth.module.ts

import {
  AUTH_METHODS,
  isAuthChangePasswordRequest,
  isAuthEmptyPayload,
  isAuthLoginRequest,
  isAuthUnlockRequest
} from '../../../shared/contracts/auth'

import {
  defineRpcOperation,
  RpcFault
} from '../../platform/ipc/rpc-router'

import {
  defineBackendModule
} from '../../platform/modules/registry'

import { LicenseFault } from '../license/license.service'
import { AuthFault } from './auth.security'
import { authService } from './auth.service'

function mapAuthError(error: unknown): never {
  if (error instanceof AuthFault) {
    switch (error.code) {
      case 'INVALID_CREDENTIALS':
      case 'AUTH_REQUIRED':
        throw new RpcFault('AUTH_REQUIRED')

      case 'ACCOUNT_LOCKED':
      case 'RATE_LIMITED':
        throw new RpcFault('RATE_LIMITED')

      case 'SESSION_LOCKED':
      case 'PASSWORD_CHANGE_REQUIRED':
      case 'ACCESS_DENIED':
        throw new RpcFault('ACCESS_DENIED')

      case 'UNAVAILABLE':
        throw new RpcFault('UNAVAILABLE')
    }
  }

  if (error instanceof LicenseFault) {
    throw new RpcFault('ACCESS_DENIED')
  }

  console.error('[MetaBase] Authentication failed:', {
    errorName:
      error instanceof Error ? error.name : 'Unknown'
  })

  throw new RpcFault('UNAVAILABLE')
}

async function execute<T>(
  action: () => Promise<T>
): Promise<T> {
  try {
    return await action()
  } catch (error: unknown) {
    return mapAuthError(error)
  }
}

export default defineBackendModule({
  id: 'auth',

  operations: [
    defineRpcOperation({
      method: AUTH_METHODS.LOGIN,
      access: 'public',
      validate: isAuthLoginRequest,
      handle: (context, payload) =>
        execute(() =>
          authService.login(context.senderId, payload)
        )
    }),

    defineRpcOperation({
      method: AUTH_METHODS.STATUS,
      access: 'public',
      validate: isAuthEmptyPayload,
      handle: (context) =>
        execute(() =>
          authService.status(context.senderId)
        )
    }),

    defineRpcOperation({
      method: AUTH_METHODS.LOGOUT,
      access: 'public',
      validate: isAuthEmptyPayload,
      handle: (context) =>
        execute(() =>
          authService.logout(context.senderId)
        )
    }),

    defineRpcOperation({
      method: AUTH_METHODS.LOCK,
      access: 'public',
      validate: isAuthEmptyPayload,
      handle: (context) =>
        execute(() =>
          authService.lock(context.senderId)
        )
    }),

    defineRpcOperation({
      method: AUTH_METHODS.UNLOCK,
      access: 'public',
      validate: isAuthUnlockRequest,
      handle: (context, payload) =>
        execute(() =>
          authService.unlock(context.senderId, payload)
        )
    }),

    defineRpcOperation({
      method: AUTH_METHODS.CHANGE_PASSWORD,
      access: 'public',
      validate: isAuthChangePasswordRequest,
      handle: (context, payload) =>
        execute(() =>
          authService.changePassword(
            context.senderId,
            payload
          )
        )
    })
  ]
})