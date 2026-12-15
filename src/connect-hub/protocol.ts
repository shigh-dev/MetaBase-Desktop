// src/connect-hub/protocol.ts
import { ConnectFrameChannel,type FramedStream } from '../main/modules/connect/connect.sync-stream'
import { HUB_REQUEST_TIMEOUT_MS,isHubRequest } from '../shared/contracts/connect/connect.rendezvous'
import type { HubDirectory } from './directory'
import type { HubRateLimit } from './rate-limit'
interface HubStream extends FramedStream {maxReadBufferLength:number;maxWriteBufferLength?:number;close(options:{signal:AbortSignal}):void|Promise<void>}
export async function handleHubStream(stream:HubStream,peer:string,directory:HubDirectory,limit:HubRateLimit,lifetime:AbortSignal):Promise<void>{
  const release=limit.acquire(peer)
  if(!release){stream.abort(new Error('HUB_BUSY'));return}
  const signal=AbortSignal.any([lifetime,AbortSignal.timeout(HUB_REQUEST_TIMEOUT_MS)])
  const abort=()=>stream.abort(new Error('HUB_TIMEOUT'))
  signal.addEventListener('abort',abort,{once:true})
  try{
    signal.throwIfAborted();stream.maxReadBufferLength=4096;stream.maxWriteBufferLength=4096
    const channel=new ConnectFrameChannel(stream,4096),request=await channel.receive()
    signal.throwIfAborted();if(!isHubRequest(request))throw new Error('HUB_REQUEST_INVALID')
    await channel.send(directory.handle(peer,request),signal);await stream.close({signal})
  }catch{stream.abort(new Error('HUB_REQUEST_FAILED'))}finally{signal.removeEventListener('abort',abort);release()}
}
