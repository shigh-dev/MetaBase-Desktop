// src/shared/contracts/connect/connect.read.ts
import { connectRecord, exactKeys } from './connect.protocol'
import { isConnectDataset, isConnectDatasetList, type ConnectDataset } from './connect.datasets'
export const CONNECT_PAGE_BYTES=48*1024
export const CONNECT_PAGE_ROWS=256
export type ConnectRow=(string|null)[]
type PageRequest={version:1;snapshot:string;dataset:ConnectDataset;after:string;index:number;known:string|null}
export type ConnectReadRequest = {version:1;kind:'read-open';requestId:string} | {version:1;kind:'read-close';snapshot:string} | (PageRequest & {kind:'read-page'|'read-index'}) | {version:1;kind:'read-delta';snapshot:string;dataset:ConnectDataset;index:number;hash:string;missing:number[]}
type PageReply={version:1;dataset:ConnectDataset;index:number;hash:string;next:string|null}
export type ConnectReadReply = {version:1;state:'read-open';snapshot:string;datasets:ConnectDataset[];capturedAt:number} | (PageReply & {state:'read-page';payload:string|null}) | (PageReply & {state:'read-index';hashes:string[]|null}) | {version:1;state:'read-delta';dataset:ConnectDataset;index:number;hash:string;payload:string} | {version:1;state:'read-closed'}
export const isDigest=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)
export const isSnapshot=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v)
export const isCursor=(v:unknown):v is string=>typeof v==='string'&&v.length<=128&&!/[\x00-\x1f\x7f]/.test(v)
export const isPageIndex=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const payload=(v:unknown):v is string=>typeof v==='string'&&v.length<=Math.ceil(CONNECT_PAGE_BYTES/3)*4&&/^[A-Za-z0-9+/]*={0,2}$/.test(v)
const indexes=(v:unknown):v is number[]=>Array.isArray(v)&&v.length<=CONNECT_PAGE_ROWS&&v.every((n,i)=>isPageIndex(n)&&n<CONNECT_PAGE_ROWS&&(i===0||n>v[i-1]))
export function isConnectReadRequest(v:unknown):v is ConnectReadRequest {
 if(!connectRecord(v)||v.version!==1)return false
 if(v.kind==='read-open')return exactKeys(v,['version','kind','requestId'])&&isSnapshot(v.requestId)
 if(v.kind==='read-close')return exactKeys(v,['version','kind','snapshot'])&&isSnapshot(v.snapshot)
 if(!isSnapshot(v.snapshot)||!isConnectDataset(v.dataset)||!isPageIndex(v.index))return false
 if(v.kind==='read-delta')return exactKeys(v,['version','kind','snapshot','dataset','index','hash','missing'])&&isDigest(v.hash)&&indexes(v.missing)
 return (v.kind==='read-page'||v.kind==='read-index')&&exactKeys(v,['version','kind','snapshot','dataset','after','index','known'])&&isCursor(v.after)&&(v.known===null||isDigest(v.known))
}
export function isConnectReadReply(v:unknown):v is ConnectReadReply {
 if(!connectRecord(v)||v.version!==1)return false
 if(v.state==='read-closed')return exactKeys(v,['version','state'])
 if(v.state==='read-open')return exactKeys(v,['version','state','snapshot','datasets','capturedAt'])&&isSnapshot(v.snapshot)&&isConnectDatasetList(v.datasets)&&v.datasets.length>0&&typeof v.capturedAt==='number'&&Number.isSafeInteger(v.capturedAt)&&v.capturedAt>0
 if(!isConnectDataset(v.dataset)||!isPageIndex(v.index)||!isDigest(v.hash))return false
 if(v.state==='read-delta')return exactKeys(v,['version','state','dataset','index','hash','payload'])&&payload(v.payload)
 if(v.next!==null&&(!isCursor(v.next)||!v.next.length))return false
 if(v.state==='read-index')return exactKeys(v,['version','state','dataset','index','hash','next','hashes'])&&(v.hashes===null||(Array.isArray(v.hashes)&&v.hashes.length<=CONNECT_PAGE_ROWS&&v.hashes.every(isDigest)&&new Set(v.hashes).size===v.hashes.length))
 return v.state==='read-page'&&exactKeys(v,['version','state','dataset','index','hash','next','payload'])&&(v.payload===null||payload(v.payload))
}
