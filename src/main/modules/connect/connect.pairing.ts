// src/main/modules/connect/connect.pairing.ts
import { randomBytes } from 'node:crypto'
import { CONNECT_INVITE_MS } from '../../../shared/contracts/connect/connect.protocol'
import type { ConnectEndpoint,PendingPeerView } from '../../../shared/contracts/connect/connect.transport'
import { normalizeEndpoint } from './connect.discovery'
import { deviceAlias } from './connect.relationship'
import { ConnectRequests } from './connect.requests'
export class ConnectPairing extends ConnectRequests {
  pending(){return this.incomingPeers()}
  pendingOutgoing(){return this.outgoingPeers()}
  begin(endpoint:ConnectEndpoint):PendingPeerView & {requestId:string} {
    const shortId=deviceAlias(endpoint.peerId),value={...normalizeEndpoint(endpoint),shortId,label:shortId,requestId:randomBytes(16).toString('hex'),expiresAt:Date.now()+CONNECT_INVITE_MS};this.remember(value);return value
  }
  acceptRequest(endpoint:ConnectEndpoint,label:string,requestId:string):boolean {
    return this.receive({...normalizeEndpoint(endpoint),label,shortId:deviceAlias(endpoint.peerId),requestId,expiresAt:Date.now()+CONNECT_INVITE_MS})
  }
}
