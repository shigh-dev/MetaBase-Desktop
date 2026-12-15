// src/main/modules/connect/connect.pairing.ts
import { randomBytes } from 'node:crypto'
import { CONNECT_INVITE_MS } from '../../../shared/contracts/connect/connect.protocol'
import type { ConnectEndpoint,PendingPeerView } from '../../../shared/contracts/connect/connect.transport'
import { normalizeEndpoint } from './connect.discovery'
import { deviceAlias } from './connect.relationship'
import { ConnectRequests } from './connect.requests'
import { ConnectChallenges } from './connect.challenge'
export class ConnectPairing extends ConnectRequests {
  readonly challenges=new ConnectChallenges()
  override clear(){super.clear();this.challenges.clear()}
  override clearPeer(id:string){super.clearPeer(id);this.challenges.clearPeer(id)}
  pending(){return this.incomingPeers()}
  pendingOutgoing(){return this.outgoingPeers()}
  begin(endpoint:ConnectEndpoint):PendingPeerView & {requestId:string} {
    const shortId=deviceAlias(endpoint.peerId),value={...normalizeEndpoint(endpoint),shortId,label:shortId,requestId:randomBytes(16).toString('hex'),expiresAt:Date.now()+CONNECT_INVITE_MS};this.remember(value);return value
  }
  acceptRequest(endpoint:ConnectEndpoint,label:string,requestId:string):boolean {
    return this.receive({...normalizeEndpoint(endpoint),label,shortId:deviceAlias(endpoint.peerId),requestId,expiresAt:Math.max(1,Date.now())+CONNECT_INVITE_MS})
  }
}
