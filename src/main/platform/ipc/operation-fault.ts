// src/main/platform/ipc/operation-fault.ts
import { RpcFault } from './rpc-router'

export class OperationFault extends RpcFault {
  constructor(code: RpcFault['code'], public readonly reason: string) {
    super(code)
  }
}
