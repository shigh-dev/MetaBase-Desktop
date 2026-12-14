// src/main/modules/connect/connect.gateway.ts
import type { ConnectRequest,ConnectReply } from '../../../shared/contracts/connect/connect.pairing'
import { isConnectReadRequest } from '../../../shared/contracts/connect/connect.read'
import type { ConnectShares } from './connect.share'
import type { ConnectSnapshots } from './connect.snapshot'
import { probeGrant } from './connect.grants'
import type { ConnectStore } from './connect.store'
import type { ConnectPairing } from './connect.pairing'
import { canShareWith,deviceAlias } from './connect.relationship'
import { normalizeEndpoint } from './connect.discovery'
export async function handleConnectControl(peerId:string,request:ConnectRequest,store:ConnectStore,pairing:ConnectPairing,authorize:()=>Promise<void>,shares:ConnectShares,snapshots:ConnectSnapshots,self:string,label:string):Promise<ConnectReply> {
  await authorize()
  if(isConnectReadRequest(request)){
    if(!canShareWith(store.get(peerId))||!shares.get(peerId).length)return {version:1,state:'denied'}
    const datasets=shares.get(peerId)
    try{return await snapshots.handle(peerId,request,datasets,async()=>{await authorize();const current=shares.get(peerId);if(!canShareWith(store.get(peerId))||current.length!==datasets.length||datasets.some(d=>!current.includes(d)))throw new Error('CONNECT_ACCESS_DENIED')})}catch(error){const current=shares.get(peerId);if(!canShareWith(store.get(peerId))||current.length!==datasets.length||datasets.some(d=>!current.includes(d)))return {version:1,state:'denied'};throw error}
  }
  if(request.kind==='probe')return probeGrant(store,pairing,peerId)
  if(request.kind==='pair-status'){
    const saved=store.get(peerId)
    return {version:1,state:saved?.role==='branch'&&saved.requestId===request.requestId?'trusted':pairing.getIncoming(peerId)?.requestId===request.requestId?'pending':'denied',label}
  }
  if(request.kind==='pair-cancel'){
    const saved=store.get(peerId)
    if(saved?.role==='branch'&&saved.requestId===request.requestId)return {version:1,state:'trusted',label}
    if(!pairing.cancelRemote(peerId,request.requestId))return {version:1,state:'pending',label}
    return {version:1,state:'denied'}
  }
  if(request.kind!=='pair'||request.endpoint.peerId!==peerId||peerId===self||request.targetId!==deviceAlias(self))return {version:1,state:'denied'}
  const saved=store.get(peerId)
  if(saved?.role==='owner')return {version:1,state:'denied',label}
  if(saved?.role==='branch'&&saved.requestId===request.requestId)return {version:1,state:'trusted',label}
  const accepted=pairing.acceptRequest(normalizeEndpoint(request.endpoint),request.label,request.requestId)
  return {version:1,state:accepted?'pending':'denied',label}
}
