// src/main/modules/connect/connect.snapshot.ts
import {maintenance} from '../../platform/lifecycle/maintenance.gate'
import { randomBytes } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { mkdtemp,rm,readdir,lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { getDatabasePath } from '../../database/paths'
import { openBackupDb,type BackupDb } from '../backup/backup.sqlite'
import { checkBackupSpace } from '../backup/backup.local-paths'
import { CONNECT_CONSENT_POLICY } from '../../../shared/contracts/connect/connect.consent'
import { datasetSpec,datasetScope } from './connect.datasets'
import { CONNECT_PAGE_BYTES,CONNECT_PAGE_ROWS,type ConnectReadRequest,type ConnectReadReply,type ConnectRow,type ConnectPageReply,type ConnectDeltaReply,type ConnectDeltaSelection } from '../../../shared/contracts/connect/connect.read'
import type { ConnectDataset } from '../../../shared/contracts/connect/connect.datasets'
import { encodeRows,pageHash,decodeRows,rowHash } from './connect.manifest'
const IDLE=5*60_000, BACKUP_TIMEOUT=55_000
const q=(v:string)=>'"'+v.replaceAll('"','""')+'"'
function scalar(v:unknown):string|null {if(v===null)return null;if(typeof v==='string'||typeof v==='bigint')return String(v);if(typeof v==='number'&&Number.isFinite(v))return String(v);throw new Error('CONNECT_DATA_TYPE')}
interface Snapshot {peerId:string;relationshipId:string;token:string;datasets:ConnectDataset[];emptyDatasets:ConnectDataset[];db:BackupDb;dir:string;capturedAt:number;used:number;pending:Map<number,{dataset:ConnectDataset;hash:string;rows:ConnectRow[]}>;batchStart:number}
export class ConnectSnapshots {
 get busy(){return !!(this.current||this.preparing||this.handling)}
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
 private schedule(s:Snapshot):void {
  if(this.timer)clearTimeout(this.timer)
  this.timer=setTimeout(()=>{
   if(this.current!==s)return
   if(this.handling){this.schedule(s);return}
   void this.closeCurrent().catch(()=>undefined)
  },IDLE);this.timer.unref()
 }
 private async create(peerId:string,relationshipId:string,datasets:ConnectDataset[],authorize:()=>Promise<void>):Promise<Snapshot>{
 const generation=this.generation,started=performance.now();const sourcePath=getDatabasePath();await checkBackupSpace(sourcePath,this.root,this.root);await authorize();if(generation!==this.generation)throw new Error('CONNECT_CANCELLED')
 const dir=await mkdtemp(join(this.root,'snapshot-'));const path=join(dir,'local.db');let source:BackupDb|undefined;let snapshot:BackupDb|undefined
 try{source=openBackupDb(sourcePath,true);source.pragma('busy_timeout = 1000');await source.backup(path,{progress:()=>{if(generation!==this.generation||performance.now()-started>BACKUP_TIMEOUT)throw new Error('CONNECT_SNAPSHOT_TIMEOUT');return 2048}});source.close();source=undefined;await authorize();if(generation!==this.generation)throw new Error('CONNECT_CANCELLED');snapshot=openBackupDb(path,true);snapshot.pragma('busy_timeout = 1000');const emptyDatasets:ConnectDataset[]=[]
 for(const dataset of datasets){
  const spec=datasetSpec(dataset)
  try{
   // Qualified identifiers prevent SQLite from treating an unknown quoted column as a string.
   const sql=`SELECT ${spec.columns.map(v=>'src.'+q(v)).join(',')} FROM ${q(spec.table)} AS src WHERE ${datasetScope(spec)} LIMIT 1`
   snapshot.prepare(sql) // Validate all selected columns without retrieving user data.
   if(snapshot.prepare(`SELECT 1 FROM ${q(spec.table)} AS src WHERE ${datasetScope(spec)} LIMIT 1`).get(this.tenantId)===undefined)emptyDatasets.push(dataset)
  }catch(error){if(error instanceof Error&&(error as NodeJS.ErrnoException).code==='SQLITE_ERROR'){console.warn('[MetaBase Connect]',{stage:'snapshot-schema',dataset,code:'CONNECT_DATA_SCHEMA_MISMATCH'});throw new Error('CONNECT_DATA_SCHEMA_MISMATCH')}throw error}
 }
 await authorize();if(generation!==this.generation)throw new Error('CONNECT_CANCELLED')
 const s={peerId,relationshipId,token:randomBytes(16).toString('hex'),datasets:[...datasets],emptyDatasets,db:snapshot,dir,capturedAt:Date.now(),used:performance.now(),pending:new Map<number,{dataset:ConnectDataset;hash:string;rows:ConnectRow[]}>(),batchStart:0};this.current=s;this.schedule(s);return s
 }catch(e){source?.close();snapshot?.close();await rm(dir,{recursive:true,force:true});throw e}
 }
 async handle(peerId:string,relationshipId:string,request:ConnectReadRequest,datasets:ConnectDataset[],authorize:()=>Promise<void>):Promise<ConnectReadReply>{
 if(maintenance()||this.handling)throw new Error('CONNECT_BUSY');const generation=this.generation
 const guarded=async()=>{await authorize();if(generation!==this.generation)throw new Error('CONNECT_CANCELLED')}
 const pending=this.handleOne(peerId,relationshipId,request,datasets,guarded);this.handling=pending
 try{return await pending}catch(error){
  if(error instanceof Error&&(error as NodeJS.ErrnoException).code==='SQLITE_ERROR'&&/no such (?:table|column)|has no column/i.test(error.message))throw new Error('CONNECT_DATA_SCHEMA_MISMATCH')
  throw error
 }finally{if(this.handling===pending)this.handling=null}
 }
 private async handleOne(peerId:string,relationshipId:string,request:ConnectReadRequest,datasets:ConnectDataset[],authorize:()=>Promise<void>):Promise<ConnectReadReply>{
 await authorize();if(!datasets.length)throw new Error('CONNECT_ACCESS_DENIED')
 if(request.kind==='read-open'){
  if(request.policy!==CONNECT_CONSENT_POLICY)throw new Error('CONNECT_POLICY_MISMATCH')
  if(this.preparing)throw new Error('CONNECT_BUSY')
  if(this.current&&this.current.peerId!==peerId)throw new Error('CONNECT_BUSY')
  await this.closeCurrent();const pending=this.create(peerId,relationshipId,datasets,authorize);this.preparing=pending
  try{const s=await pending;return {version:1,state:'read-open',snapshot:s.token,datasets:[...s.datasets],capturedAt:s.capturedAt,policy:CONNECT_CONSENT_POLICY,emptyDatasets:[...s.emptyDatasets]}}finally{if(this.preparing===pending)this.preparing=null}
 }
 const s=this.current;if(!s||s.peerId!==peerId||s.relationshipId!==relationshipId||s.token!==request.snapshot||performance.now()-s.used>=IDLE||s.datasets.length!==datasets.length||s.datasets.some(d=>!datasets.includes(d)))throw new Error('CONNECT_SNAPSHOT_INVALID')
 if(request.kind==='read-close'){await this.closeCurrent();await authorize();return {version:1,state:'read-closed'}}
 if(!datasets.includes(request.dataset))throw new Error('CONNECT_DATASET_DENIED')
 // The active snapshot has no total-duration deadline. Idle sessions still expire.
 s.used=performance.now();this.schedule(s)
 if(request.kind==='read-delta'||request.kind==='read-delta-batch'){
  if(request.kind==='read-delta-batch'&&request.index!==s.batchStart)throw new Error('CONNECT_SYNC_INVALID')
  const selections=request.kind==='read-delta'?[request]:request.selections
  const pages:ConnectDeltaReply[]=selections.map(selection=>this.delta(s,request.dataset,selection))
  await authorize();if(this.current!==s)throw new Error('CONNECT_SNAPSHOT_INVALID');s.used=performance.now();this.schedule(s)
  return request.kind==='read-delta'?pages[0]:{version:1,state:'read-delta-batch',dataset:request.dataset,index:request.index,pages}
 }
 s.pending.clear();s.batchStart=request.index
 const spec=datasetSpec(request.dataset);const sql=`SELECT ${spec.columns.map(v=>'src.'+q(v)).join(',')} FROM ${q(spec.table)} AS src WHERE ${datasetScope(spec)} AND id COLLATE BINARY > ? ORDER BY id COLLATE BINARY LIMIT ?`
 const statement=s.db.prepare(sql).safeIntegers(true).raw(true)
 const known=request.kind==='read-batch'?request.known:[request.known]
 const mode=request.kind==='read-batch'?request.mode:request.kind==='read-index'?'index':'page'
 const pages:ConnectPageReply[]=[]
 let after=request.after
 for(let i=0;i<known.length;i++){
  // Yield between bounded groups, keeping session/revocation checks responsive.
  if(i>0&&i%4===0){await new Promise<void>(resolve=>setImmediate(resolve));await authorize()}
  const index=request.index+i,rows:ConnectRow[]=[];let size=2,more=false
  for(const item of statement.iterate(this.tenantId,after,CONNECT_PAGE_ROWS+1) as Iterable<unknown[]>){
   const row=item.map(scalar),length=Buffer.byteLength(JSON.stringify(row))+(rows.length?1:0)
   if(rows.length>=CONNECT_PAGE_ROWS||size+length>CONNECT_PAGE_BYTES){if(!rows.length)throw new Error('CONNECT_ROW_LIMIT');more=true;break}
   rows.push(row);size+=length
  }
  const bytes=encodeRows(rows);decodeRows(request.dataset,bytes);const hash=pageHash(request.dataset,index,bytes),next=more?rows[rows.length-1][0]:null
  if(more&&!next)throw new Error('CONNECT_CURSOR_INVALID')
  if(mode==='index'){
   if(known[i]!==hash)s.pending.set(index,{dataset:request.dataset,hash,rows})
   pages.push({version:1,state:'read-index',dataset:request.dataset,index,hash,next,hashes:known[i]===hash?null:rows.map(row=>rowHash(request.dataset,row))})
  }else pages.push({version:1,state:'read-page',dataset:request.dataset,index,hash,next,payload:known[i]===hash?null:bytes.toString('base64')})
  if(next===null)break
  after=next
 }
 await authorize();if(this.current!==s)throw new Error('CONNECT_SNAPSHOT_INVALID');s.used=performance.now();this.schedule(s)
 return request.kind==='read-batch'?{version:1,state:'read-batch',dataset:request.dataset,index:request.index,pages}:pages[0]
 }
 private delta(s:Snapshot,dataset:ConnectDataset,selection:ConnectDeltaSelection):ConnectDeltaReply{
  const pending=s.pending.get(selection.index)
  if(!pending||pending.dataset!==dataset||pending.hash!==selection.hash||selection.missing.some(i=>i>=pending.rows.length))throw new Error('CONNECT_SYNC_INVALID')
  const bytes=encodeRows(selection.missing.map(i=>pending.rows[i]))
  return {version:1,state:'read-delta',dataset,index:selection.index,hash:selection.hash,payload:bytes.toString('base64')}
 }
}
