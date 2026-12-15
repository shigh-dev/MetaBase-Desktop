// src/main/modules/connect/connect.libp2p.ts
import { CONNECT_PROTOCOL, CONNECT_READ_PROTOCOL, CONNECT_MAX_FRAME, CONNECT_TIMEOUT_MS } from '../../../shared/contracts/connect/connect.protocol'
import { isConnectRequest, isConnectReply, type ConnectRequest } from '../../../shared/contracts/connect/connect.pairing'
import { CONNECT_PORT, type ConnectEndpoint } from '../../../shared/contracts/connect/connect.transport'
import { advertisedEndpoint, normalizeEndpoint } from './connect.discovery'
import { ConnectFrameReader, encodeFrame } from './connect.framing'
import type { ConnectHandler, ConnectTransport } from './connect.transport'
import { isConnectReadRequest } from '../../../shared/contracts/connect/connect.read'
import { ConnectFrameChannel } from './connect.sync-stream'
import { ConnectRateLimit } from './connect.rate-limit'
import { ConnectDirectory } from './connect.directory'
import { transportFault } from './connect.errors'
import { isHubWssAddress,relayAddress } from '../../../shared/contracts/connect/connect.network'
import { HUB_ENROLLMENT_PROTOCOL,type EnrollmentRequest } from '../../../shared/contracts/connect/connect.enrollment'
import { HUB_PROTOCOL,type HubRequest } from '../../../shared/contracts/connect/connect.rendezvous'
import { loadConnectNetworkConfig } from './connect.network-config'
import { ConnectInternetDirectory } from './connect.internet-directory'
import { resolveConnectDevice } from './connect.resolver'
import { allowRelayDial,hasHubReservation,pinnedRelayFilter } from './connect.relay'
import { selectConnectRoute } from './connect.route-selector'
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
export async function createConnectTransport(seed: Uint8Array, listen: boolean, handler: ConnectHandler, configPath?:string): Promise<ConnectTransport> {
  // Lazy ESM loading: disabled Connect does not instantiate a network stack.
  const [{createLibp2p},{tcp},{identify},{noise},{yamux},{generateKeyPairFromSeed},{multiaddr},{peerIdFromString}]=await Promise.all([
    import('libp2p'),import('@libp2p/tcp'),import('@libp2p/identify'),import('@libp2p/noise'),import('@libp2p/yamux'),import('@libp2p/crypto/keys'),import('@multiformats/multiaddr'),import('@libp2p/peer-id')
  ])
  const config=await loadConnectNetworkConfig(configPath),hub=config.hub
  const websocket=hub&&isHubWssAddress(hub.address.split('/p2p/')[0])?await import('@libp2p/websockets'):null
  const relayModules=hub?await Promise.all([import('@libp2p/circuit-relay-v2'),import('@libp2p/dcutr')]):null
  const privateKey=await generateKeyPairFromSeed('Ed25519',Uint8Array.from(seed))
  const relayFilter=pinnedRelayFilter(hub)
  const node=await createLibp2p({
    start:false,privateKey,addresses:{listen:listen?[`/ip4/0.0.0.0/tcp/${CONNECT_PORT}`,...(hub?['/p2p-circuit']:[])]:[]},
    transports:[tcp(),...(websocket?[websocket.webSockets()]:[]),...(relayModules?[relayModules[0].circuitRelayTransport({maxReservationQueueLength:4,reservationCompletionTimeout:10_000,maxInboundStopStreams:16,maxOutboundStopStreams:16,discoveryFilter:relayFilter})]:[])],connectionEncrypters:[noise()],streamMuxers:[yamux()],
    // Only the configured Hub can carry a relayed connection. Direct LAN peers are unchanged.
    connectionGater:{denyInboundRelayedConnection:relay=>!hub||relay.toString()!==hub.peerId,
      denyDialMultiaddr:address=>!allowRelayDial(hub,address.toString(),config.localAddress)},
    services:{identify:identify(),...(relayModules?{dcutr:relayModules[1].dcutr()}:{})},connectionManager:{maxConnections:32,maxIncomingPendingConnections:16,inboundConnectionThreshold:10},
    connectionMonitor:{enabled:false}
  })
  const limit=new ConnectRateLimit(), readLimit=new ConnectRateLimit(), lifetime=new AbortController()
  try {
    await node.handle(CONNECT_PROTOCOL,async (stream,connection)=>{
      const release=limit.acquire()
      if(!release || lifetime.signal.aborted){release?.();stream.abort(new Error('CONNECT_BUSY'));return}
      const signal=AbortSignal.any([lifetime.signal,AbortSignal.timeout(CONNECT_TIMEOUT_MS)])
      const cleanup=boundStream(stream,signal)
      try {
        const request=await receive(stream)
        if(!isConnectRequest(request)||isConnectReadRequest(request)) throw new Error('CONNECT_REQUEST_INVALID')
        signal.throwIfAborted()
        if(request.kind==='pair-challenge'&&!limit.allowPair()){await send(stream,{version:1,state:'denied',reason:'rate'},signal);return}
        const reply=await handler(connection.remotePeer.toString(),request)
        signal.throwIfAborted()
        await send(stream,reply,signal)
      } catch { stream.abort(new Error('CONNECT_REQUEST_FAILED')) }
      finally { cleanup(); release() }
    },{maxInboundStreams:2,maxOutboundStreams:2,runOnLimitedConnection:true})
    await node.handle(CONNECT_READ_PROTOCOL,async(stream,connection)=>{
      const release=readLimit.acquire()
      if(!release||lifetime.signal.aborted){release?.();stream.abort(new Error('CONNECT_BUSY'));return}
      const channel=new ConnectFrameChannel(stream)
      stream.maxReadBufferLength=2*(CONNECT_MAX_FRAME+4);stream.maxWriteBufferLength=2*(CONNECT_MAX_FRAME+4)
      const peerId=connection.remotePeer.toString();let token:string|undefined
      const abort=()=>stream.abort(new Error('CONNECT_CANCELLED'))
      lifetime.signal.addEventListener('abort',abort,{once:true})
      try{
        for(;;){
          const signal=AbortSignal.any([lifetime.signal,AbortSignal.timeout(90_000)])
          const cleanup=boundStream(stream,signal)
          try{
            const request=await channel.receive();signal.throwIfAborted()
            if(!isConnectReadRequest(request)||(!token&&request.kind!=='read-open')||(token&&(request.kind==='read-open'||request.snapshot!==token)))throw new Error('CONNECT_REQUEST_INVALID')
            const reply=await handler(peerId,request);signal.throwIfAborted()
            if(reply.state==='read-open')token=reply.snapshot
            await channel.send(reply,signal)
            if(reply.state==='denied'||reply.state==='read-closed'){if(reply.state==='read-closed')token=undefined;await stream.close({signal});break}
          }finally{cleanup()}
        }
      }catch{stream.abort(new Error('CONNECT_REQUEST_FAILED'))}
      finally{lifetime.signal.removeEventListener('abort',abort);release();if(token)await handler(peerId,{version:1,kind:'read-close',snapshot:token}).catch(()=>undefined)}
    },{maxInboundStreams:1,maxOutboundStreams:1,runOnLimitedConnection:true})
    await node.start()
  } catch (error) {
    lifetime.abort()
    try { await node.stop() } catch { /* Preserve the original startup error. */ }
    if (error instanceof Error && 'code' in error && error.code === 'EADDRINUSE') throw new Error('CONNECT_PORT_BUSY')
    throw error
  }
  const self=node.peerId.toString()
  let directory:ConnectDirectory|undefined,openingDirectory:Promise<ConnectDirectory|undefined>|undefined
  async function ensureLan():Promise<ConnectDirectory|undefined>{
    if(lifetime.signal.aborted)return undefined
    if(directory?.isOpen())return directory
    if(!openingDirectory)openingDirectory=ConnectDirectory.open(self).then(value=>{
      if(lifetime.signal.aborted){value.stop();return undefined}
      directory=value;return value
    }).catch(()=>undefined).finally(()=>{openingDirectory=undefined})
    return openingDirectory
  }
  // UDP is optional when a Hub is configured. Never make WAN availability a prerequisite for LAN.
  if(listen)await ensureLan()
  const hasReservation=()=>hasHubReservation(hub,self,node.getMultiaddrs().map(address=>address.toString()))
  async function hubCall(protocol:string,request:HubRequest|EnrollmentRequest,signal:AbortSignal):Promise<unknown>{
    if(!hub||hub.peerId===self)throw new Error('CONNECT_DISCOVERY_FAILED')
    const connection=await node.dial(multiaddr(config.localAddress??hub.address),{signal})
    if(connection.remotePeer.toString()!==hub.peerId)throw new Error('CONNECT_ENDPOINT_INVALID')
    const stream=await connection.newStream(protocol,{signal}),cleanup=boundStream(stream,signal)
    try{const channel=new ConnectFrameChannel(stream,4096);await channel.send(request,signal);const reply=await channel.receive();signal.throwIfAborted();await stream.close({signal});return reply}
    catch(error){stream.abort(new Error('CONNECT_DISCOVERY_FAILED'));throw error}finally{cleanup()}
  }
  const internet=hub&&hub.peerId!==self?new ConnectInternetDirectory(hub,self,{
    call:(request,signal)=>hubCall(HUB_PROTOCOL,request,signal),
    enroll:(request,signal)=>hubCall(HUB_ENROLLMENT_PROTOCOL,request,signal),
    retryReservation:async()=>{if(hasReservation()||lifetime.signal.aborted)return;const peer=peerIdFromString(hub.peerId);await node.hangUp(peer,{signal:AbortSignal.any([lifetime.signal,AbortSignal.timeout(3000)])}).catch(()=>undefined);relayFilter.remove(peer)},
    hasReservation,connected:()=>node.getConnections(peerIdFromString(hub.peerId)).length>0
  }):undefined
  internet?.start()
  async function find(id:string,signal:AbortSignal,expectedPeer?:string):Promise<ConnectEndpoint>{
    return resolveConnectDevice(id,self,signal,async(value,abort)=>{
      const lan=await ensureLan();if(!lan)throw new Error('CONNECT_DISCOVERY_FAILED');return lan.find(value,abort)
    },internet?(value,abort)=>internet.find(value,abort):undefined,expectedPeer)
  }
  async function dial(target:ConnectEndpoint,protocol:string,signal:AbortSignal):Promise<Stream>{
    return selectConnectRoute(target,protocol,signal,hub,{
      connections:peer=>node.getConnections(peerIdFromString(peer)).map(connection=>({direct:connection.limits==null,open:(name,abort)=>connection.newStream(name,{signal:abort,runOnLimitedConnection:true})})),
      dial:(addresses,name,abort,force)=>node.dialProtocol(addresses.map(a=>multiaddr(a)),name,{signal:abort,force,runOnLimitedConnection:true}),
      resolve:find
    },config.localAddress)
  }
  let stopping:Promise<void>|null=null
  return {
    find:id=>find(id,AbortSignal.any([lifetime.signal,AbortSignal.timeout(7000)])),
    network:()=>({mode:config.invalid||hub?.peerId===self?'invalid':internet?(internet.ready()?'hub-ready':'hub-waiting'):'lan',lan:directory?.available()??false,provisioning:internet?.provisioning()??'unconfigured'}),
    endpoint:()=>{const direct=advertisedEndpoint(self,node.getMultiaddrs().map(a=>a.toString()).filter(a=>!a.includes('/p2p-circuit')));return {...direct,addresses:[...direct.addresses.slice(0,hub&&hub.peerId!==self&&hasReservation()?15:16),...(hub&&hub.peerId!==self&&hasReservation()?[relayAddress(hub,self)]:[])]}},
    async openRead(endpoint:ConnectEndpoint){
      const target=normalizeEndpoint(endpoint);if(target.peerId===self)throw new Error('CONNECT_SELF')
      const timeout=AbortSignal.timeout(CONNECT_TIMEOUT_MS),signal=AbortSignal.any([lifetime.signal,timeout])
      let stream:Stream
      try{stream=await dial(target,CONNECT_READ_PROTOCOL,signal)}catch(error){throw transportFault(error,timeout.aborted,lifetime.signal.aborted)}
      const channel=new ConnectFrameChannel(stream);let closed=false,busy=false
      const close=()=>{if(closed)return;closed=true;lifetime.signal.removeEventListener('abort',close);stream.abort(new Error('CONNECT_CANCELLED'))}
      lifetime.signal.addEventListener('abort',close,{once:true});if(lifetime.signal.aborted)close()
      return {close,async request(request){
        if(closed||busy)throw new Error('CONNECT_SYNC_BUSY');busy=true
        const timer=AbortSignal.timeout(30_000),requestSignal=AbortSignal.any([timer,lifetime.signal]);const cleanup=boundStream(stream,requestSignal)
        try{await channel.send(request,requestSignal);const reply=await channel.receive();requestSignal.throwIfAborted();if(!isConnectReply(reply))throw new Error('CONNECT_REPLY_INVALID');return reply}
        catch(error){close();throw transportFault(error,timer.aborted,lifetime.signal.aborted)}finally{cleanup();busy=false}
      }}
    },
    async request(endpoint:ConnectEndpoint,request:ConnectRequest){
      const target=normalizeEndpoint(endpoint)
      if(target.peerId===self) throw new Error('CONNECT_SELF')
      const timeout=AbortSignal.timeout(CONNECT_TIMEOUT_MS)
      const signal=AbortSignal.any([lifetime.signal,timeout])
      let stream:Stream|undefined
      let cleanup:(()=>void)|undefined
      try {
        stream=await dial(target,CONNECT_PROTOCOL,signal)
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
        internet?.stop()
        directory?.stop()
        stopping = Promise.resolve().then(() => node.stop())
      }
      return stopping
    }
  }
}
