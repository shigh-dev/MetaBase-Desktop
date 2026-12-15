// src/connect-hub/enrollment-protocol.ts
import { ConnectFrameChannel,type FramedStream } from '../main/modules/connect/connect.sync-stream'
import { HUB_ENROLLMENT_TIMEOUT_MS,isEnrollmentRequest,type EnrollmentReply } from '../shared/contracts/connect/connect.enrollment'
import type { EnrollmentStore } from './enrollment-store'
import type { HubRateLimit } from './rate-limit'
interface EnrollmentStream extends FramedStream {maxReadBufferLength:number;maxWriteBufferLength?:number;close(options:{signal:AbortSignal}):void|Promise<void>}
export async function handleEnrollmentStream(stream:EnrollmentStream,peer:string,store:EnrollmentStore,permitted:(peer:string)=>boolean,limit:HubRateLimit,lifetime:AbortSignal):Promise<void>{
 const release=limit.acquire(peer);if(!release){stream.abort(new Error('HUB_BUSY'));return}
 const signal=AbortSignal.any([lifetime,AbortSignal.timeout(HUB_ENROLLMENT_TIMEOUT_MS)]),abort=()=>stream.abort(new Error('HUB_TIMEOUT'))
 signal.addEventListener('abort',abort,{once:true})
 try{signal.throwIfAborted();stream.maxReadBufferLength=512;stream.maxWriteBufferLength=512
  const channel=new ConnectFrameChannel(stream,512),request=await channel.receive();signal.throwIfAborted();if(!isEnrollmentRequest(request))throw new Error('HUB_ENROLLMENT_INVALID')
  const state=await store.request(peer,permitted);signal.throwIfAborted();const reply:EnrollmentReply={version:1,state};await channel.send(reply,signal);await stream.close({signal})
 }catch{stream.abort(new Error('HUB_ENROLLMENT_FAILED'))}finally{signal.removeEventListener('abort',abort);release()}
}
