// src/main/modules/connect/connect.cache.ts
import { CONNECT_CONSENT_POLICY } from '../../../shared/contracts/connect/connect.consent'
import { createHash,randomBytes } from 'node:crypto'
import { mkdir,lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { safeDirectory } from '../backup/backup.local-paths'
import { openBackupDb,type BackupDb } from '../backup/backup.sqlite'
import { cacheKey,sealCache,openCache } from './connect.cache-crypto'
import { pageHash,decodeRows,rowHash } from './connect.manifest'
import { CONNECT_BATCH_PAGES,type ConnectRow } from '../../../shared/contracts/connect/connect.read'
import { datasetSpec } from './connect.datasets'
import { isConnectDatasetList,type ConnectDataset } from '../../../shared/contracts/connect/connect.datasets'
import { CONNECT_CACHE_MS,type ConnectCacheInfo,type ConnectCachePage } from '../../../shared/contracts/connect/connect.sync'
import { connectRecord,exactKeys } from '../../../shared/contracts/connect/connect.protocol'
import { isDigest,isSnapshot } from '../../../shared/contracts/connect/connect.read'
interface Page {hash:string;body:Buffer}
interface StagePage {index:number;hash:string;bytes:Buffer|null}
interface StoredInfo extends ConnectCacheInfo {generation:string;counts:Partial<Record<ConnectDataset,number>>;rowCounts:Partial<Record<ConnectDataset,number>>;policy:string}
export class ConnectCache {
 private metadata:StoredInfo|null|undefined
 private stageGeneration:string|null=null
 private indexed:ConnectDataset|null=null
 private indexGeneration:string|null=null
 // Until the first change, remember only verified unchanged page counts.
 private deferred:Map<ConnectDataset,number>|null=null
 private deferredGeneration:string|null=null
 private constructor(private readonly db:BackupDb,private readonly key:Buffer,private readonly scope:string){}
 static async open(root:string,owner:string,peerId:string,pairedAt:number):Promise<ConnectCache>{
  const scope=createHash('sha256').update(JSON.stringify(['connect-cache-v1',owner,peerId,pairedAt])).digest('hex');const path=join(root,'cache-'+scope);await mkdir(path,{mode:0o700}).catch((e:NodeJS.ErrnoException)=>{if(e.code!=='EEXIST')throw e});await safeDirectory(path)
  const file=join(path,'records.db');for(const suffix of ['', '-journal','-wal','-shm']){const info=await lstat(file+suffix).catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return null;throw e});if(info&&(!info.isFile()||info.isSymbolicLink()))throw new Error('CONNECT_CACHE_PATH')}
  const key=await cacheKey(join(path,'key.dat'),scope);let db:BackupDb|undefined
  try{db=openBackupDb(file,false,false);db.pragma('busy_timeout = 1000');db.exec('CREATE TABLE IF NOT EXISTS page_live(dataset TEXT NOT NULL,idx INTEGER NOT NULL,hash TEXT NOT NULL,body BLOB NOT NULL,PRIMARY KEY(dataset,idx)); CREATE TABLE IF NOT EXISTS page_stage(dataset TEXT NOT NULL,idx INTEGER NOT NULL,hash TEXT NOT NULL,body BLOB NOT NULL,PRIMARY KEY(dataset,idx)); CREATE TABLE IF NOT EXISTS cache_meta(id INTEGER PRIMARY KEY CHECK(id=1),body BLOB NOT NULL);');return new ConnectCache(db,key,scope)}catch(e){db?.close();key.fill(0);throw e}
 }
 private aad(dataset:string,index:number,hash:string,generation=''):string{return JSON.stringify([this.scope,dataset,index,hash,generation])}
 private storedInfo():StoredInfo|null{
  // One authenticated metadata read per exclusive cache handle; expiry is still checked on each access.
  if(this.metadata===undefined){
   const row=this.db.prepare('SELECT body FROM cache_meta WHERE id=1').get() as {body:Buffer}|undefined
   if(!row){this.metadata=null;return null}
   const v:unknown=JSON.parse(openCache(this.key,this.aad('meta',0,''),row.body).toString())
   if(!connectRecord(v))throw new Error('CONNECT_CACHE_INVALID')
   // Previous projection caches cannot be interpreted or exported under the new consent policy.
   if(v.policy!==CONNECT_CONSENT_POLICY){this.metadata=null;return null}
   if(!exactKeys(v,['capturedAt','receivedAt','expiresAt','datasets','counts','generation','policy','rowCounts'])||!isConnectDatasetList(v.datasets)||typeof v.capturedAt!=='number'||typeof v.receivedAt!=='number'||typeof v.expiresAt!=='number'||![v.capturedAt,v.receivedAt,v.expiresAt].every(Number.isSafeInteger)||v.expiresAt!==v.receivedAt+CONNECT_CACHE_MS||!isSnapshot(v.generation)||!connectRecord(v.counts)||!exactKeys(v.counts,v.datasets)||!Object.values(v.counts).every(n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0)||!connectRecord(v.rowCounts)||!exactKeys(v.rowCounts,v.datasets)||!Object.values(v.rowCounts).every(n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0))throw new Error('CONNECT_CACHE_INVALID')
   this.metadata={capturedAt:v.capturedAt,receivedAt:v.receivedAt,expiresAt:v.expiresAt,datasets:[...v.datasets],generation:v.generation,counts:v.counts as Partial<Record<ConnectDataset,number>>,rowCounts:v.rowCounts as Partial<Record<ConnectDataset,number>>,policy:v.policy}
  }
  const v=this.metadata;if(!v||Date.now()<v.receivedAt||Date.now()>=v.expiresAt)return null
  return v
 }
 rowCount(dataset:ConnectDataset,revision:string):number|null{
  const v=this.storedInfo();return v?.generation===revision?v.rowCounts[dataset]??null:null
 }
 info():ConnectCacheInfo|null{const v=this.storedInfo();return v&&{capturedAt:v.capturedAt,receivedAt:v.receivedAt,expiresAt:v.expiresAt,datasets:[...v.datasets]}}
 workspaceSnapshot():{info:ConnectCacheInfo|null;revision:string|null}{const v=this.storedInfo();return v?{info:{capturedAt:v.capturedAt,receivedAt:v.receivedAt,expiresAt:v.expiresAt,datasets:[...v.datasets]},revision:v.generation}:{info:null,revision:null}}
 private get(dataset:ConnectDataset,index:number):Page|undefined{return this.db.prepare('SELECT hash,body FROM page_live WHERE dataset=? AND idx=?').get(dataset,index) as Page|undefined}
 knownBatch(dataset:ConnectDataset,index:number):(string|null)[]{
  const known:(string|null)[]=Array(CONNECT_BATCH_PAGES).fill(null),meta=this.storedInfo()
  if(!meta?.datasets.includes(dataset))return known
  // Fetch only hashes, never read encrypted page bodies just to build a manifest.
  const entries=this.db.prepare('SELECT idx,hash FROM page_live WHERE dataset=? AND idx>=? AND idx<?').all(dataset,index,index+CONNECT_BATCH_PAGES) as {idx:number;hash:string}[]
  for(const entry of entries){if(!isDigest(entry.hash))throw new Error('CONNECT_CACHE_INVALID');known[entry.idx-index]=entry.hash}
  return known
 }
 private verify(dataset:ConnectDataset,index:number,p:Page,generation:string):Buffer{if(!isDigest(p.hash))throw new Error('CONNECT_CACHE_INVALID');const plain=openCache(this.key,this.aad(dataset,index,p.hash,generation),p.body);if(pageHash(dataset,index,plain)!==p.hash)throw new Error('CONNECT_CACHE_INVALID');decodeRows(dataset,plain);return plain}
 hasDataset(dataset:ConnectDataset):boolean{return this.storedInfo()?.datasets.includes(dataset)??false}
 async lookupRows(dataset:ConnectDataset,hashes:readonly string[],authorize:()=>Promise<void>):Promise<(ConnectRow|null)[]>{
  const meta=this.storedInfo();if(!meta||!meta.datasets.includes(dataset))return hashes.map(()=>null)
  this.db.exec('CREATE TEMP TABLE IF NOT EXISTS connect_row_index(hash TEXT PRIMARY KEY,idx INTEGER NOT NULL,row_pos INTEGER NOT NULL) WITHOUT ROWID;')
  if(this.indexed!==dataset||this.indexGeneration!==meta.generation){
   this.indexed=null;this.indexGeneration=null;this.db.exec('DELETE FROM connect_row_index')
   const insert=this.db.prepare('INSERT INTO connect_row_index(hash,idx,row_pos) VALUES(?,?,?)')
   const count=meta.counts[dataset]??0
   for(let start=0;start<count;start+=CONNECT_BATCH_PAGES){
    await new Promise<void>(resolve=>setImmediate(resolve));await authorize()
    this.db.transaction(()=>{
     for(let i=start;i<Math.min(count,start+CONNECT_BATCH_PAGES);i++){
      const page=this.get(dataset,i);if(!page)throw new Error('CONNECT_CACHE_INVALID')
      const rows=decodeRows(dataset,this.verify(dataset,i,page,meta.generation))
      rows.forEach((row,offset)=>insert.run(rowHash(dataset,row),i,offset))
     }
    })()
   }
   this.indexed=dataset;this.indexGeneration=meta.generation
  }
  const find=this.db.prepare('SELECT idx,row_pos AS offset FROM connect_row_index WHERE hash=?')
  const result:(ConnectRow|null)[]=hashes.map(()=>null),groups=new Map<number,{position:number;offset:number}[]>()
  hashes.forEach((hash,position)=>{const entry=find.get(hash) as {idx:number;offset:number}|undefined;if(entry){const list=groups.get(entry.idx)??[];list.push({position,offset:entry.offset});groups.set(entry.idx,list)}})
  for(const [idx,items] of groups){const page=this.get(dataset,idx);if(!page)throw new Error('CONNECT_CACHE_INVALID');const rows=decodeRows(dataset,this.verify(dataset,idx,page,meta.generation));for(const {position,offset} of items){const row=rows[offset];if(!row||rowHash(dataset,row)!==hashes[position])throw new Error('CONNECT_CACHE_INVALID');result[position]=row}}
  return result
 }
 start():void{this.deferred=new Map();this.deferredGeneration=null;this.indexed=null;this.indexGeneration=null;this.db.exec('DELETE FROM page_stage');this.stageGeneration=randomBytes(16).toString('hex')}
 stage(dataset:ConnectDataset,index:number,hash:string,bytes:Buffer|null):Buffer{const generation=this.stageGeneration;if(!generation)throw new Error('CONNECT_STAGE_INVALID');if(bytes===null){const old=this.get(dataset,index),meta=this.storedInfo();if(!old||!meta||old.hash!==hash)throw new Error('CONNECT_CACHE_MISSING');bytes=this.verify(dataset,index,old,meta.generation)}else{if(pageHash(dataset,index,bytes)!==hash)throw new Error('CONNECT_HASH_INVALID');decodeRows(dataset,bytes)}const body=sealCache(this.key,this.aad(dataset,index,hash,generation),bytes);this.db.prepare('INSERT INTO page_stage(dataset,idx,hash,body) VALUES(?,?,?,?)').run(dataset,index,hash,body);return bytes}
 private async materializeDeferred(authorize:()=>Promise<void>):Promise<void>{
  const deferred=this.deferred;if(!deferred)return
  const generation=this.deferredGeneration
  this.deferred=null;this.deferredGeneration=null
  for(const [dataset,count] of deferred)for(let start=0;start<count;start+=CONNECT_BATCH_PAGES){
   await new Promise<void>(resolve=>setImmediate(resolve));await authorize()
   const meta=this.storedInfo()
   if(!meta||meta.generation!==generation)throw new Error('CONNECT_CACHE_INVALID')
   // One durable SQLite commit per group instead of one fsync per page.
   this.db.transaction(()=>{
    for(let i=start;i<Math.min(count,start+CONNECT_BATCH_PAGES);i++){
     const old=this.get(dataset,i);if(!old)throw new Error('CONNECT_CACHE_INVALID')
     this.stage(dataset,i,old.hash,null)
    }
   })()
  }
 }
 // Validate every old page before deferring writes; never publish partial data.
 async stageBatch(dataset:ConnectDataset,pages:readonly StagePage[],authorize:()=>Promise<void>):Promise<Buffer[]>{
  if(!this.stageGeneration||!pages.length||pages.length>CONNECT_BATCH_PAGES)throw new Error('CONNECT_STAGE_INVALID')
  await authorize()
  const result:Buffer[]=[]
  let offset=0
  if(this.deferred){
   const meta=this.storedInfo()
   while(offset<pages.length&&pages[offset].bytes===null){
    const {index,hash}=pages[offset],old=this.get(dataset,index)
    if(!meta||!old||old.hash!==hash||!meta.datasets.includes(dataset)||index>=(meta.counts[dataset]??0)||index!==(this.deferred.get(dataset)??0)||(this.deferredGeneration!==null&&this.deferredGeneration!==meta.generation))throw new Error('CONNECT_CACHE_INVALID')
    result.push(this.verify(dataset,index,old,meta.generation))
    this.deferredGeneration=meta.generation;this.deferred.set(dataset,index+1);offset++
   }
  }
  if(offset<pages.length){
   await this.materializeDeferred(authorize);await authorize()
   result.push(...this.db.transaction(()=>pages.slice(offset).map(p=>this.stage(dataset,p.index,p.hash,p.bytes)))())
  }
  await authorize()
  return result
 }
 async finishSync(capturedAt:number,datasets:ConnectDataset[],counts:Partial<Record<ConnectDataset,number>>,authorize:()=>Promise<void>,rowCounts:Partial<Record<ConnectDataset,number>>):Promise<void>{
  await authorize()
  const meta=this.storedInfo(),deferred=this.deferred
  if(!this.stageGeneration)throw new Error('CONNECT_STAGE_INVALID')
  if(meta&&deferred&&this.deferredGeneration===meta.generation&&meta.datasets.length===datasets.length&&deferred.size===datasets.length&&datasets.every(d=>meta.datasets.includes(d)&&meta.counts[d]===counts[d]&&meta.rowCounts[d]===rowCounts[d]&&deferred.get(d)===counts[d])){
   // Identical authenticated contents retain their encryption generation. Only renew metadata.
   const receivedAt=Date.now(),body=sealCache(this.key,this.aad('meta',0,''),Buffer.from(JSON.stringify({capturedAt,receivedAt,expiresAt:receivedAt+CONNECT_CACHE_MS,datasets,counts,rowCounts,policy:CONNECT_CONSENT_POLICY,generation:meta.generation})))
   this.db.transaction(()=>{const staged=this.db.prepare('SELECT COUNT(*) AS n FROM page_stage').get() as {n:number};if(staged.n!==0)throw new Error('CONNECT_CACHE_INVALID');this.db.prepare('INSERT OR REPLACE INTO cache_meta(id,body) VALUES(1,?)').run(body)})()
   this.metadata=undefined;this.stageGeneration=null;this.deferred=null;this.deferredGeneration=null;return
  }
  // A changed page or a deleted tail requires a fresh encryption generation.
  await this.materializeDeferred(authorize);await authorize();this.publish(capturedAt,datasets,counts,rowCounts)
 }
 publish(capturedAt:number,datasets:ConnectDataset[],counts:Partial<Record<ConnectDataset,number>>,rowCounts:Partial<Record<ConnectDataset,number>>):void{const generation=this.stageGeneration;if(!generation)throw new Error('CONNECT_STAGE_INVALID');const receivedAt=Date.now();const meta={capturedAt,receivedAt,expiresAt:receivedAt+CONNECT_CACHE_MS,datasets,counts,rowCounts,policy:CONNECT_CONSENT_POLICY,generation};const body=sealCache(this.key,this.aad('meta',0,''),Buffer.from(JSON.stringify(meta)));this.db.transaction(()=>{for(const dataset of datasets){const n=this.db.prepare('SELECT COUNT(*) AS n FROM page_stage WHERE dataset=?').get(dataset) as {n:number};if(n.n!==counts[dataset])throw new Error('CONNECT_CACHE_INCOMPLETE')}this.db.exec('ALTER TABLE page_live RENAME TO page_old; ALTER TABLE page_stage RENAME TO page_live; CREATE TABLE page_stage(dataset TEXT NOT NULL,idx INTEGER NOT NULL,hash TEXT NOT NULL,body BLOB NOT NULL,PRIMARY KEY(dataset,idx)); DROP TABLE page_old;');this.db.prepare('INSERT OR REPLACE INTO cache_meta(id,body) VALUES(1,?)').run(body)})();this.metadata=undefined;this.stageGeneration=null;this.deferred=null;this.deferredGeneration=null}
 discard():void{this.stageGeneration=null;this.deferred=null;this.deferredGeneration=null;this.db.exec('DELETE FROM page_stage')}
 purge():void{this.metadata=undefined;this.stageGeneration=null;this.deferred=null;this.deferredGeneration=null;this.db.transaction(()=>this.db.exec('DELETE FROM page_stage; DELETE FROM page_live; DELETE FROM cache_meta;'))()}
 read(dataset:ConnectDataset,index:number):ConnectCachePage{const info=this.storedInfo();if(!info||!info.datasets.includes(dataset))throw new Error('CONNECT_CACHE_UNAVAILABLE');const p=this.get(dataset,index);if(!p)throw new Error('CONNECT_CACHE_PAGE_MISSING');const rows=decodeRows(dataset,this.verify(dataset,index,p,info.generation));const count=info.counts[dataset];if(!count||index>=count)throw new Error('CONNECT_CACHE_INVALID');return {dataset,columns:[...datasetSpec(dataset).columns],rows,nextIndex:index+1<count?index+1:null,capturedAt:info.capturedAt}}
 close():void{try{this.db.close()}finally{this.key.fill(0)}}
}
