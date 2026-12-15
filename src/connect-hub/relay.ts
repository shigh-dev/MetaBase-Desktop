// src/connect-hub/relay.ts
import { circuitRelayServer } from '@libp2p/circuit-relay-v2'
// Limits are per relayed connection, not bandwidth throttles. Use a private enrolled Hub.
export function privateRelay(maxPeers:number){return circuitRelayServer({
  maxInboundHopStreams:Math.max(16,Math.min(512,maxPeers*4)),
  maxOutboundHopStreams:Math.max(16,Math.min(512,maxPeers*4)),
  reservations:{maxReservations:Math.max(1,maxPeers),applyDefaultLimit:true,defaultDurationLimit:90*60_000,defaultDataLimit:2n*1024n*1024n*1024n}
})}
