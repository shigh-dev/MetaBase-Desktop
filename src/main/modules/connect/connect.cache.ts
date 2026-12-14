// src/main/modules/connect/connect.cache.ts
import { createHash,randomBytes } from 'node:crypto'
import { mkdir,lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { safeDirectory } from '../backup/backup.local-paths'
import { openBackupDb,type BackupDb } from '../backup/backup.sqlite'
import { cacheKey,sealCache,openCache } from './connect.cache-crypto'
import { pageHash,decodeRows } from './connect.manifest'
import { datasetSpec } from './connect.datasets'
import { isConnectDatasetList,type ConnectDataset } from '../../../shared/contracts/connect/connect.datasets'
import { CONNECT_CACHE_MS,type ConnectCacheInfo,type ConnectCachePage } from '../../../shared/contracts/connect/connect.sync'
import { connectRecord,exactKeys } from '../../../shared/contracts/connect/connect.protocol'
import { isDigest,isSnapshot } from '../../../shared/contracts/connect/connect.read'
interface Page {hash:string;body:Buffer}
interface StoredInfo extends ConnectCacheInfo {generation:string;counts:Partial<Record<ConnectDataset,number>>}
export class ConnectCache {
 private stageGeneration:string|null=null
 private constructor(private readonly db:BackupDb,private readonly key:Buffer,private readonly scope:string){}
 static async open(root:string,owner:string,peerId:string,pairedAt:number):Promise<ConnectCache>{
  const scope=createHash('sha256').update(JSON.stringify(['connect-cache-v1',owner,peerId,pairedAt])).digest('hex');const path=join(root,'cache-'+scope);await mkdir(path,{mode:0o700}).catch((e:NodeJS.ErrnoException)=>{if(e.code!=='EEXIST')throw e});await safeDirectory(path)
  const file=join(path,'records.db');for(const suffix of ['', '-journal','-wal','-shm']){const info=await lstat(file+suffix).catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return null;throw e});if(info&&(!info.isFile()||info.isSymbolicLink()))throw new Error('CONNECT_CACHE_PATH')}
  const key=await cacheKey(join(path,'key.dat'),scope);let db:BackupDb|undefined
  try{db=openBackupDb(file,false,false);db.pragma('busy_timeout = 1000');db.exec('CREATE TABLE IF NOT EXISTS page_live(dataset TEXT NOT NULL,idx INTEGER NOT NULL,hash TEXT NOT NULL,body BLOB NOT NULL,PRIMARY KEY(dataset,idx)); CREATE TABLE IF NOT EXISTS page_stage(dataset TEXT NOT NULL,idx INTEGER NOT NULL,hash TEXT NOT NULL,body BLOB NOT NULL,PRIMARY KEY(dataset,idx)); CREATE TABLE IF NOT EXISTS cache_meta(id INTEGER PRIMARY KEY CHECK(id=1),body BLOB NOT NULL);');return new ConnectCache(db,key,scope)}catch(e){db?.close();key.fill(0);throw e}
 }
 private aad(dataset:string,index:number,hash:string,generation=''):string{return JSON.stringify([this.scope,dataset,index,hash,generation])}
 private storedInfo():StoredInfo|null{const row=this.db.prepare('SELECT body FROM cache_meta WHERE id=1').get() as {body:Buffer}|undefined;if(!row)return null;const v:unknown=JSON.parse(openCache(this.key,this.aad('meta',0,''),row.body).toString());if(!connectRecord(v)||!exactKeys(v,['capturedAt','receivedAt','expiresAt','datasets','counts','generation'])||!isConnectDatasetList(v.datasets)||typeof v.capturedAt!=='number'||typeof v.receivedAt!=='number'||typeof v.expiresAt!=='number'||![v.capturedAt,v.receivedAt,v.expiresAt].every(Number.isSafeInteger)||v.expiresAt!==v.receivedAt+CONNECT_CACHE_MS||!isSnapshot(v.generation)||!connectRecord(v.counts)||!exactKeys(v.counts,v.datasets)||!Object.values(v.counts).every(n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0))throw new Error('CONNECT_CACHE_INVALID');if(Date.now()<v.receivedAt||Date.now()>=v.expiresAt)return null;return {capturedAt:v.capturedAt,receivedAt:v.receivedAt,expiresAt:v.expiresAt,datasets:[...v.datasets],generation:v.generation,counts:v.counts as Partial<Record<ConnectDataset,number>>}}
 info():ConnectCacheInfo|null{const v=this.storedInfo();return v&&{capturedAt:v.capturedAt,receivedAt:v.receivedAt,expiresAt:v.expiresAt,datasets:[...v.datasets]}}
 private get(dataset:ConnectDataset,index:number):Page|undefined{return this.db.prepare('SELECT hash,body FROM page_live WHERE dataset=? AND idx=?').get(dataset,index) as Page|undefined}
 known(dataset:ConnectDataset,index:number):string|null{if(!this.storedInfo())return null;const p=this.get(dataset,index);return p&&isDigest(p.hash)?p.hash:null}
 private verify(dataset:ConnectDataset,index:number,p:Page,generation:string):Buffer{if(!isDigest(p.hash))throw new Error('CONNECT_CACHE_INVALID');const plain=openCache(this.key,this.aad(dataset,index,p.hash,generation),p.body);if(pageHash(dataset,index,plain)!==p.hash)throw new Error('CONNECT_CACHE_INVALID');decodeRows(dataset,plain);return plain}
 start():void{this.db.exec('DELETE FROM page_stage');this.stageGeneration=randomBytes(16).toString('hex')}
 stage(dataset:ConnectDataset,index:number,hash:string,bytes:Buffer|null):Buffer{const generation=this.stageGeneration;if(!generation)throw new Error('CONNECT_STAGE_INVALID');if(bytes===null){const old=this.get(dataset,index),meta=this.storedInfo();if(!old||!meta||old.hash!==hash)throw new Error('CONNECT_CACHE_MISSING');bytes=this.verify(dataset,index,old,meta.generation)}else{if(pageHash(dataset,index,bytes)!==hash)throw new Error('CONNECT_HASH_INVALID');decodeRows(dataset,bytes)}const body=sealCache(this.key,this.aad(dataset,index,hash,generation),bytes);this.db.prepare('INSERT INTO page_stage(dataset,idx,hash,body) VALUES(?,?,?,?)').run(dataset,index,hash,body);return bytes}
 publish(capturedAt:number,datasets:ConnectDataset[],counts:Partial<Record<ConnectDataset,number>>):void{const generation=this.stageGeneration;if(!generation)throw new Error('CONNECT_STAGE_INVALID');const receivedAt=Date.now();const meta={capturedAt,receivedAt,expiresAt:receivedAt+CONNECT_CACHE_MS,datasets,counts,generation};const body=sealCache(this.key,this.aad('meta',0,''),Buffer.from(JSON.stringify(meta)));this.db.transaction(()=>{for(const dataset of datasets){const n=this.db.prepare('SELECT COUNT(*) AS n FROM page_stage WHERE dataset=?').get(dataset) as {n:number};if(n.n!==counts[dataset])throw new Error('CONNECT_CACHE_INCOMPLETE')}this.db.exec('ALTER TABLE page_live RENAME TO page_old; ALTER TABLE page_stage RENAME TO page_live; CREATE TABLE page_stage(dataset TEXT NOT NULL,idx INTEGER NOT NULL,hash TEXT NOT NULL,body BLOB NOT NULL,PRIMARY KEY(dataset,idx)); DROP TABLE page_old;');this.db.prepare('INSERT OR REPLACE INTO cache_meta(id,body) VALUES(1,?)').run(body)})();this.stageGeneration=null}
 discard():void{this.stageGeneration=null;this.db.exec('DELETE FROM page_stage')}
 purge():void{this.stageGeneration=null;this.db.transaction(()=>this.db.exec('DELETE FROM page_stage; DELETE FROM page_live; DELETE FROM cache_meta;'))()}
 read(dataset:ConnectDataset,index:number):ConnectCachePage{const info=this.storedInfo();if(!info||!info.datasets.includes(dataset))throw new Error('CONNECT_CACHE_UNAVAILABLE');const p=this.get(dataset,index);if(!p)throw new Error('CONNECT_CACHE_PAGE_MISSING');const rows=decodeRows(dataset,this.verify(dataset,index,p,info.generation));const count=info.counts[dataset];if(!count||index>=count)throw new Error('CONNECT_CACHE_INVALID');return {dataset,columns:[...datasetSpec(dataset).columns],rows,nextIndex:index+1<count?index+1:null,capturedAt:info.capturedAt}}
 close():void{try{this.db.close()}finally{this.key.fill(0)}}
}
