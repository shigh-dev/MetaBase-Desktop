// src/main/modules/connect/connect.sync.ts
import { performance } from 'node:perf_hooks'
import type { TrustedPeerView } from '../../../shared/contracts/connect/connect.transport'
import type { ConnectDataset } from '../../../shared/contracts/connect/connect.datasets'
import type { ConnectSyncStatus } from '../../../shared/contracts/connect/connect.sync'
import { decodePayload,decodeRows } from './connect.manifest'
import { ConnectCache } from './connect.cache'
import type { ConnectTransport } from './connect.transport'
interface Job {peer:TrustedPeerView;cache:ConnectCache;token:string;datasets:ConnectDataset[];capturedAt:number;datasetIndex:number;index:number;after:string;pages:number;bytes:number;nextAt:number;counts:Partial<Record<ConnectDataset,number>>}
export class ConnectSync {
 private job:Job|null=null
 constructor(private readonly root:string,private readonly owner:string,private readonly transport:ConnectTransport){}
 async openCache(peer:TrustedPeerView):Promise<ConnectCache>{return ConnectCache.open(this.root,this.owner,peer.peerId,peer.pairedAt)}
 private status(j:Job,state:'syncing'|'complete'):ConnectSyncStatus{return {state,peerId:j.peer.peerId,dataset:j.datasets[j.datasetIndex]??null,pages:j.pages,transferredBytes:j.bytes,capturedAt:j.capturedAt}}
 async begin(peer:TrustedPeerView,authorize:()=>Promise<void>):Promise<ConnectSyncStatus>{if(this.job)throw new Error('CONNECT_SYNC_BUSY');const cache=await this.openCache(peer);try{await authorize();const reply=await this.transport.request(peer,{version:1,kind:'read-open'});await authorize();if(reply.state==='denied'){cache.purge();throw new Error('CONNECT_ACCESS_DENIED')}if(reply.state!=='read-open')throw new Error('CONNECT_SYNC_INVALID');const previous=cache.info();if(!previous||previous.datasets.some(d=>!reply.datasets.includes(d)))cache.purge();cache.start();const j:Job={peer,cache,token:reply.snapshot,datasets:[...reply.datasets],capturedAt:reply.capturedAt,datasetIndex:0,index:0,after:'',pages:0,bytes:0,nextAt:performance.now()+600,counts:{}};this.job=j;return this.status(j,'syncing')}catch(e){cache.close();throw e}}
 async step(peerId:string,authorize:()=>Promise<void>):Promise<ConnectSyncStatus>{const j=this.job;if(!j||j.peer.peerId!==peerId)throw new Error('CONNECT_SYNC_MISSING');if(performance.now()<j.nextAt)return this.status(j,'syncing');j.nextAt=performance.now()+600
 const dataset=j.datasets[j.datasetIndex];if(!dataset)throw new Error('CONNECT_SYNC_INVALID');await authorize();const known=j.cache.known(dataset,j.index);const reply=await this.transport.request(j.peer,{version:1,kind:'read-page',snapshot:j.token,dataset,after:j.after,index:j.index,known});await authorize();if(reply.state==='denied'){j.cache.purge();await this.cancel(false);throw new Error('CONNECT_ACCESS_DENIED')}if(reply.state!=='read-page'||reply.dataset!==dataset||reply.index!==j.index||(reply.payload===null&&reply.hash!==known))throw new Error('CONNECT_SYNC_INVALID')
 const bytes=reply.payload===null?null:decodePayload(reply.payload);const rows=decodeRows(dataset,j.cache.stage(dataset,j.index,reply.hash,bytes));const last=rows[rows.length-1]?.[0];if((rows.length&&(!rows[0][0]||Buffer.compare(Buffer.from(rows[0][0]),Buffer.from(j.after))<=0))||(reply.next!==null&&(!last||reply.next!==last)))throw new Error('CONNECT_SYNC_CURSOR');j.pages++;j.bytes+=bytes?.length??0
 if(reply.next!==null){j.index++;j.after=reply.next;return this.status(j,'syncing')}
 j.counts[dataset]=j.index+1;j.datasetIndex++;j.index=0;j.after='';if(j.datasetIndex<j.datasets.length)return this.status(j,'syncing')
 // A final authenticated close confirms the current permission before publishing.
 const closed=await this.transport.request(j.peer,{version:1,kind:'read-close',snapshot:j.token});await authorize();if(closed.state==='denied'){j.cache.purge();throw new Error('CONNECT_ACCESS_DENIED')}if(closed.state!=='read-closed')throw new Error('CONNECT_SYNC_INVALID');j.cache.publish(j.capturedAt,j.datasets,j.counts);const result=this.status(j,'complete');this.job=null;j.cache.close();return result
 }
 async cancel(notify=true):Promise<void>{const j=this.job;this.job=null;if(!j)return;try{j.cache.discard()}finally{j.cache.close()}if(notify)await this.transport.request(j.peer,{version:1,kind:'read-close',snapshot:j.token}).catch(()=>undefined)}
 async purge(peer:TrustedPeerView|undefined):Promise<void>{if(!peer)return;if(this.job?.peer.peerId===peer.peerId)await this.cancel(false);const cache=await this.openCache(peer);try{cache.purge()}finally{cache.close()}}
}
