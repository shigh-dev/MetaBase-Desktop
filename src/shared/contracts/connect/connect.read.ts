// src/shared/contracts/connect/connect.read.ts
import { connectRecord, exactKeys } from './connect.protocol'
import { isConnectDataset, isConnectDatasetList, type ConnectDataset } from './connect.datasets'
export const CONNECT_PAGE_BYTES=48*1024
export const CONNECT_PAGE_ROWS=64
export type ConnectRow=(string|null)[]
export type ConnectReadRequest = {version:1;kind:'read-open'} | {version:1;kind:'read-close';snapshot:string} | {version:1;kind:'read-page';snapshot:string;dataset:ConnectDataset;after:string;index:number;known:string|null}
export type ConnectReadReply = {version:1;state:'read-open';snapshot:string;datasets:ConnectDataset[];capturedAt:number} | {version:1;state:'read-page';dataset:ConnectDataset;index:number;hash:string;next:string|null;payload:string|null} | {version:1;state:'read-closed'}
export const isDigest=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)
export const isSnapshot=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v)
export const isCursor=(v:unknown):v is string=>typeof v==='string'&&v.length<=128&&!/[\x00-\x1f\x7f]/.test(v)
export const isPageIndex=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
export function isConnectReadRequest(v:unknown):v is ConnectReadRequest {
 if(!connectRecord(v)||v.version!==1)return false
 if(v.kind==='read-open')return exactKeys(v,['version','kind'])
 if(v.kind==='read-close')return exactKeys(v,['version','kind','snapshot'])&&isSnapshot(v.snapshot)
 return v.kind==='read-page'&&exactKeys(v,['version','kind','snapshot','dataset','after','index','known'])&&isSnapshot(v.snapshot)&&isConnectDataset(v.dataset)&&isCursor(v.after)&&isPageIndex(v.index)&&(v.known===null||isDigest(v.known))
}
export function isConnectReadReply(v:unknown):v is ConnectReadReply {
 if(!connectRecord(v)||v.version!==1)return false
 if(v.state==='read-closed')return exactKeys(v,['version','state'])
 if(v.state==='read-open')return exactKeys(v,['version','state','snapshot','datasets','capturedAt'])&&isSnapshot(v.snapshot)&&isConnectDatasetList(v.datasets)&&v.datasets.length>0&&typeof v.capturedAt==='number'&&Number.isSafeInteger(v.capturedAt)&&v.capturedAt>0
 return v.state==='read-page'&&exactKeys(v,['version','state','dataset','index','hash','next','payload'])&&isConnectDataset(v.dataset)&&isPageIndex(v.index)&&isDigest(v.hash)&&(v.next===null||(isCursor(v.next)&&v.next.length>0))&&(v.payload===null||(typeof v.payload==='string'&&v.payload.length<=Math.ceil(CONNECT_PAGE_BYTES/3)*4&&/^[A-Za-z0-9+/]*={0,2}$/.test(v.payload)))
}
