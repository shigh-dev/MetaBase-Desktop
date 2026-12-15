// src/shared/contracts/connect/connect.pairing.ts
import { connectRecord, exactKeys, isConnectPeerId, isConnectLabel, CONNECT_VERSION } from './connect.protocol'
import { isConnectReadRequest,isConnectReadReply,type ConnectReadRequest,type ConnectReadReply } from './connect.read'
import { isConnectDeviceId,isConnectRequestId } from './connect.device-id'
import { isConnectLifecycleRequest,isConnectLifecycleReply,type ConnectLifecycleRequest,type ConnectLifecycleReply } from './connect.lifecycle'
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
export const PAIR_DENIALS=['challenge','revoked','relationship','busy','endpoint','rate','expired'] as const
export type PairDenial=typeof PAIR_DENIALS[number]
export function isPairDenial(v:unknown):v is PairDenial{return typeof v==='string'&&(PAIR_DENIALS as readonly string[]).includes(v)}
export function isPairChallenge(v:unknown):v is string{return typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)}
export type ConnectRequest =
  | {version:1;kind:'pair-challenge';requestId:string;targetId:string}
  | {version:1;kind:'pair';requestId:string;challenge:string;targetId:string;label:string;endpoint:ConnectEndpoint}
  | {version:1;kind:'pair-status'|'pair-cancel';requestId:string}
  | {version:1;kind:'probe';requestId:string}
  | ConnectReadRequest
  | ConnectLifecycleRequest
export type ConnectReply = {version:1;state:'pending'|'trusted';label?:string} | {version:1;state:'denied';label?:string;reason?:PairDenial} | {version:1;state:'challenge';requestId:string;challenge:string} | ConnectReadReply | ConnectLifecycleReply
export function isConnectRequest(v:unknown):v is ConnectRequest {
  if(!connectRecord(v)||v.version!==1)return false
  if(isConnectReadRequest(v)||isConnectLifecycleRequest(v))return true
  if(v.kind==='probe')return exactKeys(v,['version','kind','requestId'])&&isConnectRequestId(v.requestId)
  if(v.kind==='pair-status'||v.kind==='pair-cancel')return exactKeys(v,['version','kind','requestId'])&&isConnectRequestId(v.requestId)
  if(v.kind==='pair-challenge')return exactKeys(v,['version','kind','requestId','targetId'])&&isConnectRequestId(v.requestId)&&isConnectDeviceId(v.targetId)
  return v.kind==='pair'&&exactKeys(v,['version','kind','requestId','challenge','targetId','label','endpoint'])&&isConnectRequestId(v.requestId)&&isPairChallenge(v.challenge)&&isConnectDeviceId(v.targetId)&&isConnectLabel(v.label)&&isConnectEndpoint(v.endpoint)&&connectRecord(v.endpoint)&&exactKeys(v.endpoint,['peerId','addresses'])
}
export function isConnectReply(v:unknown):v is ConnectReply {
  if(isConnectReadReply(v)||isConnectLifecycleReply(v))return true
  if(!connectRecord(v)||v.version!==1)return false
  if(v.state==='challenge')return exactKeys(v,['version','state','requestId','challenge'])&&isConnectRequestId(v.requestId)&&isPairChallenge(v.challenge)
  if(v.state!=='pending'&&v.state!=='trusted'&&v.state!=='denied')return false
  return Object.keys(v).every(k=>k==='version'||k==='state'||k==='label'||k==='reason'&&v.state==='denied')&&(v.label===undefined||isConnectLabel(v.label))&&(v.reason===undefined||v.state==='denied'&&isPairDenial(v.reason))
}
