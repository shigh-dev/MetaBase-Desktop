// src/main/modules/license/license.module.ts

import {
  LICENSE_METHODS,
  isLicenseActivationRequest
} from '../../../shared/contracts/license'
import { defineRpcOperation, RpcFault } from '../../platform/ipc/rpc-router'
import { defineBackendModule } from '../../platform/modules/registry'
import {
  licenseService,
  LicenseFault
} from './license.service'

function isEmptyPayload(value: unknown): value is null {
  return value === null
}

function mapLicenseError(error: unknown): never {
  if (error instanceof LicenseFault) {
    switch (error.state) {
      case 'REQUIRED':
      case 'EXPIRED':
      case 'INVALID':
        throw new RpcFault('INVALID_PAYLOAD')

      case 'DEVICE_MISMATCH':
      case 'TENANT_MISMATCH':
      case 'CLOCK_UNTRUSTED':
      case 'REVOKED':
      case 'BLOCKED':
        throw new RpcFault('ACCESS_DENIED')

      default:
        throw new RpcFault('UNAVAILABLE')
    }
  }

  console.error('[MetaBase] License operation failed:', {
    name: error instanceof Error ? error.name : 'Unknown'
  })

  throw new RpcFault('UNAVAILABLE')
}

export default defineBackendModule({
  id: 'license',

  operations: [
    defineRpcOperation({
      method: LICENSE_METHODS.STATUS,
      access: 'public',
      validate: isEmptyPayload,
      handle: async () => licenseService.getStatus()
    }),

    defineRpcOperation({
      method: LICENSE_METHODS.ACTIVATE,
      access: 'public',
      validate: isLicenseActivationRequest,
      handle: async (_context, payload) => {
        try {
          return await licenseService.activate(payload)
        } catch (error: unknown) {
          return mapLicenseError(error)
        }
      }
    })
  ]
})