// src/main/modules/connect/connect.sync.ts
import { performance } from 'node:perf_hooks'
import type { TrustedPeerView } from '../../../shared/contracts/connect/connect.transport'
import type { ConnectDataset } from '../../../shared/contracts/connect/connect.datasets'
import type { ConnectSyncStatus } from '../../../shared/contracts/connect/connect.sync'
import type { ConnectReadRequest,ConnectRow } from '../../../shared/contracts/connect/connect.read'
import { decodePayload,decodeRows,encodeRows,rowHash } from './connect.manifest'
import { ConnectCache } from './connect.cache'
import type { ConnectTransport,ConnectReadChannel } from './connect.transport'
interface Job {peer:TrustedPeerView;cache:ConnectCache;channel:ConnectReadChannel;token:string;datasets:ConnectDataset[];capturedAt:number;datasetIndex:number;index:number;after:string;pages:number;bytes:number;counts:Partial<Record<ConnectDataset,number>>}
export class ConnectSync {
 private job:Job|null=null
 constructor(private readonly root:string,private readonly owner:string,private readonly transport:ConnectTransport){}
 async openCache(peer:Pick<TrustedPeerView,'peerId'|'pairedAt'>):Promise<ConnectCache>{return ConnectCache.open(this.root,this.owner,peer.peerId,peer.pairedAt)}
 private status(j:Job,state:'syncing'|'complete'):ConnectSyncStatus{return {state,peerId:j.peer.peerId,dataset:j.datasets[j.datasetIndex]??null,pages:j.pages,transferredBytes:j.bytes,capturedAt:j.capturedAt}}
 async begin(peer:TrustedPeerView,authorize:()=>Promise<void>):Promise<ConnectSyncStatus>{
  if(this.job)throw new Error('CONNECT_SYNC_BUSY');if(!peer.requestId)throw new Error('CONNECT_ACCESS_DENIED');const cache=await this.openCache(peer);let channel:ConnectReadChannel|undefined
  try{await authorize();channel=await this.transport.openRead(peer);await authorize();const reply=await channel.request({version:1,kind:'read-open',requestId:peer.requestId});await authorize();if(reply.state==='denied'){cache.purge();throw new Error('CONNECT_ACCESS_DENIED')}if(reply.state!=='read-open')throw new Error('CONNECT_SYNC_INVALID');const previous=cache.info();if(previous?.datasets.some(d=>!reply.datasets.includes(d)))cache.purge();cache.start();const j:Job={peer,cache,channel,token:reply.snapshot,datasets:[...reply.datasets],capturedAt:reply.capturedAt,datasetIndex:0,index:0,after:'',pages:0,bytes:0,counts:{}};this.job=j;return this.status(j,'syncing')
  }catch(e){channel?.close();cache.close();throw e}
 }
 private async request(j:Job,request:ConnectReadRequest,authorize:()=>Promise<void>){await authorize();const reply=await j.channel.request(request);await authorize();if(this.job!==j)throw new Error('CONNECT_CANCELLED');if(reply.state==='denied'){j.cache.purge();throw new Error('CONNECT_ACCESS_DENIED')}return reply}
 private async page(j:Job,authorize:()=>Promise<void>):Promise<ConnectSyncStatus>{
  const dataset=j.datasets[j.datasetIndex];if(!dataset)throw new Error('CONNECT_SYNC_INVALID')
  const known=j.cache.known(dataset,j.index),incremental=j.cache.hasDataset(dataset)
  const reply=await this.request(j,{version:1,kind:incremental?'read-index':'read-page',snapshot:j.token,dataset,after:j.after,index:j.index,known},authorize)
  if((reply.state!=='read-page'&&reply.state!=='read-index')||reply.dataset!==dataset||reply.index!==j.index||reply.state!==(incremental?'read-index':'read-page'))throw new Error('CONNECT_SYNC_INVALID')
  let bytes:Buffer|null=null
  if(reply.state==='read-page'){if(reply.payload!==null){bytes=decodePayload(reply.payload);j.bytes+=bytes.length}else if(reply.hash!==known)throw new Error('CONNECT_SYNC_INVALID')}
  else if(reply.hashes===null){if(reply.hash!==known)throw new Error('CONNECT_SYNC_INVALID')}
  else{
   const hashes=reply.hashes;const rows=await j.cache.lookupRows(dataset,hashes,authorize);const missing:number[]=[];rows.forEach((row,i)=>{if(row===null)missing.push(i)})
   if(missing.length){const delta=await this.request(j,{version:1,kind:'read-delta',snapshot:j.token,dataset,index:j.index,hash:reply.hash,missing},authorize);if(delta.state!=='read-delta'||delta.dataset!==dataset||delta.index!==j.index||delta.hash!==reply.hash)throw new Error('CONNECT_SYNC_INVALID');const payload=decodePayload(delta.payload),fresh=decodeRows(dataset,payload);if(fresh.length!==missing.length)throw new Error('CONNECT_SYNC_INVALID');missing.forEach((position,i)=>{if(rowHash(dataset,fresh[i])!==hashes[position])throw new Error('CONNECT_HASH_INVALID');rows[position]=fresh[i]});j.bytes+=payload.length}
   if(rows.some(row=>row===null))throw new Error('CONNECT_SYNC_INVALID');bytes=encodeRows(rows as ConnectRow[])
  }
  const rows=decodeRows(dataset,await j.cache.stageSync(dataset,j.index,reply.hash,bytes,authorize));const last=rows[rows.length-1]?.[0];if((rows.length&&(!rows[0][0]||Buffer.compare(Buffer.from(rows[0][0]),Buffer.from(j.after))<=0))||(reply.next!==null&&(!last||reply.next!==last)))throw new Error('CONNECT_SYNC_CURSOR');j.pages++
  if(reply.next!==null){j.index++;j.after=reply.next;return this.status(j,'syncing')}
  j.counts[dataset]=j.index+1;j.datasetIndex++;j.index=0;j.after='';if(j.datasetIndex<j.datasets.length)return this.status(j,'syncing')
  const closed=await this.request(j,{version:1,kind:'read-close',snapshot:j.token},authorize);if(closed.state!=='read-closed')throw new Error('CONNECT_SYNC_INVALID');await j.cache.finishSync(j.capturedAt,j.datasets,j.counts,authorize);const result=this.status(j,'complete');this.job=null;j.channel.close();j.cache.close();return result
 }
 async step(peerId:string,authorize:()=>Promise<void>):Promise<ConnectSyncStatus>{const j=this.job;if(!j||j.peer.peerId!==peerId)throw new Error('CONNECT_SYNC_MISSING');const started=performance.now();let status:ConnectSyncStatus;do{status=await this.page(j,authorize);if(status.state==='complete')return status}while(performance.now()-started<200&&this.job===j);return status}
 async cancel(notify=true):Promise<void>{const j=this.job;this.job=null;if(!j)return;try{if(notify)await j.channel.request({version:1,kind:'read-close',snapshot:j.token}).catch(()=>undefined)}finally{j.channel.close();try{j.cache.discard()}finally{j.cache.close()}}}
 async purge(peer:Pick<TrustedPeerView,'peerId'|'pairedAt'>|undefined):Promise<void>{if(!peer)return;if(this.job?.peer.peerId===peer.peerId&&this.job.peer.pairedAt===peer.pairedAt)await this.cancel(false);const cache=await this.openCache(peer);try{cache.purge()}finally{cache.close()}}
}
