// src/shared/contracts/connect/connect.export.ts
import { connectRecord,exactKeys,isConnectPeerId } from './connect.protocol'
import { isConnectDataset,type ConnectDataset } from './connect.datasets'
import { isPageIndex } from './connect.read'
export type ConnectExportFormat='csv'|'pdf'
export interface ConnectExportRequest {peerId:string;dataset:ConnectDataset;index:number;capturedAt:number;receivedAt:number;format:ConnectExportFormat;locale:'fa'|'ps'|'en';columns:string[]}
export interface ConnectExportResult {status:'saved'|'cancelled'}
export function isConnectExportRequest(v:unknown):v is ConnectExportRequest {
 return connectRecord(v)&&exactKeys(v,['peerId','dataset','index','capturedAt','receivedAt','format','locale','columns'])&&isConnectPeerId(v.peerId)&&isConnectDataset(v.dataset)&&isPageIndex(v.index)&&typeof v.capturedAt==='number'&&Number.isSafeInteger(v.capturedAt)&&v.capturedAt>0&&typeof v.receivedAt==='number'&&Number.isSafeInteger(v.receivedAt)&&v.receivedAt>0&&(v.format==='csv'||v.format==='pdf')&&(v.locale==='fa'||v.locale==='ps'||v.locale==='en')&&Array.isArray(v.columns)&&v.columns.length>0&&v.columns.length<=20&&v.columns.every(c=>typeof c==='string'&&/^[A-Za-z][A-Za-z0-9]{0,95}$/.test(c))&&new Set(v.columns).size===v.columns.length
}
