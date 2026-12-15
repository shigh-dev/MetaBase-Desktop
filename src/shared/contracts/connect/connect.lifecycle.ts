// src/shared/contracts/connect/connect.lifecycle.ts
import { isConnectRequestId } from './connect.device-id'
import { connectRecord, exactKeys } from './connect.protocol'

export type ConnectLifecycleRequest =
  | { version: 1; kind: 'relationship-status' }
  | { version: 1; kind: 'relationship-revoke'; requestId: string }
export type ConnectLifecycleReply =
  | { version: 1; state: 'relationship'; requestId: string | null }
  | { version: 1; state: 'revoked'; requestId: string }
export function isConnectLifecycleRequest(v: unknown): v is ConnectLifecycleRequest {
  return connectRecord(v) && v.version === 1 && (
    (v.kind === 'relationship-status' && exactKeys(v, ['version','kind'])) ||
    (v.kind === 'relationship-revoke' && exactKeys(v, ['version','kind','requestId']) && isConnectRequestId(v.requestId))
  )
}
export function isConnectLifecycleReply(v: unknown): v is ConnectLifecycleReply {
  return connectRecord(v) && v.version === 1 && exactKeys(v, ['version','state','requestId']) && (
    (v.state === 'relationship' && (v.requestId === null || isConnectRequestId(v.requestId))) ||
    (v.state === 'revoked' && isConnectRequestId(v.requestId))
  )
}
