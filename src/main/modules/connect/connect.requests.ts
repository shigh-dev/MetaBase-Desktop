// src/main/modules/connect/connect.requests.ts
import { performance } from 'node:perf_hooks'
import { CONNECT_INVITE_MS } from '../../../shared/contracts/connect/connect.protocol'
import type { PendingPeerView } from '../../../shared/contracts/connect/connect.transport'
interface Entry {value:PendingPeerView;deadline:number;approving?:boolean}
export class ConnectRequests {
  private expired=false;
  consumeExpired(){this.purge();const value=this.expired;this.expired=false;return value}
  private incoming=new Map<string,Entry>(); private outgoing=new Map<string,Entry>(); private closed=new Map<string,number>()
  private purge(){const now=performance.now();for(const [id,until] of this.closed)if(until<=now)this.closed.delete(id);for(const map of [this.incoming,this.outgoing])for(const [id,e] of map)if(e.deadline<=now&&!e.approving){map.delete(id);if(map===this.outgoing)this.expired=true;if(map===this.incoming&&e.value.requestId)this.closed.set(this.key(id,e.value.requestId),now+CONNECT_INVITE_MS)}}
  private key(peer:string,request:string){return peer+':'+request}
  receive(p:PendingPeerView):boolean {
    this.purge();const request=p.requestId;if(!request||this.closed.has(this.key(p.peerId,request))||this.outgoing.has(p.peerId))return false
    const existing=this.incoming.get(p.peerId);if(existing)return existing.value.requestId===request
    if(this.incoming.size>=8||this.closed.size>=256)return false
    this.incoming.set(p.peerId,{value:p,deadline:performance.now()+CONNECT_INVITE_MS});return true
  }
  remember(p:PendingPeerView):void{this.purge();if(this.outgoing.size||this.incoming.has(p.peerId))throw new Error('CONNECT_PAIRING_BUSY');this.outgoing.set(p.peerId,{value:p,deadline:performance.now()+CONNECT_INVITE_MS})}
  incomingPeers(){this.purge();return [...this.incoming.values()].map(e=>e.value)}
  outgoingPeers(){this.purge();return [...this.outgoing.values()].map(e=>e.value)}
  getIncoming(id:string){return this.incomingPeers().find(p=>p.peerId===id)}
  getOutgoing(id:string){return this.outgoingPeers().find(p=>p.peerId===id)}
  updateOutgoing(id:string,label:string){const entry=this.outgoing.get(id);if(entry)entry.value={...entry.value,label}}
  claim(id:string,request:string):boolean{this.purge();const e=this.incoming.get(id);if(!e||e.value.requestId!==request||e.approving)return false;e.approving=true;return true}
  release(id:string){const e=this.incoming.get(id);if(e)e.approving=false}
  finish(id:string){this.incoming.delete(id)}
  isApproving(id:string,request:string):boolean{const e=this.incoming.get(id);return e?.value.requestId===request&&e.approving===true}
  reject(id:string,request:string):boolean{this.purge();if(this.getIncoming(id)?.requestId!==request||this.isApproving(id,request))return false;this.incoming.delete(id);this.closed.set(this.key(id,request),performance.now()+CONNECT_INVITE_MS);return true}
  cancelRemote(id:string,request:string):boolean{this.purge();if(this.isApproving(id,request))return false;if(this.getIncoming(id)?.requestId===request)this.reject(id,request);else if(this.closed.size<256)this.closed.set(this.key(id,request),performance.now()+CONNECT_INVITE_MS);else return false;return true}
  clearRequest(id:string,request:string){
    if(this.getIncoming(id)?.requestId===request){this.incoming.delete(id);this.closed.set(this.key(id,request),performance.now()+CONNECT_INVITE_MS)}
    if(this.getOutgoing(id)?.requestId===request)this.outgoing.delete(id)
  }
  clearPeer(id:string){const incoming=this.getIncoming(id);if(incoming?.requestId)this.reject(id,incoming.requestId);this.outgoing.delete(id)}
  clear(){this.incoming.clear();this.outgoing.clear();this.closed.clear()}
}
