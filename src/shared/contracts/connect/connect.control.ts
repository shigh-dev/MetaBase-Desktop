// src/shared/contracts/connect/connect.control.ts
import { isConnectDeviceId,isConnectRequestId } from './connect.device-id'
import { connectRecord, exactKeys, isConnectPeerId } from './connect.protocol'
import { isConnectDataset,type ConnectDataset } from './connect.datasets'
import { CONNECT_CONSENT_POLICY } from './connect.consent'
import { isPageIndex } from './connect.read'
export const CONNECT_POLICY = 'connect.owner' as const
export const CONNECT_METHODS = Object.freeze({ STATUS:'connect.status', START:'connect.start', STOP:'connect.stop', INVITE:'connect.invite', PAIR:'connect.pair', APPROVE:'connect.approve', CONFIRM:'connect.confirm', CANCEL_PAIR:'connect.cancel-pair', REVOKE:'connect.revoke', PROBE:'connect.probe', SHARE:'connect.share', SHARES:'connect.shares', SYNC_BEGIN:'connect.sync-begin', SYNC_STEP:'connect.sync-step', SYNC_CANCEL:'connect.sync-cancel', OPEN_WORKSPACE:'connect.open-workspace', CACHE_INFO:'connect.cache-info', CACHE_PAGE:'connect.cache-page', EXPORT:'connect.export' } as const)
export function isConnectEmpty(v: unknown): v is Record<string,never> { return connectRecord(v) && exactKeys(v,[]) }
export interface ConnectPassword { password: string }
function password(v: unknown): v is string { return typeof v === 'string' && v.length > 0 && v.length <= 1024 }
export function isConnectPassword(v: unknown): v is ConnectPassword { return connectRecord(v) && exactKeys(v,['password']) && password(v.password) }
export interface ConnectStart extends ConnectPassword { listen: boolean }
export function isConnectStart(v: unknown): v is ConnectStart { return connectRecord(v) && exactKeys(v,['password','listen']) && password(v.password) && typeof v.listen === 'boolean' }
export interface ConnectPair { deviceId:string }
export function isConnectPair(v: unknown): v is ConnectPair { return connectRecord(v) && exactKeys(v,['deviceId']) && isConnectDeviceId(v.deviceId) }
export interface ConnectPeerRequest { peerId: string }
export function isConnectPeerRequest(v: unknown): v is ConnectPeerRequest { return connectRecord(v) && exactKeys(v,['peerId']) && isConnectPeerId(v.peerId) }
export interface ConnectPeerPassword extends ConnectPeerRequest, ConnectPassword { pairedAt:number; requestId:string|null }
export function isConnectPeerPassword(v: unknown): v is ConnectPeerPassword { return connectRecord(v) && exactKeys(v,['peerId','password','pairedAt','requestId']) && isConnectPeerId(v.peerId) && password(v.password) && typeof v.pairedAt==='number' && Number.isSafeInteger(v.pairedAt) && v.pairedAt>0 && (v.requestId===null||isConnectRequestId(v.requestId)) }

export interface ConnectDecision extends ConnectPeerRequest {requestId:string}
export interface ConnectApproval extends ConnectDecision,ConnectPassword {consentPolicy:typeof CONNECT_CONSENT_POLICY}
export function isConnectDecision(v:unknown):v is ConnectDecision{return connectRecord(v)&&exactKeys(v,['peerId','requestId'])&&isConnectPeerId(v.peerId)&&isConnectRequestId(v.requestId)}
export function isConnectApproval(v:unknown):v is ConnectApproval{return connectRecord(v)&&exactKeys(v,['peerId','requestId','password','consentPolicy'])&&isConnectPeerId(v.peerId)&&isConnectRequestId(v.requestId)&&password(v.password)&&v.consentPolicy===CONNECT_CONSENT_POLICY}

// Existing method name retained for a one-time upgrade of a legacy relationship.
export type ConnectShare=ConnectApproval
export const isConnectShare=isConnectApproval
export interface ConnectCacheQuery extends ConnectPeerRequest {dataset:ConnectDataset;index:number}
export function isConnectCacheQuery(v:unknown):v is ConnectCacheQuery{return connectRecord(v)&&exactKeys(v,['peerId','dataset','index'])&&isConnectPeerId(v.peerId)&&isConnectDataset(v.dataset)&&isPageIndex(v.index)}
