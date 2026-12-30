// src/shared/contracts/connect/connect.cloud.ts
import { connectRecord, exactKeys, isConnectPeerId } from './connect.protocol'
import { isConnectDeviceId, isConnectRequestId } from './connect.device-id'
export const CLOUD_ERRORS = [
  'CONNECT_CLOUD_CONFIG','CONNECT_CLOUD_AUTH','CONNECT_CLOUD_AUTH_DISABLED','CONNECT_CLOUD_CREDENTIAL',
  'CONNECT_CLOUD_RULES','CONNECT_CLOUD_QUOTA','CONNECT_CLOUD_DNS','CONNECT_CLOUD_TLS',
  'CONNECT_CLOUD_OFFLINE','CONNECT_CLOUD_PEER_OFFLINE','CONNECT_CLOUD_BUSY','CONNECT_CLOUD_TIMEOUT',
  'CONNECT_CLOUD_IDENTITY','CONNECT_CLOUD_PROTOCOL','CONNECT_CLOUD_CRYPTO','CONNECT_CLOUD_PAYLOAD',
  'CONNECT_CLOUD_REMOTE','CONNECT_CLOUD_SESSION'
] as const
export type CloudError = typeof CLOUD_ERRORS[number]
export const isCloudError=(v:unknown):v is CloudError=>typeof v==='string'&&(CLOUD_ERRORS as readonly string[]).includes(v)
// Authenticated application-level failures, distinct from Firebase transport errors.
export const CONNECT_OPERATION_ERRORS = [
 'CONNECT_SESSION_INVALID','CONNECT_OWNER_REQUIRED','CONNECT_REMOTE_SESSION_INVALID','CONNECT_REMOTE_OWNER_REQUIRED','CONNECT_CONSENT_REQUIRED',
 'CONNECT_POLICY_MISMATCH','CONNECT_RELATIONSHIP_INVALID','CONNECT_PEER_NOT_FOUND',
 'CONNECT_PAIR_REJECTED','CONNECT_OPERATION_FAILED','CONNECT_DATASET_DENIED','CONNECT_REAUTH_REQUIRED','CONNECT_WORKSPACE_DENIED','CONNECT_DATA_SCHEMA_MISMATCH','CONNECT_REMOTE_WORKSPACE_DENIED'
] as const
export type ConnectOperationError = typeof CONNECT_OPERATION_ERRORS[number]
export const isConnectOperationError=(v:unknown):v is ConnectOperationError=>typeof v==='string'&&(CONNECT_OPERATION_ERRORS as readonly string[]).includes(v)
export const isConnectDataDenial=(v:unknown):boolean=>v==='CONNECT_ACCESS_DENIED'||v==='CONNECT_CONSENT_REQUIRED'||v==='CONNECT_POLICY_MISMATCH'||v==='CONNECT_RELATIONSHIP_INVALID'||v==='CONNECT_DATASET_DENIED'||v==='CONNECT_SESSION_INVALID'||v==='CONNECT_OWNER_REQUIRED'||v==='CONNECT_REMOTE_SESSION_INVALID'||v==='CONNECT_REMOTE_OWNER_REQUIRED'
export const CLOUD_VERSION=1
export const CLOUD_LEASE_MS=120_000
export const CLOUD_HEARTBEAT_MS=30_000
export const CLOUD_SLOT_MS=90_000
export const CLOUD_CALL_MS=25_000
export const CLOUD_SYNC_CALL_MS=70_000
// Request slots retain their original admission cap; only authorized batch replies grow.
export const CLOUD_MAX_REQUEST=145_000
export const CLOUD_MAX_CLEAR=1280*1024
export const CLOUD_MAX_PACKET=1_800_000
export const isCloudUid=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)
const base64url=(v:unknown,len:number):v is string=>typeof v==='string'&&v.length===len&&/^[A-Za-z0-9_-]+$/.test(v)
export interface CloudDirectoryRecord {
  v:1; uid:string; code:string; peerId:string; epoch:string; key:string; signature:string; seen:number
}
export function isCloudDirectoryRecord(v:unknown):v is CloudDirectoryRecord {
  return connectRecord(v)&&exactKeys(v,['v','uid','code','peerId','epoch','key','signature','seen'])&&v.v===1&&isCloudUid(v.uid)&&isConnectDeviceId(v.code)&&isConnectPeerId(v.peerId)&&isConnectRequestId(v.epoch)&&base64url(v.key,43)&&base64url(v.signature,86)&&typeof v.seen==='number'&&Number.isSafeInteger(v.seen)&&v.seen>=0
}
export type CloudSlotReply=string|{id:string;from:string;created:number;request:string;packet:string}
export interface CloudSlot {from:string;code:string;id:string;created:number;request:string;reply?:CloudSlotReply}
export function cloudReplyPacket(reply:CloudSlotReply):string{return typeof reply==='string'?reply:reply.packet}
export const isCloudPacket=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=CLOUD_MAX_PACKET
export function isCloudSlot(v:unknown):v is CloudSlot {
  return connectRecord(v)&&(exactKeys(v,['from','code','id','created','request'])||exactKeys(v,['from','code','id','created','request','reply']))&&isCloudUid(v.from)&&isConnectDeviceId(v.code)&&isConnectRequestId(v.id)&&typeof v.created==='number'&&Number.isSafeInteger(v.created)&&v.created>0&&isCloudPacket(v.request)&&v.request.length<=CLOUD_MAX_REQUEST&&(v.reply===undefined||isCloudPacket(v.reply)||(connectRecord(v.reply)&&exactKeys(v.reply,['id','from','created','request','packet'])&&v.reply.id===v.id&&v.reply.from===v.from&&v.reply.created===v.created&&v.reply.request===v.request&&isCloudPacket(v.reply.packet)))
}
