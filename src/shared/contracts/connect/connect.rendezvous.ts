// src/shared/contracts/connect/connect.rendezvous.ts
import { connectRecord,exactKeys,isConnectPeerId } from './connect.protocol'
import { isConnectDeviceId } from './connect.device-id'
export const HUB_PROTOCOL='/metabase/connect/hub/1.0.0'
export const HUB_LEASE_MS=90_000
export const HUB_HEARTBEAT_MS=20_000
export const HUB_REQUEST_TIMEOUT_MS=4_500
export type HubRequest={version:1;kind:'register';ready:boolean}|{version:1;kind:'find';deviceId:string}
export type HubReply={version:1;state:'registered'|'missing'|'denied'|'collision'}|{version:1;state:'found';peerId:string}
export function isHubRequest(v:unknown):v is HubRequest {
  return connectRecord(v)&&v.version===1&&((v.kind==='register'&&exactKeys(v,['version','kind','ready'])&&typeof v.ready==='boolean')||(v.kind==='find'&&exactKeys(v,['version','kind','deviceId'])&&isConnectDeviceId(v.deviceId)))
}
export function isHubReply(v:unknown):v is HubReply {
  return connectRecord(v)&&v.version===1&&(v.state==='found'?exactKeys(v,['version','state','peerId'])&&isConnectPeerId(v.peerId):exactKeys(v,['version','state'])&&typeof v.state==='string'&&['registered','missing','denied','collision'].includes(v.state))
}
