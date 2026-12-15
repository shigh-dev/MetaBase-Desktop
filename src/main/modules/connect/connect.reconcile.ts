// src/main/modules/connect/connect.reconcile.ts
import type { ConnectEndpoint,TrustedPeerView } from '../../../shared/contracts/connect/connect.transport'
import type { ConnectStore } from './connect.store'
import type { ConnectTransport } from './connect.transport'
import { connectAudit } from './connect.audit'

export async function sendRevocation(store:ConnectStore,transport:ConnectTransport,endpoint:ConnectEndpoint,requestId:string,authorize:()=>Promise<void>):Promise<void>{
  await authorize()
  const reply=await transport.request(endpoint,{version:1,kind:'relationship-revoke',requestId})
  await authorize()
  if(reply.state!=='revoked'||reply.requestId!==requestId)throw new Error('CONNECT_UNREACHABLE')
  await store.acknowledge(endpoint.peerId,requestId)
  connectAudit('revocation-delivered')
}
// Explicit user-initiated re-pair: reconcile an R09 orphan only after
// the authenticated peer confirms its relationship state. Never replace two active records.
export async function reconcileBeforePair(store:ConnectStore,transport:ConnectTransport,endpoint:ConnectEndpoint,authorize:()=>Promise<void>,onRevoked:(peer:TrustedPeerView)=>void):Promise<void>{
  await authorize()
  const local=store.get(endpoint.peerId)
  const reply=await transport.request(endpoint,{version:1,kind:'relationship-status'})
  await authorize()
  if(reply.state!=='relationship')throw new Error('CONNECT_UNREACHABLE')
  if(local?.role){
    // A matching relationship is still active; a conflicting one needs explicit revocation.
    if(reply.requestId!==null||!local.requestId)throw new Error('CONNECT_ALREADY_PAIRED')
    const removed=await store.revoke(local.peerId,local.requestId,true,endpoint)
    if(removed)onRevoked(removed)
    await sendRevocation(store,transport,endpoint,local.requestId,authorize)
  }else if(reply.requestId){
    // Persist before sending: a failed delivery cannot revive the old relationship.
    await store.revoke(endpoint.peerId,reply.requestId,true,endpoint)
    await sendRevocation(store,transport,endpoint,reply.requestId,authorize)
  }
}
