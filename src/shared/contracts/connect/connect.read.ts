// src/shared/contracts/connect/connect.read.ts
import { isConnectConsentPolicy } from './connect.consent'
import { connectRecord, exactKeys } from './connect.protocol'
import { isConnectDataset, isConnectDatasetList, type ConnectDataset } from './connect.datasets'
export const CONNECT_PAGE_BYTES=48*1024
export const CONNECT_PAGE_ROWS=256
// Keep cache page layout stable; only aggregate pages on the network.
export const CONNECT_BATCH_PAGES=16
export type ConnectRow=(string|null)[]
type PageRequest={version:1;snapshot:string;dataset:ConnectDataset;after:string;index:number;known:string|null}
export type ConnectDeltaSelection={index:number;hash:string;missing:number[]}
export type ConnectReadRequest =
 | {version:1;kind:'read-open';requestId:string;policy?:string}
 | {version:1;kind:'read-close';snapshot:string}
 | (PageRequest & {kind:'read-page'|'read-index'})
 | ({version:1;kind:'read-delta';snapshot:string;dataset:ConnectDataset}&ConnectDeltaSelection)
 | {version:1;kind:'read-batch';snapshot:string;dataset:ConnectDataset;after:string;index:number;mode:'page'|'index';known:(string|null)[]}
 | {version:1;kind:'read-delta-batch';snapshot:string;dataset:ConnectDataset;index:number;selections:ConnectDeltaSelection[]}
type PageReply={version:1;dataset:ConnectDataset;index:number;hash:string;next:string|null}
export type ConnectPageReply=(PageReply & {state:'read-page';payload:string|null}) | (PageReply & {state:'read-index';hashes:string[]|null})
export type ConnectDeltaReply={version:1;state:'read-delta';dataset:ConnectDataset;index:number;hash:string;payload:string}
export type ConnectReadReply =
 | {version:1;state:'read-open';snapshot:string;datasets:ConnectDataset[];capturedAt:number;policy?:string;emptyDatasets?:ConnectDataset[]}
 | ConnectPageReply | ConnectDeltaReply
 | {version:1;state:'read-batch';dataset:ConnectDataset;index:number;pages:ConnectPageReply[]}
 | {version:1;state:'read-delta-batch';dataset:ConnectDataset;index:number;pages:ConnectDeltaReply[]}
 | {version:1;state:'read-closed'}
