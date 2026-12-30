// src/main/modules/connect/connect.sync.ts
import { connectFailure } from './connect.audit'
import { isConnectDataDenial } from '../../../shared/contracts/connect/connect.cloud'
import type { TrustedPeerView } from '../../../shared/contracts/connect/connect.transport'
import type { ConnectDataset } from '../../../shared/contracts/connect/connect.datasets'
import type { ConnectSyncStatus } from '../../../shared/contracts/connect/connect.sync'
import type { ConnectReadRequest } from '../../../shared/contracts/connect/connect.read'
import { decodePayload,decodeRows,pageHash } from './connect.manifest'
import { CONNECT_CONSENT_POLICY } from '../../../shared/contracts/connect/connect.consent'
import { CONNECT_DATASETS } from '../../../shared/contracts/connect/connect.datasets'
import { ConnectCache } from './connect.cache'
import type { ConnectTransport,ConnectReadChannel } from './connect.transport'
interface Job {peer:TrustedPeerView;cache:ConnectCache;channel:ConnectReadChannel;token:string;datasets:ConnectDataset[];capturedAt:number;datasetIndex:number;index:number;after:string;pages:number;bytes:number;counts:Partial<Record<ConnectDataset,number>>;rowCounts:Partial<Record<ConnectDataset,number>>;empty:Set<ConnectDataset>}
export class ConnectSync {
 get busy(){return this.job!==null}
 private job:Job|null=null
 constructor(private readonly root:string,private readonly owner:string,private readonly transport:ConnectTransport){}
 async openCache(peer:Pick<TrustedPeerView,'peerId'|'pairedAt'>):Promise<ConnectCache>{return ConnectCache.open(this.root,this.owner,peer.peerId,peer.pairedAt)}
 private status(j:Job,state:'syncing'|'complete'):ConnectSyncStatus{return {state,peerId:j.peer.peerId,dataset:j.datasets[j.datasetIndex]??null,pages:j.pages,transferredBytes:j.bytes,capturedAt:j.capturedAt}}
 async begin(peer:TrustedPeerView,authorize:()=>Promise<void>):Promise<ConnectSyncStatus>{
  if(this.job)throw new Error('CONNECT_SYNC_BUSY');if(!peer.requestId)throw new Error('CONNECT_RELATIONSHIP_INVALID');const cache=await this.openCache(peer);let channel:ConnectReadChannel|undefined,openedToken:string|undefined
  try{await authorize();channel=await this.transport.openRead(peer);await authorize();const reply=await channel.request({version:1,kind:'read-open',requestId:peer.requestId,policy:CONNECT_CONSENT_POLICY});await authorize();if(reply.state==='denied')throw new Error('CONNECT_ACCESS_DENIED');if(reply.state!=='read-open')throw new Error('CONNECT_SYNC_INVALID');openedToken=reply.snapshot;if(reply.policy!==CONNECT_CONSENT_POLICY||!reply.emptyDatasets||reply.datasets.length!==CONNECT_DATASETS.length||!CONNECT_DATASETS.every(d=>reply.datasets.includes(d)))throw new Error('CONNECT_POLICY_MISMATCH');const previous=cache.info();if(previous?.datasets.some(d=>!reply.datasets.includes(d)))cache.purge();cache.start();const j:Job={peer,cache,channel,token:reply.snapshot,datasets:[...reply.datasets],capturedAt:reply.capturedAt,datasetIndex:0,index:0,after:'',pages:0,bytes:0,counts:{},rowCounts:{},empty:new Set(reply.emptyDatasets)};this.job=j;return this.status(j,'syncing')
  }catch(e){if(e instanceof Error&&isConnectDataDenial(e.message)){try{cache.purge()}catch(cleanup){connectFailure('cache-purge',cleanup)}}if(channel&&openedToken)await channel.request({version:1,kind:'read-close',snapshot:openedToken}).catch(()=>undefined);channel?.close();cache.close();throw e}
 }
 private async request(j:Job,request:ConnectReadRequest,authorize:()=>Promise<void>){try{await authorize();const reply=await j.channel.request(request);await authorize();if(this.job!==j)throw new Error('CONNECT_CANCELLED');if(reply.state==='denied')throw new Error('CONNECT_ACCESS_DENIED');return reply}catch(e){if(e instanceof Error&&isConnectDataDenial(e.message)){try{j.cache.purge()}catch(cleanup){connectFailure('cache-purge',cleanup)}}throw e}}
 async step(peerId:string,authorize:()=>Promise<void>):Promise<ConnectSyncStatus>{
  const j=this.job;if(!j||j.peer.peerId!==peerId)throw new Error('CONNECT_SYNC_MISSING')
  // Empty datasets are declared by the authenticated, immutable remote snapshot.
  // Keep a canonical empty page so existing list/report consumers remain compatible.
  while(j.datasetIndex<j.datasets.length&&j.empty.has(j.datasets[j.datasetIndex])){
   const dataset=j.datasets[j.datasetIndex],bytes=Buffer.from('[]'),hash=pageHash(dataset,0,bytes)
   const known=j.cache.knownBatch(dataset,0)[0]
   await j.cache.stageBatch(dataset,[{index:0,hash,bytes:known===hash?null:bytes}],authorize)
   j.counts[dataset]=1;j.rowCounts[dataset]=0;j.pages++;j.datasetIndex++
  }
  if(j.datasetIndex>=j.datasets.length)return this.finish(j,authorize)
  const dataset=j.datasets[j.datasetIndex],known=j.cache.knownBatch(dataset,j.index)
  // Page hashes avoid the extra row-index round trip and whole-dataset decryption.
  // Only new or changed pages are transferred and bulk replies are compressed.
  const reply=await this.request(j,{version:1,kind:'read-batch',snapshot:j.token,dataset,after:j.after,index:j.index,mode:'page',known},authorize)
  if(reply.state!=='read-batch'||reply.dataset!==dataset||reply.index!==j.index||!reply.pages.length||reply.pages.length>known.length)throw new Error('CONNECT_SYNC_INVALID')
  const stages:{index:number;hash:string;bytes:Buffer|null}[]=[]
  let received=0
  for(const [i,p] of reply.pages.entries()){
   if(p.state!=='read-page'||p.dataset!==dataset||p.index!==j.index+i||(i<reply.pages.length-1&&p.next===null))throw new Error('CONNECT_SYNC_INVALID')
   const bytes=p.payload===null?null:decodePayload(p.payload)
   if(bytes===null&&p.hash!==known[i])throw new Error('CONNECT_SYNC_INVALID')
   if(bytes)received+=bytes.length
   stages.push({index:p.index,hash:p.hash,bytes})
  }
  const staged=await j.cache.stageBatch(dataset,stages,authorize)
  let after=j.after,rowsSeen=0
  for(const [i,p] of reply.pages.entries()){
   const rows=decodeRows(dataset,staged[i]),last=rows[rows.length-1]?.[0]
   if((rows.length&&(!rows[0][0]||Buffer.compare(Buffer.from(rows[0][0]),Buffer.from(after))<=0))||(p.next!==null&&(!last||p.next!==last)))throw new Error('CONNECT_SYNC_CURSOR')
   rowsSeen+=rows.length;if(last)after=last
  }
  j.rowCounts[dataset]=(j.rowCounts[dataset]??0)+rowsSeen
  j.bytes+=received;j.pages+=reply.pages.length;j.index+=reply.pages.length;j.after=after
  if(reply.pages[reply.pages.length-1].next!==null)return this.status(j,'syncing')
  j.counts[dataset]=j.index;j.datasetIndex++;j.index=0;j.after=''
  return j.datasetIndex<j.datasets.length?this.status(j,'syncing'):this.finish(j,authorize)
 }
 private async finish(j:Job,authorize:()=>Promise<void>):Promise<ConnectSyncStatus>{
  const closed=await this.request(j,{version:1,kind:'read-close',snapshot:j.token},authorize)
  if(closed.state!=='read-closed')throw new Error('CONNECT_SYNC_INVALID')
  await j.cache.finishSync(j.capturedAt,j.datasets,j.counts,authorize,j.rowCounts)
  const result=this.status(j,'complete');this.job=null;j.channel.close();j.cache.close();return result
 }
 async cancel(notify=true):Promise<void>{const j=this.job;this.job=null;if(!j)return;try{if(notify)await j.channel.request({version:1,kind:'read-close',snapshot:j.token}).catch(()=>undefined)}finally{j.channel.close();try{j.cache.discard()}finally{j.cache.close()}}}
 async purge(peer:Pick<TrustedPeerView,'peerId'|'pairedAt'>|undefined):Promise<void>{if(!peer)return;if(this.job?.peer.peerId===peer.peerId&&this.job.peer.pairedAt===peer.pairedAt)await this.cancel(false);const cache=await this.openCache(peer);try{cache.purge()}finally{cache.close()}}
}
