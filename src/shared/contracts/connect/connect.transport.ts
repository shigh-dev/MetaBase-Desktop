// src/shared/contracts/connect/connect.transport.ts
import type { PairDenial } from './connect.pairing'
import type { ConnectNetworkView } from './connect.network'
import type { ConnectRelationshipRole } from './connect.device-id'
export interface ConnectEndpoint {
  readonly peerId: string
  readonly addresses: readonly string[]
}
export interface ConnectStatus {
  readonly running: boolean
  readonly consentPolicyReady?:boolean
  readonly network?: ConnectNetworkView
  readonly shortId?: string
  readonly pairOutcome?: 'trusted'|'denied'|'expired'
  readonly pairReason?:PairDenial
  readonly endpoint: ConnectEndpoint | null
  readonly peers: readonly TrustedPeerView[]
  readonly pending: readonly PendingPeerView[]
  readonly outgoing: readonly PendingPeerView[]
  readonly label?: string
  readonly health?: readonly ConnectPeerHealth[]
  readonly pendingRevocations?: number
}
export interface ConnectPeerHealth { readonly peerId:string; readonly state:'reachable'|'unreachable'|'denied'; readonly checkedAt:number }
export interface TrustedPeerView extends ConnectEndpoint {
  readonly label: string
  readonly pairedAt: number
  readonly shortId?: string
  readonly role?: ConnectRelationshipRole
  readonly requestId?: string
  readonly consentPolicy?: string
}
export interface PendingPeerView extends ConnectEndpoint {
  readonly label: string
  readonly expiresAt: number
  readonly shortId?: string
  readonly requestId?: string
}
