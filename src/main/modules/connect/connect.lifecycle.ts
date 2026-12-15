// src/main/modules/connect/connect.lifecycle.ts
import type { ConnectLifecycleRequest,ConnectLifecycleReply } from '../../../shared/contracts/connect/connect.lifecycle'
import type { ConnectPairing } from './connect.pairing'
import type { ConnectStore } from './connect.store'
import type { TrustedPeerView } from '../../../shared/contracts/connect/connect.transport'

export async function handleRelationshipLifecycle(peerId:string,request:ConnectLifecycleRequest,store:ConnectStore,pairing:ConnectPairing,onRevoked:(peer:TrustedPeerView)=>void):Promise<ConnectLifecycleReply>{
  if(request.kind==='relationship-status')return {version:1,state:'relationship',requestId:store.get(peerId)?.requestId??null}
  const id=request.requestId
  pairing.challenges.cancel(peerId,id)
  const incoming=pairing.getIncoming(peerId),outgoing=pairing.getOutgoing(peerId)
  const approving=incoming?.requestId===id&&pairing.isApproving(peerId,id)
  const pending=approving?incoming:outgoing?.requestId===id?outgoing:undefined
  // Discard an unclaimed invitation synchronously. Only an in-flight approval
  // or a locally initiated request needs a durable pre-commit tombstone.
  if(incoming?.requestId===id&&!approving)pairing.clearRequest(peerId,id)
  // Unknown/stale IDs never remove a different, newer relationship.
  const removed=await store.revoke(peerId,id,false,pending)
  pairing.clearRequest(peerId,id)
  if(removed)onRevoked(removed)
  return {version:1,state:'revoked',requestId:id}
}
