// src/main/modules/connect/connect.sync.ts
import type { TrustedPeerView } from '../../../shared/contracts/connect/connect.transport'
import type { ConnectDataset } from '../../../shared/contracts/connect/connect.datasets'
import type { ConnectSyncStatus } from '../../../shared/contracts/connect/connect.sync'
import type { ConnectReadRequest,ConnectRow,ConnectDeltaSelection } from '../../../shared/contracts/connect/connect.read'
import { decodePayload,decodeRows,encodeRows,rowHash } from './connect.manifest'
import { ConnectCache } from './connect.cache'
import type { ConnectTransport,ConnectReadChannel } from './connect.transport'
interface Job {peer:TrustedPeerView;cache:ConnectCache;channel:ConnectReadChannel;token:string;datasets:ConnectDataset[];capturedAt:number;datasetIndex:number;index:number;after:string;pages:number;bytes:number;counts:Partial<Record<ConnectDataset,number>>}
export class ConnectSync {
 get busy(){return this.job!==null}
 private job:Job|null=null
 constructor(private readonly root:string,private readonly owner:string,private readonly transport:ConnectTransport){}
 async openCache(peer:Pick<TrustedPeerView,'peerId'|'pairedAt'>):Promise<ConnectCache>{return ConnectCache.open(this.root,this.owner,peer.peerId,peer.pairedAt)}
 private status(j:Job,state:'syncing'|'complete'):ConnectSyncStatus{return {state,peerId:j.peer.peerId,dataset:j.datasets[j.datasetIndex]??null,pages:j.pages,transferredBytes:j.bytes,capturedAt:j.capturedAt}}
 async begin(peer:TrustedPeerView,authorize:()=>Promise<void>):Promise<ConnectSyncStatus>{
  if(this.job)throw new Error('CONNECT_SYNC_BUSY');if(!peer.requestId)throw new Error('CONNECT_ACCESS_DENIED');const cache=await this.openCache(peer);let channel:ConnectReadChannel|undefined,openedToken:string|undefined
  try{await authorize();channel=await this.transport.openRead(peer);await authorize();const reply=await channel.request({version:1,kind:'read-open',requestId:peer.requestId});await authorize();if(reply.state==='denied'){cache.purge();throw new Error('CONNECT_ACCESS_DENIED')}if(reply.state!=='read-open')throw new Error('CONNECT_SYNC_INVALID');openedToken=reply.snapshot;const previous=cache.info();if(previous?.datasets.some(d=>!reply.datasets.includes(d)))cache.purge();cache.start();const j:Job={peer,cache,channel,token:reply.snapshot,datasets:[...reply.datasets],capturedAt:reply.capturedAt,datasetIndex:0,index:0,after:'',pages:0,bytes:0,counts:{}};this.job=j;return this.status(j,'syncing')
  }catch(e){if(channel&&openedToken)await channel.request({version:1,kind:'read-close',snapshot:openedToken}).catch(()=>undefined);channel?.close();cache.close();throw e}
 }
 private async request(j:Job,request:ConnectReadRequest,authorize:()=>Promise<void>){await authorize();const reply=await j.channel.request(request);await authorize();if(this.job!==j)throw new Error('CONNECT_CANCELLED');if(reply.state==='denied'){j.cache.purge();throw new Error('CONNECT_ACCESS_DENIED')}return reply}
 async step(peerId:string,authorize:()=>Promise<void>):Promise<ConnectSyncStatus>{
  const j=this.job;if(!j||j.peer.peerId!==peerId)throw new Error('CONNECT_SYNC_MISSING')
  const dataset=j.datasets[j.datasetIndex];if(!dataset)throw new Error('CONNECT_SYNC_INVALID')
  const known=j.cache.knownBatch(dataset,j.index),incremental=j.cache.hasDataset(dataset)
  const reply=await this.request(j,{version:1,kind:'read-batch',snapshot:j.token,dataset,after:j.after,index:j.index,mode:incremental?'index':'page',known},authorize)
  if(reply.state!=='read-batch'||reply.dataset!==dataset||reply.index!==j.index||!reply.pages.length||reply.pages.length>known.length)throw new Error('CONNECT_SYNC_INVALID')
  const stages:{index:number;hash:string;bytes:Buffer|null}[]=[],selections:ConnectDeltaSelection[]=[]
  const pending=new Map<number,{hashes:string[];rows:(ConnectRow|null)[];stage:number}>()
  let received=0
  const changed=reply.pages.flatMap(p=>p.state==='read-index'&&p.hashes!==null?p.hashes:[])
  // A single row-index lookup across the batch avoids repeatedly decrypting old pages.
  const found=changed.length?await j.cache.lookupRows(dataset,changed,authorize):[]
  let offset=0
  for(const [i,p] of reply.pages.entries()){
   if(p.dataset!==dataset||p.index!==j.index+i||p.state!==(incremental?'read-index':'read-page')||(i<reply.pages.length-1&&p.next===null))throw new Error('CONNECT_SYNC_INVALID')
   const stage={index:p.index,hash:p.hash,bytes:null as Buffer|null};stages.push(stage)
   if(p.state==='read-page'){
    if(p.payload===null){if(p.hash!==known[i])throw new Error('CONNECT_SYNC_INVALID')}
    else{stage.bytes=decodePayload(p.payload);received+=stage.bytes.length}
   }else if(p.hashes===null){if(p.hash!==known[i])throw new Error('CONNECT_SYNC_INVALID')}
   else{
    const rows=found.slice(offset,offset+p.hashes.length);offset+=p.hashes.length
    const missing:number[]=[];rows.forEach((row,pos)=>{if(row===null)missing.push(pos)})
    if(missing.length){selections.push({index:p.index,hash:p.hash,missing});pending.set(p.index,{hashes:p.hashes,rows,stage:i})}
    else stage.bytes=encodeRows(rows as ConnectRow[])
   }
  }
  if(selections.length){
   const delta=await this.request(j,{version:1,kind:'read-delta-batch',snapshot:j.token,dataset,index:j.index,selections},authorize)
   if(delta.state!=='read-delta-batch'||delta.dataset!==dataset||delta.index!==j.index||delta.pages.length!==selections.length)throw new Error('CONNECT_SYNC_INVALID')
   for(const [i,p] of delta.pages.entries()){
    const requested=selections[i],target=pending.get(p.index)
    if(!target||p.dataset!==dataset||p.index!==requested.index||p.hash!==requested.hash)throw new Error('CONNECT_SYNC_INVALID')
    const bytes=decodePayload(p.payload),fresh=decodeRows(dataset,bytes)
    if(fresh.length!==requested.missing.length)throw new Error('CONNECT_SYNC_INVALID')
    requested.missing.forEach((position,k)=>{if(rowHash(dataset,fresh[k])!==target.hashes[position])throw new Error('CONNECT_HASH_INVALID');target.rows[position]=fresh[k]})
    if(target.rows.some(row=>row===null))throw new Error('CONNECT_SYNC_INVALID')
    stages[target.stage].bytes=encodeRows(target.rows as ConnectRow[]);received+=bytes.length
   }
  }
  const staged=await j.cache.stageBatch(dataset,stages,authorize)
  let after=j.after
  for(const [i,p] of reply.pages.entries()){
   const rows=decodeRows(dataset,staged[i]),last=rows[rows.length-1]?.[0]
   if((rows.length&&(!rows[0][0]||Buffer.compare(Buffer.from(rows[0][0]),Buffer.from(after))<=0))||(p.next!==null&&(!last||p.next!==last)))throw new Error('CONNECT_SYNC_CURSOR')
   if(p.next!==null)after=p.next
  }
  j.bytes+=received;j.pages+=reply.pages.length;j.index+=reply.pages.length;j.after=after
  if(reply.pages[reply.pages.length-1].next!==null)return this.status(j,'syncing')
  j.counts[dataset]=j.index;j.datasetIndex++;j.index=0;j.after=''
  if(j.datasetIndex<j.datasets.length)return this.status(j,'syncing')
  const closed=await this.request(j,{version:1,kind:'read-close',snapshot:j.token},authorize);if(closed.state!=='read-closed')throw new Error('CONNECT_SYNC_INVALID');await j.cache.finishSync(j.capturedAt,j.datasets,j.counts,authorize);const result=this.status(j,'complete');this.job=null;j.channel.close();j.cache.close();return result
 }
 async cancel(notify=true):Promise<void>{const j=this.job;this.job=null;if(!j)return;try{if(notify)await j.channel.request({version:1,kind:'read-close',snapshot:j.token}).catch(()=>undefined)}finally{j.channel.close();try{j.cache.discard()}finally{j.cache.close()}}}
 async purge(peer:Pick<TrustedPeerView,'peerId'|'pairedAt'>|undefined):Promise<void>{if(!peer)return;if(this.job?.peer.peerId===peer.peerId&&this.job.peer.pairedAt===peer.pairedAt)await this.cancel(false);const cache=await this.openCache(peer);try{cache.purge()}finally{cache.close()}}
}
