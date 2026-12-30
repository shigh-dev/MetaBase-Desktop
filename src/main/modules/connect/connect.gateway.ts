// src/main/modules/connect/connect.gateway.ts
import type { ConnectRequest,ConnectReply } from '../../../shared/contracts/connect/connect.pairing'
import { performance } from 'node:perf_hooks'
import { CONNECT_CONSENT_POLICY } from '../../../shared/contracts/connect/connect.consent'
import { isConnectReadRequest } from '../../../shared/contracts/connect/connect.read'
import { consentDatasets,requireConsentDatasets } from './connect.consent'
import type { ConnectSnapshots } from './connect.snapshot'
import { probeGrant } from './connect.grants'
import type { ConnectStore } from './connect.store'
import type { ConnectPairing } from './connect.pairing'
import { deviceAlias } from './connect.relationship'
import { isConnectLifecycleRequest } from '../../../shared/contracts/connect/connect.lifecycle'
import { handleRelationshipLifecycle } from './connect.lifecycle'
import type { TrustedPeerView } from '../../../shared/contracts/connect/connect.transport'
import { normalizeEndpoint } from './connect.discovery'
export async function handleConnectControl(peerId:string,request:ConnectRequest,store:ConnectStore,pairing:ConnectPairing,authorize:()=>Promise<void>,snapshots:ConnectSnapshots,self:string,label:string,onRevoked:(peer:TrustedPeerView)=>void):Promise<ConnectReply> {
  await authorize()
  if(isConnectLifecycleRequest(request))return handleRelationshipLifecycle(peerId,request,store,pairing,onRevoked)
  if(isConnectReadRequest(request)){
    const relationship=store.get(peerId)
    if(!relationship?.requestId||(request.kind==='read-open'&&request.requestId!==relationship.requestId))throw new Error('CONNECT_RELATIONSHIP_INVALID')
    if(request.kind==='read-open'&&request.policy!==CONNECT_CONSENT_POLICY)throw new Error('CONNECT_POLICY_MISMATCH')
    const datasets=requireConsentDatasets(relationship)
    const permitted=()=>{
      const current=store.get(peerId)
      return current?.requestId===relationship.requestId&&current?.pairedAt===relationship.pairedAt&&current?.role===relationship.role&&consentDatasets(current).length===datasets.length
    }
    let checked=performance.now()
    const guard=async()=>{if(!permitted())throw new Error('CONNECT_RELATIONSHIP_INVALID');if(performance.now()-checked>=1000){await authorize();checked=performance.now()}if(!permitted())throw new Error('CONNECT_RELATIONSHIP_INVALID')}
    try {
      const reply=await snapshots.handle(peerId,relationship.requestId,request,datasets,guard)
      await authorize();if(!permitted())throw new Error('CONNECT_RELATIONSHIP_INVALID')
      return reply
    } catch(error) {if(!permitted())throw new Error('CONNECT_RELATIONSHIP_INVALID');throw error}
  }
  if(request.kind==='probe')return probeGrant(store,pairing,peerId,request.requestId)
  if(request.kind==='pair-status'){
    const saved=store.get(peerId)
    return {version:1,state:saved?.role==='branch'&&saved.requestId===request.requestId?'trusted':pairing.getIncoming(peerId)?.requestId===request.requestId?'pending':'denied',label}
  }
  if(request.kind==='pair-cancel'){
    pairing.challenges.cancel(peerId,request.requestId)
    const saved=store.get(peerId)
    if(saved?.role==='branch'&&saved.requestId===request.requestId)return {version:1,state:'trusted',label}
    if(!pairing.cancelRemote(peerId,request.requestId))return {version:1,state:'pending',label}
    return {version:1,state:'denied'}
  }
  if(request.kind!=='pair'&&request.kind!=='pair-challenge')return {version:1,state:'denied'}
  if(peerId===self||request.targetId!==deviceAlias(self))return {version:1,state:'denied',reason:'endpoint'}
  if(store.isRevoked(peerId,request.requestId))return {version:1,state:'denied',reason:'revoked'}
  const saved=store.get(peerId)
  if(saved?.role)return saved.role==='branch'&&saved.requestId===request.requestId?{version:1,state:'trusted',label}:{version:1,state:'denied',reason:'relationship',label}
  if(pairing.getIncoming(peerId)?.requestId===request.requestId)return {version:1,state:'pending',label}
  if(request.kind==='pair-challenge'){
    const challenge=pairing.challenges.issue(peerId,request.requestId)
    return challenge?{version:1,state:'challenge',requestId:request.requestId,challenge}:{version:1,state:'denied',reason:'busy'}
  }
  if(request.endpoint.peerId!==peerId||request.endpoint.addresses.length!==0)return {version:1,state:'denied',reason:'endpoint'}
  let endpoint:ReturnType<typeof normalizeEndpoint>
  try{endpoint=normalizeEndpoint(request.endpoint)}catch{return {version:1,state:'denied',reason:'endpoint',label}}
  if(!pairing.challenges.consume(peerId,request.requestId,request.challenge))return {version:1,state:'denied',reason:'challenge',label}
  // Deterministic arbitration: the lexicographically smaller peer's outgoing request wins.
  const competing=pairing.getOutgoing(peerId)
  if(competing?.requestId){
    if(self<peerId)return {version:1,state:'denied',reason:'busy',label}
    await store.revoke(peerId,competing.requestId,false,competing)
    pairing.clearRequest(peerId,competing.requestId)
  }
  await authorize()
  if(store.isRevoked(peerId,request.requestId)||store.get(peerId)?.role)return {version:1,state:'denied',reason:'relationship',label}
  const accepted=pairing.acceptRequest(endpoint,request.label,request.requestId)
  return accepted?{version:1,state:'pending',label}:{version:1,state:'denied',reason:'busy',label}
}
