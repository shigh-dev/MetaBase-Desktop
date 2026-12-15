// src/main/modules/connect/connect.manifest.ts
import { createHash } from 'node:crypto'
import { CONNECT_PAGE_BYTES, CONNECT_PAGE_ROWS, isCursor, type ConnectRow } from '../../../shared/contracts/connect/connect.read'
import type { ConnectDataset } from '../../../shared/contracts/connect/connect.datasets'
import { datasetSpec } from './connect.datasets'
export function rowHash(dataset:ConnectDataset,row:ConnectRow):string{return createHash('sha256').update(JSON.stringify(['metabase-row-v1',dataset,row])).digest('hex')}
export function pageHash(dataset:ConnectDataset,index:number,bytes:Uint8Array):string{return createHash('sha256').update(JSON.stringify(['metabase-page-v1',dataset,index])).update(bytes).digest('hex')}
export function encodeRows(rows:ConnectRow[]):Buffer {const bytes=Buffer.from(JSON.stringify(rows));if(bytes.length>CONNECT_PAGE_BYTES)throw new Error('CONNECT_PAGE_LIMIT');return bytes}
export function decodeRows(dataset:ConnectDataset,bytes:Buffer):ConnectRow[]{
 if(bytes.length>CONNECT_PAGE_BYTES)throw new Error('CONNECT_PAGE_LIMIT')
 const rows:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));const width=datasetSpec(dataset).columns.length
 if(!Array.isArray(rows)||rows.length>CONNECT_PAGE_ROWS)throw new Error('CONNECT_PAGE_INVALID')
 let previous=''
 for(const row of rows){if(!Array.isArray(row)||row.length!==width||!row.every(v=>v===null||typeof v==='string')||!isCursor(row[0])||!row[0]||Buffer.compare(Buffer.from(row[0]),Buffer.from(previous))<=0)throw new Error('CONNECT_PAGE_INVALID');previous=row[0]}
 return rows as ConnectRow[]
}
export function decodePayload(payload:string):Buffer {const bytes=Buffer.from(payload,'base64');if(bytes.length>CONNECT_PAGE_BYTES||bytes.toString('base64')!==payload)throw new Error('CONNECT_PAGE_INVALID');return bytes}
