// src/shared/contracts/connect/connect.pairing.ts
import { connectRecord, exactKeys, isConnectPeerId, isConnectLabel, CONNECT_VERSION } from './connect.protocol'
import { isConnectReadRequest,isConnectReadReply,type ConnectReadRequest,type ConnectReadReply } from './connect.read'
import { isConnectDeviceId,isConnectRequestId } from './connect.device-id'
import type { ConnectEndpoint } from './connect.transport'
export interface ConnectInvitation extends ConnectEndpoint {
  readonly version: typeof CONNECT_VERSION
  readonly label?: string
  readonly secret: string
  readonly expiresAt: number
}
export function isInviteSecret(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9_-]{43}$/.test(v)
}
export function isConnectEndpoint(v: unknown): v is ConnectEndpoint {
  return connectRecord(v) && isConnectPeerId(v.peerId) && Array.isArray(v.addresses) && v.addresses.length <= 16 && v.addresses.every(a => typeof a === 'string' && a.length <= 256)
}
export function isConnectInvitation(v: unknown): v is ConnectInvitation {
  return connectRecord(v) && (exactKeys(v, ['version','peerId','addresses','secret','expiresAt']) || (exactKeys(v, ['version','peerId','addresses','secret','expiresAt','label']) && isConnectLabel(v.label))) && v.version === CONNECT_VERSION && isConnectEndpoint(v) && v.addresses.length > 0 && isInviteSecret(v.secret) && Number.isSafeInteger(v.expiresAt)
}
export type ConnectRequest =
  | {version:1;kind:'pair';requestId:string;targetId:string;label:string;endpoint:ConnectEndpoint}
  | {version:1;kind:'pair-status'|'pair-cancel';requestId:string}
  | {version:1;kind:'probe'}
  | ConnectReadRequest
export type ConnectReply = {version:1;state:'pending'|'trusted'|'denied';label?:string} | ConnectReadReply
export function isConnectRequest(v:unknown):v is ConnectRequest {
  if(!connectRecord(v)||v.version!==1)return false
  if(isConnectReadRequest(v))return true
  if(v.kind==='probe')return exactKeys(v,['version','kind'])
  if(v.kind==='pair-status'||v.kind==='pair-cancel')return exactKeys(v,['version','kind','requestId'])&&isConnectRequestId(v.requestId)
  return v.kind==='pair'&&exactKeys(v,['version','kind','requestId','targetId','label','endpoint'])&&isConnectRequestId(v.requestId)&&isConnectDeviceId(v.targetId)&&isConnectLabel(v.label)&&isConnectEndpoint(v.endpoint)&&connectRecord(v.endpoint)&&exactKeys(v.endpoint,['peerId','addresses'])
}
export function isConnectReply(v:unknown):v is ConnectReply {
  return isConnectReadReply(v)||(connectRecord(v)&&v.version===1&&(v.state==='pending'||v.state==='trusted'||v.state==='denied')&&(exactKeys(v,['version','state'])||(exactKeys(v,['version','state','label'])&&isConnectLabel(v.label))))
}
