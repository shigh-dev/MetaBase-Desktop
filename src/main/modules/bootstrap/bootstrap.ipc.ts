// src/main/modules/bootstrap/bootstrap.ipc.ts
import {enterWork,leaveWork} from '../../platform/lifecycle/maintenance.gate'

import { BOOTSTRAP_IPC_CHANNELS } from '../../../shared/contracts/bootstrap'
import { registerProtectedIpcHandler } from '../../security/ipc-guard'
import { BootstrapService } from './bootstrap.service'

export function registerBootstrapIpcHandlers(
  service: BootstrapService = new BootstrapService()
): void {
  registerProtectedIpcHandler(
    BOOTSTRAP_IPC_CHANNELS.GET_STATUS,
    async (_event, ...args: unknown[]) => {
      if (args.length !== 0) {
        throw new Error('INVALID_BOOTSTRAP_REQUEST')
      }

      if(!enterWork())throw Error('BUSY')
      try{return await service.getStatus()}finally{leaveWork()}
    }
  )
}
