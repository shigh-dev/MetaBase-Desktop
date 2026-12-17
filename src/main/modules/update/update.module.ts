// src/main/modules/update/update.module.ts
import { defineBackendModule } from '../../platform/modules/registry'
import { defineRpcOperation } from '../../platform/ipc/rpc-router'
import { methods, policy, empty } from '../../../shared/contracts/update/update'
import { authorizeUpdate } from './update.access'
import { updateRuntime } from './update.runtime'
export default defineBackendModule({
  id: 'update',
  operations: Object.values(methods).map((method) =>
    defineRpcOperation({
      method,
      policy,
      access: 'session',
      validate: empty,
      async handle(ctx) {
        await authorizeUpdate(ctx)
        switch (method) {
          case methods.check:
            return updateRuntime.check()
          case methods.download:
            return updateRuntime.download()
          case methods.cancel:
            return updateRuntime.cancel()
          case methods.install:
            return updateRuntime.install(ctx)
          default:
            return updateRuntime.status()
        }
      },
    }),
  ),
})
