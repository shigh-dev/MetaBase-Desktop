// src/main/modules/connect/cloud/transport.ts
import { setTimeout as delay } from 'node:timers/promises'
import { performance } from 'node:perf_hooks'
import { CLOUD_HEARTBEAT_MS,CLOUD_LEASE_MS,isCloudError,type CloudError } from '../../../../shared/contracts/connect/connect.cloud'
import type { ConnectNetworkView } from '../../../../shared/contracts/connect/connect.network'
import type { ConnectTransport,ConnectHandler } from '../connect.transport'
import type { ConnectBinding } from '../connect.identity'
import { CloudIdentity } from './identity'
import { CloudDirectory } from './directory'
import { CloudClient,netFault,type CloudDatabase } from './client'
import { CloudMailbox } from './mailbox'
import { openCloudRead } from './session'
import { watchSlot } from './events'
export async function createCloudLink(db:CloudDatabase,uid:string,identity:CloudIdentity,handler:ConnectHandler):Promise<ConnectTransport>{
 const lifetime=new AbortController(),signal=lifetime.signal,dir=new CloudDirectory(db,uid,identity)
 let lastHeartbeat=0,lastReceive=0,heartbeatError:CloudError|undefined,receiveError:CloudError|undefined,fatal=false,stopping:Promise<void>|null=null
 const mb=new CloudMailbox(db,dir,handler,signal)
 const errorCode=(e:unknown):CloudError=>{const code=netFault(e).message;return isCloudError(code)?code:'CONNECT_CLOUD_OFFLINE'}
 const report=(error?:Error)=>{if(error){receiveError=errorCode(error)}else{lastReceive=performance.now();receiveError=undefined}}
 try{
  const boot=AbortSignal.any([signal,AbortSignal.timeout(30_000)])
  await dir.initialize(boot);lastHeartbeat=performance.now()
  await db.get(mb.path,boot);lastReceive=performance.now()
 }catch(e){lifetime.abort();await dir.offline(AbortSignal.timeout(1500)).catch(()=>undefined);throw e}
 const heartbeat=(async()=>{
  let wait=CLOUD_HEARTBEAT_MS
  while(!signal.aborted){
   try{
    await delay(wait,undefined,{signal,ref:false})
    await dir.publish(signal)
    lastHeartbeat=performance.now();heartbeatError=undefined;wait=CLOUD_HEARTBEAT_MS
   }catch(error){
    if(signal.aborted)break
    heartbeatError=errorCode(error)
    if(heartbeatError==='CONNECT_CLOUD_SESSION'||heartbeatError==='CONNECT_CLOUD_IDENTITY'){fatal=true;lifetime.abort();break}
    wait=5_000
   }
  }
 })()
 const watcher=watchSlot(db,mb.path+'/id',signal,()=>mb.wake(),report)
 const guard=()=>{if(signal.aborted||fatal)throw new Error(heartbeatError??receiveError??'CONNECT_CLOUD_SESSION')}
 const transport:ConnectTransport={
  endpoint:()=>({peerId:identity.peerId,addresses:[]}),
  network():ConnectNetworkView{
   const lastError=heartbeatError??receiveError,now=performance.now(),ready=!signal.aborted&&now-lastHeartbeat<CLOUD_LEASE_MS&&now-lastReceive<CLOUD_LEASE_MS&&!lastError
   return {mode:ready?'ready':fatal?'error':'reconnecting',...(lastError?{error:lastError}:{})}
  },
  async find(code){guard();const peer=await dir.find(code,signal);return {peerId:peer.peerId,addresses:[]}},
  async request(endpoint,request){guard();return mb.call(await dir.resolve(endpoint.peerId,signal),request)},
  async openRead(endpoint){guard();return openCloudRead(await dir.resolve(endpoint.peerId,signal),dir,mb,signal)},
  async disconnect(){/* No direct peer socket. Relationship revocation happens in the protected store. */},
  stop(){
   if(stopping)return stopping
   lifetime.abort()
   stopping=(async()=>{
    await Promise.allSettled([heartbeat,watcher,mb.settle()])
    await dir.offline(AbortSignal.timeout(2200)).catch(()=>undefined)
   })()
   return stopping
  }
 }
 return transport
}
export async function createCloudTransport(seed:Uint8Array,credentialPath:string,binding:ConnectBinding,handler:ConnectHandler):Promise<ConnectTransport>{
 const identity=new CloudIdentity(seed)
 const {CloudAuth}=await import('./auth')
 const auth=new CloudAuth(credentialPath,binding,identity.peerId)
 await auth.initialize(AbortSignal.timeout(20_000))
 return createCloudLink(new CloudClient(auth),auth.uid,identity,handler)
}
