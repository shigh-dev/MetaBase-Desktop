// src/main/modules/connect/connect.snapshot.ts
import { randomBytes } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { mkdtemp,rm,readdir,lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { getDatabasePath } from '../../database/paths'
import { openBackupDb,type BackupDb } from '../backup/backup.sqlite'
import { checkBackupSpace } from '../backup/backup.local-paths'
import { datasetSpec,datasetScope } from './connect.datasets'
import { CONNECT_PAGE_BYTES,CONNECT_PAGE_ROWS,type ConnectReadRequest,type ConnectReadReply,type ConnectRow } from '../../../shared/contracts/connect/connect.read'
import type { ConnectDataset } from '../../../shared/contracts/connect/connect.datasets'
import { encodeRows,pageHash,decodeRows,rowHash } from './connect.manifest'
const IDLE=90_000,MAX_AGE=60*60_000
const q=(v:string)=>'"'+v.replaceAll('"','""')+'"'
function scalar(v:unknown):string|null {if(v===null)return null;if(typeof v==='string'||typeof v==='bigint')return String(v);if(typeof v==='number'&&Number.isFinite(v))return String(v);throw new Error('CONNECT_DATA_TYPE')}
interface Snapshot {peerId:string;relationshipId:string;token:string;datasets:ConnectDataset[];db:BackupDb;dir:string;capturedAt:number;started:number;used:number;pending?:{dataset:ConnectDataset;index:number;hash:string;rows:ConnectRow[]}}
export class ConnectSnapshots {
 private current:Snapshot|null=null
 private preparing:Promise<Snapshot>|null=null
 private handling:Promise<ConnectReadReply>|null=null
 private generation=0
 private timer:ReturnType<typeof setTimeout>|null=null
 constructor(private readonly root:string,private readonly tenantId:string){}
 private async closeCurrent():Promise<void>{if(this.timer){clearTimeout(this.timer);this.timer=null}const s=this.current;this.current=null;if(s){try{s.db.close()}finally{await rm(s.dir,{recursive:true,force:true})}}}
 static async cleanAbandoned(root:string):Promise<void>{for(const name of await readdir(root)){if(!/^snapshot-[A-Za-z0-9]{6}$/.test(name))continue;const path=join(root,name),info=await lstat(path);if(!info.isDirectory()||info.isSymbolicLink())throw new Error('CONNECT_SNAPSHOT_PATH');for(const child of await readdir(path)){if(!['local.db','local.db-wal','local.db-shm','local.db-journal'].includes(child))throw new Error('CONNECT_SNAPSHOT_PATH');const entry=await lstat(join(path,child));if(!entry.isFile()||entry.isSymbolicLink())throw new Error('CONNECT_SNAPSHOT_PATH')}await rm(path,{recursive:true,force:true})}}
 async stop():Promise<void>{this.generation++;const handling=this.handling;await handling?.catch(()=>undefined);await this.closeCurrent()}
 async revokePeer(peerId:string,relationshipId:string):Promise<void>{
  const s=this.current
  if(!s||s.peerId!==peerId||s.relationshipId!==relationshipId)return
  await this.handling?.catch(()=>undefined)
  if(this.current===s)await this.closeCurrent()
 }
 private schedule(s:Snapshot):void {if(this.timer)clearTimeout(this.timer);this.timer=setTimeout(()=>{if(this.current===s)void this.closeCurrent().catch(()=>undefined)},Math.max(1,Math.min(IDLE,MAX_AGE-(performance.now()-s.started))));this.timer.unref()}
 private async create(peerId:string,relationshipId:string,datasets:ConnectDataset[],authorize:()=>Promise<void>):Promise<Snapshot>{
 const generation=this.generation,started=performance.now();const sourcePath=getDatabasePath();await checkBackupSpace(sourcePath,this.root,this.root);await authorize();if(generation!==this.generation)throw new Error('CONNECT_CANCELLED')
 const dir=await mkdtemp(join(this.root,'snapshot-'));const path=join(dir,'local.db');let source:BackupDb|undefined;let snapshot:BackupDb|undefined
 try{source=openBackupDb(sourcePath,true);source.pragma('busy_timeout = 1000');await source.backup(path,{progress:()=>{if(generation!==this.generation||performance.now()-started>12_000)throw new Error('CONNECT_SNAPSHOT_TIMEOUT');return 256}});source.close();source=undefined;await authorize();if(generation!==this.generation)throw new Error('CONNECT_CANCELLED');snapshot=openBackupDb(path,true);snapshot.pragma('busy_timeout = 1000');const s={peerId,relationshipId,token:randomBytes(16).toString('hex'),datasets:[...datasets],db:snapshot,dir,capturedAt:Date.now(),started,used:performance.now()};this.current=s;this.schedule(s);return s
 }catch(e){source?.close();snapshot?.close();await rm(dir,{recursive:true,force:true});throw e}
 }
 async handle(peerId:string,relationshipId:string,request:ConnectReadRequest,datasets:ConnectDataset[],authorize:()=>Promise<void>):Promise<ConnectReadReply>{
 if(this.handling)throw new Error('CONNECT_BUSY');const generation=this.generation
 const guarded=async()=>{await authorize();if(generation!==this.generation)throw new Error('CONNECT_CANCELLED')}
 const pending=this.handleOne(peerId,relationshipId,request,datasets,guarded);this.handling=pending
 try{return await pending}finally{if(this.handling===pending)this.handling=null}
 }
 private async handleOne(peerId:string,relationshipId:string,request:ConnectReadRequest,datasets:ConnectDataset[],authorize:()=>Promise<void>):Promise<ConnectReadReply>{
 await authorize();if(!datasets.length)throw new Error('CONNECT_ACCESS_DENIED')
 if(request.kind==='read-open'){
  if(this.preparing)throw new Error('CONNECT_BUSY')
  if(this.current&&this.current.peerId!==peerId)throw new Error('CONNECT_BUSY')
  await this.closeCurrent();const pending=this.create(peerId,relationshipId,datasets,authorize);this.preparing=pending
  try{const s=await pending;return {version:1,state:'read-open',snapshot:s.token,datasets:[...s.datasets],capturedAt:s.capturedAt}}finally{if(this.preparing===pending)this.preparing=null}
 }
 const s=this.current;if(!s||s.peerId!==peerId||s.relationshipId!==relationshipId||s.token!==request.snapshot||performance.now()-s.started>=MAX_AGE||performance.now()-s.used>=IDLE||s.datasets.length!==datasets.length||s.datasets.some(d=>!datasets.includes(d)))throw new Error('CONNECT_SNAPSHOT_INVALID')
 if(request.kind==='read-close'){await this.closeCurrent();await authorize();return {version:1,state:'read-closed'}}
 if(!datasets.includes(request.dataset))throw new Error('CONNECT_ACCESS_DENIED')
 if(request.kind==='read-delta'){
  const pending=s.pending
  if(!pending||pending.dataset!==request.dataset||pending.index!==request.index||pending.hash!==request.hash||request.missing.some(i=>i>=pending.rows.length))throw new Error('CONNECT_SYNC_INVALID')
  const bytes=encodeRows(request.missing.map(i=>pending.rows[i]));await authorize();if(this.current!==s)throw new Error('CONNECT_SNAPSHOT_INVALID');s.used=performance.now();this.schedule(s)
  return {version:1,state:'read-delta',dataset:request.dataset,index:request.index,hash:request.hash,payload:bytes.toString('base64')}
 }
 s.pending=undefined
 const spec=datasetSpec(request.dataset);const sql=`SELECT ${spec.columns.map(q).join(',')} FROM ${q(spec.table)} WHERE ${datasetScope(spec)} AND id COLLATE BINARY > ? ORDER BY id COLLATE BINARY LIMIT ?`
 const rows:ConnectRow[]=[];let size=2;let more=false
 for(const item of s.db.prepare(sql).safeIntegers(true).raw(true).iterate(this.tenantId,request.after,CONNECT_PAGE_ROWS+1) as Iterable<unknown[]>){const row=item.map(scalar);const bytes=Buffer.byteLength(JSON.stringify(row))+(rows.length?1:0);if(rows.length>=CONNECT_PAGE_ROWS||size+bytes>CONNECT_PAGE_BYTES){if(!rows.length)throw new Error('CONNECT_ROW_LIMIT');more=true;break}rows.push(row);size+=bytes}
 const bytes=encodeRows(rows);decodeRows(request.dataset,bytes);const hash=pageHash(request.dataset,request.index,bytes);const next=more?rows[rows.length-1][0]:null
 if(more&&!next)throw new Error('CONNECT_CURSOR_INVALID')
 await authorize();if(this.current!==s)throw new Error('CONNECT_SNAPSHOT_INVALID');s.used=performance.now();this.schedule(s)
 if(request.kind==='read-index'){
  if(request.known!==hash)s.pending={dataset:request.dataset,index:request.index,hash,rows}
  return {version:1,state:'read-index',dataset:request.dataset,index:request.index,hash,next,hashes:request.known===hash?null:rows.map(row=>rowHash(request.dataset,row))}
 }
 return {version:1,state:'read-page',dataset:request.dataset,index:request.index,hash,next,payload:request.known===hash?null:bytes.toString('base64')}
 }
}
