// src/main/modules/connect/connect.relationship.ts
import { createHash } from 'node:crypto'
import type { TrustedPeerView } from '../../../shared/contracts/connect/connect.transport'
export function deviceAlias(peerId:string):string {
  const digest=createHash('sha256').update('metabase-connect-id-v2\0').update(peerId).digest()
  return (digest.readBigUInt64BE(0)%1_000_000_000_000n).toString().padStart(12,'0')
}
// Role is LOCAL relative to this peer; no relationship can change local tenant roles.
export const canReadPeer=(peer:TrustedPeerView|undefined):boolean=>peer?.role==='owner'&&!!peer.requestId
export const canShareWith=(peer:TrustedPeerView|undefined):boolean=>peer?.role==='branch'&&!!peer.requestId
