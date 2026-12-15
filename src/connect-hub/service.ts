// src/connect-hub/service.ts
import { isConnectPeerId } from '../shared/contracts/connect/connect.protocol'
import { HUB_ENROLLMENT_PROTOCOL,HUB_MAX_ENROLLED } from '../shared/contracts/connect/connect.enrollment'
import { ensureEnrollmentDir,readApproved,EnrollmentStore } from './enrollment-store'
import { handleEnrollmentStream } from './enrollment-protocol'
import { createLibp2p } from 'libp2p'
import { tcp } from '@libp2p/tcp'
import { noise } from '@libp2p/noise'
import { yamux } from '@libp2p/yamux'
import { identify } from '@libp2p/identify'
import { peerIdFromPrivateKey,peerIdFromString } from '@libp2p/peer-id'
import { HUB_PROTOCOL } from '../shared/contracts/connect/connect.rendezvous'
import { loadHubConfig } from './config'
import { loadHubIdentity } from './identity'
import { HubEnrollment } from './enrollment'
import { HubDirectory } from './directory'
import { HubRateLimit } from './rate-limit'
import { handleHubStream } from './protocol'
import { privateRelay } from './relay'
export interface HubService {address:string;stop():Promise<void>}
export async function startHubService(path:string):Promise<HubService>{
  const config=await loadHubConfig(path),key=await loadHubIdentity(config.seedPath),self=peerIdFromPrivateKey(key).toString()
  const enrollment=new HubEnrollment(config.allowPeers,self),permitted=(peer:string)=>enrollment.permits(peer)
  if(config.enrollment){await ensureEnrollmentDir(config.stateDir);enrollment.replace(await readApproved(config.stateDir))}
  const enrollmentStore=new EnrollmentStore(config.stateDir)
  const ws=config.websocket?await import('@libp2p/websockets'):null
  const node=await createLibp2p({start:false,privateKey:key,addresses:{listen:[config.websocket?`/ip4/127.0.0.1/tcp/${config.listenPort}/ws`:`/ip4/0.0.0.0/tcp/${config.listenPort}`],announce:[config.publicAddress]},
    transports:[...(ws?[ws.webSockets()]:[tcp()])],connectionEncrypters:[noise()],streamMuxers:[yamux()],services:{identify:identify(),relay:privateRelay(config.enrollment?HUB_MAX_ENROLLED:enrollment.count)},
    connectionManager:{maxConnections:config.enrollment?256:Math.max(32,enrollment.count*2+16),maxIncomingPendingConnections:32,inboundConnectionThreshold:20},
    connectionGater:{denyInboundEncryptedConnection:peer=>!permitted(peer.toString())&&!(config.enrollment&&isConnectPeerId(peer.toString())&&peer.toString()!==self),denyOutboundEncryptedConnection:peer=>!permitted(peer.toString()),denyInboundRelayReservation:peer=>!permitted(peer.toString()),denyOutboundRelayedConnection:(source,destination)=>!permitted(source.toString())||!permitted(destination.toString())||source.equals(destination)}})
  const lifetime=new AbortController(),limit=new HubRateLimit(permitted),directory=new HubDirectory(enrollment,peer=>node.getConnections(peerIdFromString(peer)).length>0)
  const enrollmentLimit=new HubRateLimit(peer=>config.enrollment&&isConnectPeerId(peer)&&peer!==self,512,16,8)
  let timer:ReturnType<typeof setTimeout>|undefined,refreshing:Promise<void>|undefined
  const unknownSince=new Map<string,number>()
  async function disconnectPeers(peers:readonly string[]):Promise<void>{
   for(let i=0;i<peers.length;i+=16){if(lifetime.signal.aborted)return;await Promise.allSettled(peers.slice(i,i+16).map(peer=>node.hangUp(peerIdFromString(peer),{signal:AbortSignal.any([lifetime.signal,AbortSignal.timeout(2000)])})))}
  }
  async function refresh():Promise<void>{
   if(!config.enrollment||lifetime.signal.aborted)return
   let removed:string[]
   try{removed=enrollment.replace(await readApproved(config.stateDir))}catch{removed=enrollment.replace(new Set());console.error('Hub enrollment state unavailable; dynamic access disabled')}
   for(const peer of removed)directory.forget(peer)
   await disconnectPeers(removed)
   const now=Date.now(),online=new Set(node.getConnections().map(c=>c.remotePeer.toString()))
   for(const peer of unknownSince.keys())if(!online.has(peer)||permitted(peer))unknownSince.delete(peer)
   const expired:string[]=[]
   for(const peer of online)if(!permitted(peer)){const since=unknownSince.get(peer)??now;unknownSince.set(peer,since);if(now-since>=15_000)expired.push(peer)}
   await disconnectPeers(expired)
  }
  function schedule():void{if(!lifetime.signal.aborted&&config.enrollment){timer=setTimeout(()=>{refreshing=refresh().catch(()=>undefined).finally(()=>{refreshing=undefined;schedule()})},2000);timer.unref()}}
  let stopping:Promise<void>|undefined
  const stop=()=>{lifetime.abort();clearTimeout(timer);return stopping??=Promise.resolve().then(async()=>{await node.stop();await refreshing})}
  try{
    await node.handle(HUB_PROTOCOL,(stream,connection)=>handleHubStream(stream,connection.remotePeer.toString(),directory,limit,lifetime.signal),{maxInboundStreams:2,maxOutboundStreams:1})
    if(config.enrollment)await node.handle(HUB_ENROLLMENT_PROTOCOL,(stream,connection)=>handleEnrollmentStream(stream,connection.remotePeer.toString(),enrollmentStore,permitted,enrollmentLimit,lifetime.signal),{maxInboundStreams:1,maxOutboundStreams:1})
    await node.start();schedule()
    return {address:`${config.publicAddress}/p2p/${self}`,stop}
  }catch(error){await stop().catch(()=>undefined);throw error}
}
