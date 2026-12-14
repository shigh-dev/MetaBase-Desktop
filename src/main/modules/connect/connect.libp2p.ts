// src/main/modules/connect/connect.libp2p.ts
import { CONNECT_PROTOCOL, CONNECT_MAX_FRAME, CONNECT_TIMEOUT_MS } from '../../../shared/contracts/connect/connect.protocol'
import { isConnectRequest, isConnectReply, type ConnectRequest } from '../../../shared/contracts/connect/connect.pairing'
import { CONNECT_PORT, type ConnectEndpoint } from '../../../shared/contracts/connect/connect.transport'
import { advertisedEndpoint, normalizeEndpoint } from './connect.discovery'
import { ConnectFrameReader, encodeFrame } from './connect.framing'
import type { ConnectHandler, ConnectTransport } from './connect.transport'
import { ConnectRateLimit } from './connect.rate-limit'
import { ConnectDirectory } from './connect.directory'
import { deviceAlias } from './connect.relationship'
import { transportFault } from './connect.errors'
type Libp2pNode = Awaited<ReturnType<typeof import('libp2p').createLibp2p>>
type Stream = Awaited<ReturnType<Libp2pNode['dialProtocol']>>

async function receive(stream: Stream): Promise<unknown> {
  const reader=new ConnectFrameReader()
  for await (const chunk of stream) reader.append(chunk.subarray())
  return reader.finish()
}
async function send(stream: Stream, value: unknown, signal: AbortSignal): Promise<void> {
  if (!stream.send(encodeFrame(value))) await stream.onDrain({signal})
  await stream.close({signal})
}
function boundStream(stream: Stream, signal: AbortSignal): ()=>void {
  stream.maxReadBufferLength=CONNECT_MAX_FRAME+4
  stream.maxWriteBufferLength=CONNECT_MAX_FRAME+4
  const abort=()=>stream.abort(new Error('CONNECT_TIMEOUT'))
  signal.addEventListener('abort',abort,{once:true})
  if(signal.aborted) abort()
  return ()=>signal.removeEventListener('abort',abort)
}
export async function createConnectTransport(seed: Uint8Array, listen: boolean, handler: ConnectHandler): Promise<ConnectTransport> {
  // Lazy ESM loading: disabled Connect does not instantiate a network stack.
  const [{createLibp2p},{tcp},{identify},{noise},{yamux},{generateKeyPairFromSeed},{multiaddr},{peerIdFromString}]=await Promise.all([
    import('libp2p'),import('@libp2p/tcp'),import('@libp2p/identify'),import('@libp2p/noise'),import('@libp2p/yamux'),import('@libp2p/crypto/keys'),import('@multiformats/multiaddr'),import('@libp2p/peer-id')
  ])
  const privateKey=await generateKeyPairFromSeed('Ed25519',Uint8Array.from(seed))
  const node=await createLibp2p({
    start:false,privateKey,addresses:{listen:listen?[`/ip4/0.0.0.0/tcp/${CONNECT_PORT}`]:[]},
    transports:[tcp()],connectionEncrypters:[noise()],streamMuxers:[yamux()],
    services:{identify:identify()},connectionManager:{maxConnections:32,maxIncomingPendingConnections:16,inboundConnectionThreshold:10},
    connectionMonitor:{enabled:false}
  })
  const limit=new ConnectRateLimit(), lifetime=new AbortController()
  try {
    await node.handle(CONNECT_PROTOCOL,async (stream,connection)=>{
      const release=limit.acquire()
      if(!release || lifetime.signal.aborted){release?.();stream.abort(new Error('CONNECT_BUSY'));return}
      const signal=AbortSignal.any([lifetime.signal,AbortSignal.timeout(CONNECT_TIMEOUT_MS)])
      const cleanup=boundStream(stream,signal)
      try {
        const request=await receive(stream)
        if(!isConnectRequest(request)) throw new Error('CONNECT_REQUEST_INVALID')
        signal.throwIfAborted()
        if(request.kind==='pair'&&!limit.allowPair()){await send(stream,{version:1,state:'denied'},signal);return}
        const reply=await handler(connection.remotePeer.toString(),request)
        signal.throwIfAborted()
        await send(stream,reply,signal)
      } catch { stream.abort(new Error('CONNECT_REQUEST_FAILED')) }
      finally { cleanup(); release() }
    },{maxInboundStreams:2,maxOutboundStreams:2})
    await node.start()
  } catch (error) {
    lifetime.abort()
    try { await node.stop() } catch { /* Preserve the original startup error. */ }
    if (error instanceof Error && 'code' in error && error.code === 'EADDRINUSE') throw new Error('CONNECT_PORT_BUSY')
    throw error
  }
  const self=node.peerId.toString()
  let directory:ConnectDirectory
  try{directory=await ConnectDirectory.open(self)}catch(error){lifetime.abort();try{await node.stop()}catch{/* preserve original */}throw error}
  let stopping:Promise<void>|null=null
  return {
    find:id=>directory.find(id,AbortSignal.any([lifetime.signal,AbortSignal.timeout(4000)])),
    endpoint:()=>advertisedEndpoint(self,node.getMultiaddrs().map(a=>a.toString())),
    async request(endpoint:ConnectEndpoint,request:ConnectRequest){
      const target=normalizeEndpoint(endpoint)
      if(target.peerId===self) throw new Error('CONNECT_SELF')
      const timeout=AbortSignal.timeout(CONNECT_TIMEOUT_MS)
      const signal=AbortSignal.any([lifetime.signal,timeout])
      let stream:Stream|undefined
      let cleanup:(()=>void)|undefined
      try {
        // Dial pinned addresses, or an existing authenticated connection if the peer has no advertised address.
        try {stream=await node.dialProtocol(peerIdFromString(target.peerId),CONNECT_PROTOCOL,{signal:AbortSignal.any([signal,AbortSignal.timeout(2500)])})}
        catch {
          signal.throwIfAborted()
          try{stream=await node.dialProtocol(target.addresses.length?target.addresses.map(a=>multiaddr(a)):peerIdFromString(target.peerId),CONNECT_PROTOCOL,{signal:AbortSignal.any([signal,AbortSignal.timeout(4500)])})}
          catch {const located=await directory.find(deviceAlias(target.peerId),signal,target.peerId);stream=await node.dialProtocol(located.addresses.map(a=>multiaddr(a)),CONNECT_PROTOCOL,{signal})}
        }
        cleanup=boundStream(stream,signal)
        await send(stream,request,signal)
        const response=await receive(stream)
        signal.throwIfAborted()
        if(!isConnectReply(response)) throw new Error('CONNECT_REPLY_INVALID')
        return response
      } catch(error){stream?.abort(new Error('CONNECT_REQUEST_FAILED'));throw transportFault(error,timeout.aborted,lifetime.signal.aborted)}
      finally{cleanup?.()}
    },
    async disconnect(peerId:string){await node.hangUp(peerIdFromString(peerId),{signal:AbortSignal.timeout(CONNECT_TIMEOUT_MS)})},
    stop() {
      if (!stopping) {
        lifetime.abort()
        directory.stop()
        stopping = Promise.resolve().then(() => node.stop())
      }
      return stopping
    }
  }
}