export const isDigest=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)
export const isSnapshot=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v)
export const isCursor=(v:unknown):v is string=>typeof v==='string'&&v.length<=128&&!/[\x00-\x1f\x7f]/.test(v)
export const isPageIndex=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const payload=(v:unknown):v is string=>typeof v==='string'&&v.length<=Math.ceil(CONNECT_PAGE_BYTES/3)*4&&/^[A-Za-z0-9+/]*={0,2}$/.test(v)
const indexes=(v:unknown):v is number[]=>Array.isArray(v)&&v.length<=CONNECT_PAGE_ROWS&&v.every((n,i)=>isPageIndex(n)&&n<CONNECT_PAGE_ROWS&&(i===0||n>v[i-1]))
const digestOrNull=(v:unknown):v is string|null=>v===null||isDigest(v)
const selection=(v:unknown):v is ConnectDeltaSelection=>connectRecord(v)&&exactKeys(v,['index','hash','missing'])&&isPageIndex(v.index)&&isDigest(v.hash)&&indexes(v.missing)&&v.missing.length>0
export function isConnectReadRequest(v:unknown):v is ConnectReadRequest {
 if(!connectRecord(v)||v.version!==1)return false
 if(v.kind==='read-open')return isSnapshot(v.requestId)&&(exactKeys(v,['version','kind','requestId'])||(exactKeys(v,['version','kind','requestId','policy'])&&isConnectConsentPolicy(v.policy)))
 if(v.kind==='read-close')return exactKeys(v,['version','kind','snapshot'])&&isSnapshot(v.snapshot)
 if(!isSnapshot(v.snapshot)||!isConnectDataset(v.dataset)||!isPageIndex(v.index))return false
 const index=v.index
 if(v.kind==='read-batch')return exactKeys(v,['version','kind','snapshot','dataset','after','index','mode','known'])&&isCursor(v.after)&&(v.mode==='page'||v.mode==='index')&&Array.isArray(v.known)&&v.known.length>0&&v.known.length<=CONNECT_BATCH_PAGES&&index<=Number.MAX_SAFE_INTEGER-v.known.length&&v.known.every(digestOrNull)
 if(v.kind==='read-delta-batch')return exactKeys(v,['version','kind','snapshot','dataset','index','selections'])&&Array.isArray(v.selections)&&v.selections.length>0&&v.selections.length<=CONNECT_BATCH_PAGES&&v.selections.every((item,i,all)=>selection(item)&&item.index>=index&&item.index-index<CONNECT_BATCH_PAGES&&(i===0||item.index>all[i-1].index))
 if(v.kind==='read-delta')return exactKeys(v,['version','kind','snapshot','dataset','index','hash','missing'])&&isDigest(v.hash)&&indexes(v.missing)&&v.missing.length>0
 return (v.kind==='read-page'||v.kind==='read-index')&&exactKeys(v,['version','kind','snapshot','dataset','after','index','known'])&&isCursor(v.after)&&digestOrNull(v.known)
}
function isPage(v:unknown):v is ConnectPageReply {
 if(!connectRecord(v)||v.version!==1||!isConnectDataset(v.dataset)||!isPageIndex(v.index)||!isDigest(v.hash))return false
 if(v.next!==null&&(!isCursor(v.next)||!v.next.length))return false
 if(v.state==='read-index')return exactKeys(v,['version','state','dataset','index','hash','next','hashes'])&&(v.hashes===null||(Array.isArray(v.hashes)&&v.hashes.length<=CONNECT_PAGE_ROWS&&v.hashes.every(isDigest)&&new Set(v.hashes).size===v.hashes.length))
 return v.state==='read-page'&&exactKeys(v,['version','state','dataset','index','hash','next','payload'])&&(v.payload===null||payload(v.payload))
}
function isDelta(v:unknown):v is ConnectDeltaReply{return connectRecord(v)&&v.version===1&&v.state==='read-delta'&&isConnectDataset(v.dataset)&&isPageIndex(v.index)&&isDigest(v.hash)&&exactKeys(v,['version','state','dataset','index','hash','payload'])&&payload(v.payload)}
export function isConnectReadReply(v:unknown):v is ConnectReadReply {
 if(!connectRecord(v)||v.version!==1)return false
 if(v.state==='read-closed')return exactKeys(v,['version','state'])
 if(v.state==='read-open'){
  if(!isSnapshot(v.snapshot)||!isConnectDatasetList(v.datasets)||!v.datasets.length||typeof v.capturedAt!=='number'||!Number.isSafeInteger(v.capturedAt)||v.capturedAt<=0)return false
  const datasets=v.datasets
  return exactKeys(v,['version','state','snapshot','datasets','capturedAt'])||(exactKeys(v,['version','state','snapshot','datasets','capturedAt','policy','emptyDatasets'])&&isConnectConsentPolicy(v.policy)&&isConnectDatasetList(v.emptyDatasets)&&v.emptyDatasets.every(d=>datasets.includes(d)))
 }
 if(v.state==='read-batch'||v.state==='read-delta-batch'){
  if(!exactKeys(v,['version','state','dataset','index','pages'])||!isConnectDataset(v.dataset)||!isPageIndex(v.index)||!Array.isArray(v.pages)||!v.pages.length||v.pages.length>CONNECT_BATCH_PAGES)return false
  const index=v.index
  return v.state==='read-batch'
   ?v.pages.every((p,i,all)=>isPage(p)&&p.dataset===v.dataset&&p.index===index+i&&(i===all.length-1||p.next!==null))
   :v.pages.every((p,i,all)=>isDelta(p)&&p.dataset===v.dataset&&p.index>=index&&p.index-index<CONNECT_BATCH_PAGES&&(i===0||p.index>all[i-1].index))
 }
 return isPage(v)||isDelta(v)
}
