// src/main/modules/connect/connect.directory.ts
import { createSocket, type Socket } from 'node:dgram'
import { networkInterfaces } from 'node:os'
import { randomBytes } from 'node:crypto'
import { isConnectDeviceId } from '../../../shared/contracts/connect/connect.device-id'
import { isConnectPeerId } from '../../../shared/contracts/connect/connect.protocol'
import { CONNECT_PORT, type ConnectEndpoint } from '../../../shared/contracts/connect/connect.transport'
import { deviceAlias } from './connect.relationship'
import { normalizeEndpoint } from './connect.discovery'
const GROUP='239.255.77.83', PORT=47834, TAG='MBC-LAN2'
const ip=(s:string)=>s.split('.').reduce((n,v)=>((n<<8)|Number(v))>>>0,0)
const interfaces=()=>Object.values(networkInterfaces()).flatMap(v=>v??[]).filter(v=>v.family==='IPv4'&&!v.internal)
const local=(address:string)=>interfaces().some(v=>(ip(v.address)&ip(v.netmask))===(ip(address)&ip(v.netmask)))
interface Lookup {id:string; found:Map<string,ConnectEndpoint>; finish:(error?:Error)=>void}
export class ConnectDirectory {
  private socket:Socket|null=null
  private searches=new Map<string,Lookup>()
  private joined=new Set<string>()
  private refreshTimer:ReturnType<typeof setInterval>|undefined
  private refresh():void {
    if(!this.socket)return
    const active=new Set(interfaces().map(i=>i.address))
    for(const address of this.joined)if(!active.has(address)){try{this.socket.dropMembership(GROUP,address)}catch{/* adapter removed */}this.joined.delete(address)}
    for(const address of active)if(!this.joined.has(address)){try{this.socket.addMembership(GROUP,address);this.joined.add(address)}catch{/* retry on next refresh */}}
  }
  isOpen():boolean{return this.socket!==null}
  available():boolean{return this.socket!==null&&this.joined.size>0}
  private window=0; private replies=0
  private constructor(private readonly self:string){}
  static async open(self:string):Promise<ConnectDirectory>{
    const dir=new ConnectDirectory(self), socket=createSocket({type:'udp4',reuseAddr:true});dir.socket=socket
    socket.on('error',()=>undefined)
    try {await new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('CONNECT_DISCOVERY_FAILED')),3000)
      const fail=(e:Error)=>{clearTimeout(timer);reject(e)}
      socket.once('error',fail)
      socket.bind(PORT,'0.0.0.0',()=>{clearTimeout(timer);socket.off('error',fail);resolve()})
    })
    socket.on('error',()=>dir.stop());socket.setMulticastTTL(1);socket.setMulticastLoopback(false)
    dir.refresh();dir.refreshTimer=setInterval(()=>dir.refresh(),5000);dir.refreshTimer.unref()
    socket.on('message',(data,info)=>dir.receive(data,info.address,info.port));return dir
    }catch(error){dir.stop();throw error}
  }
  private receive(data:Buffer,address:string,port:number):void {
    if(!this.socket||data.length>256||data.length<100||!local(address)||port!==PORT)return
    const parts=data.toString('ascii').trim().split(' ')
    if(parts.length!==5||parts[0]!==TAG||!/^[a-f0-9]{32}$/.test(parts[2])||!isConnectDeviceId(parts[3]))return
    const [,kind,nonce,id,peer]=parts
    if(kind==='Q'){
      if(id!==deviceAlias(this.self)||peer!=='0'.repeat(64))return
      const now=Date.now();if(now-this.window>=1000){this.window=now;this.replies=0}if(this.replies++>=12)return
      // No amplification, labels, credentials or business information in discovery.
      this.socket.send(`${TAG} A ${nonce} ${id} ${this.self}`,port,address,()=>undefined);return
    }
    const q=this.searches.get(nonce)
    if(kind!=='A'||!q||q.id!==id||!isConnectPeerId(peer)||peer===this.self||deviceAlias(peer)!==id)return
    try{const endpoint=normalizeEndpoint({peerId:peer,addresses:[`/ip4/${address}/tcp/${CONNECT_PORT}/p2p/${peer}`]});if(q.found.size<8||q.found.has(peer)){const old=q.found.get(peer);q.found.set(peer,{peerId:peer,addresses:[...new Set([...(old?.addresses??[]),...endpoint.addresses])].slice(0,16)})}}catch{/* malformed hint */}
  }
  find(id:string,signal:AbortSignal,expectedPeer?:string):Promise<ConnectEndpoint>{
    if(!isConnectDeviceId(id))return Promise.reject(new Error('CONNECT_ID_INVALID'))
    if(id===deviceAlias(this.self))return Promise.reject(new Error('CONNECT_SELF'))
    this.refresh()
    if(!this.socket||!this.joined.size||signal.aborted)return Promise.reject(new Error('CONNECT_DISCOVERY_FAILED'))
    if(this.searches.size>=2)return Promise.reject(new Error('CONNECT_PAIRING_BUSY'))
    const socket=this.socket,nonce=randomBytes(16).toString('hex'),found=new Map<string,ConnectEndpoint>()
    return new Promise((resolve,reject)=>{
      const finish=(error?:Error)=>{if(!this.searches.delete(nonce))return;clearTimeout(timer);clearTimeout(retry);signal.removeEventListener('abort',abort);if(error){reject(error);return}if(found.size>1){reject(new Error('CONNECT_ID_COLLISION'));return}const candidate=[...found.values()][0];if(!candidate||(expectedPeer&&candidate.peerId!==expectedPeer)){reject(new Error('CONNECT_UNREACHABLE'));return}resolve(candidate)}
      const abort=()=>finish(new Error('CONNECT_TIMEOUT'))
      const transmit=()=>{for(const i of interfaces()){try{socket.setMulticastInterface(i.address);socket.send(`${TAG} Q ${nonce} ${id} ${'0'.repeat(64)}`,PORT,GROUP,()=>undefined)}catch{/* adapter changed */}}}
      const timer=setTimeout(()=>finish(),2200),retry=setTimeout(transmit,700)
      this.searches.set(nonce,{id,found,finish});signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();else transmit()
    })
  }
  stop():void {clearInterval(this.refreshTimer);this.joined.clear();const socket=this.socket;this.socket=null;for(const q of [...this.searches.values()])q.finish(new Error('CONNECT_DISCOVERY_FAILED'));try{socket?.close()}catch{/* already closed */}}
}
