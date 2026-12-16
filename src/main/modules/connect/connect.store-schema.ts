// src/main/modules/connect/connect.store-schema.ts
import { connectRecord, exactKeys, isConnectPeerId } from '../../../shared/contracts/connect/connect.protocol'
import { isConnectRequestId } from '../../../shared/contracts/connect/connect.device-id'
import { isConnectEndpoint } from '../../../shared/contracts/connect/connect.pairing'
import type { ConnectEndpoint } from '../../../shared/contracts/connect/connect.transport'
import { normalizeEndpoint } from './connect.discovery'

export interface RevokedRelationship { peerId: string; requestId: string; cacheAt?: number }
export interface PendingRevocation extends RevokedRelationship { endpoint: ConnectEndpoint }
export const MAX_REVOKED_RELATIONSHIPS = 2048
export const MAX_PENDING_REVOCATIONS = MAX_REVOKED_RELATIONSHIPS
export const relationshipKey = (peerId: string, requestId: string): string => `${peerId}:${requestId}`
export function parseRevocations(raw: unknown, pending: unknown, self: string) {
  if (!Array.isArray(raw) || !Array.isArray(pending) || raw.length > MAX_REVOKED_RELATIONSHIPS || pending.length > MAX_PENDING_REVOCATIONS) throw new Error('CONNECT_TRUST_INVALID')
  const revoked = new Map<string,RevokedRelationship>(), outbox = new Map<string,PendingRevocation>()
  for (const item of raw) {
    if (!connectRecord(item) || !(exactKeys(item,['peerId','requestId'])||(exactKeys(item,['peerId','requestId','cacheAt'])&&typeof item.cacheAt==='number'&&Number.isSafeInteger(item.cacheAt)&&item.cacheAt>0)) || !isConnectPeerId(item.peerId) || item.peerId === self || !isConnectRequestId(item.requestId)) throw new Error('CONNECT_TRUST_INVALID')
    const key=relationshipKey(item.peerId,item.requestId)
    if(revoked.has(key))throw new Error('CONNECT_TRUST_INVALID')
    revoked.set(key,{peerId:item.peerId,requestId:item.requestId,...(typeof item.cacheAt==='number'?{cacheAt:item.cacheAt}:{})})
  }
  for (const item of pending) {
    if (!connectRecord(item) || !exactKeys(item,['peerId','requestId','endpoint']) || !isConnectPeerId(item.peerId) || !isConnectRequestId(item.requestId) || !isConnectEndpoint(item.endpoint) || !connectRecord(item.endpoint) || !exactKeys(item.endpoint,['peerId','addresses']) || item.endpoint.peerId !== item.peerId) throw new Error('CONNECT_TRUST_INVALID')
    const key=relationshipKey(item.peerId,item.requestId)
    if(!revoked.has(key)||outbox.has(key))throw new Error('CONNECT_TRUST_INVALID')
    outbox.set(key,{peerId:item.peerId,requestId:item.requestId,endpoint:normalizeEndpoint(item.endpoint)})
  }
  return {revoked,outbox}
}

// The legacy address array remains readable for a one-time protected-store migration.
export function hasLegacyRoutes(raw:unknown):boolean {
  if(!connectRecord(raw))return false
  const routed=(value:unknown)=>connectRecord(value)&&Array.isArray(value.addresses)&&value.addresses.length>0
  return (Array.isArray(raw.peers)&&raw.peers.some(routed))||
    (Array.isArray(raw.outbox)&&raw.outbox.some(item=>connectRecord(item)&&routed(item.endpoint)))
}
