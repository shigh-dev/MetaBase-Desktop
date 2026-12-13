// src/main/modules/backup/recovery/recovery.local-journal.ts
import { randomUUID,createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile,lstat,open,rename,statfs,unlink } from 'node:fs/promises'
import { dirname,join } from 'node:path'
import { getDatabasePath,getSecurityDirectory } from '../../../database/paths'
import { UUID_PATTERN } from '../../../../shared/contracts/license-portable'
import { safeDirectory } from '../backup.local-paths'
import { readProtectedJson,writeProtectedJson } from '../backup.protector'
import { hashBackupFile } from '../backup.verification'
import { openBackupDb,assertDatabaseIntegrity,readSchema } from '../backup.sqlite'
import { inspectPolicyCoverage } from '../backup.policy'
import { assertPair,assertVault } from './recovery.journal'
import { markRecoveryPending } from './recovery.gate'

interface LocalJournal {version:1;id:string;tenantId:string;deviceId:string;licenseHash:string;stagedHash:string;previousHash:string|null}
const hex=/^[a-f0-9]{64}$/
const fail=():never=>{throw new Error('LOCAL_RECOVERY_BLOCKED')}
const marker=()=>join(dirname(getSecurityDirectory()),'recovery-local-v1.dat')
const freshMarker=()=>join(dirname(getSecurityDirectory()),'recovery-pending-v1.dat')
const digest=(token:string)=>createHash('sha256').update(token,'utf8').digest('hex')
function paths(id:string){if(!UUID_PATTERN.test(id))return fail();const db=getDatabasePath();return {db,staged:db+'.local-recovery-'+id+'.staged',previous:db+'.local-recovery-'+id+'.previous',rejected:db+'.local-recovery-'+id+'.rejected'}}
async function exists(path:string){try{return await lstat(path)}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e}}
async function hash(path:string){const s=await exists(path);if(!s?.isFile()||s.isSymbolicLink()||s.size<100)return fail();return hashBackupFile(path)}
async function noSidecars(path:string){for(const suffix of ['-wal','-shm','-journal'])if(await exists(path+suffix))fail()}
async function move(from:string,to:string){if(await exists(to))fail();await rename(from,to)}
function parse(v:unknown):LocalJournal{if(!v||typeof v!=='object')return fail();const j=v as LocalJournal;if(Object.keys(j).length!==7||j.version!==1||![j.id,j.tenantId,j.deviceId].every(x=>typeof x==='string'&&UUID_PATTERN.test(x))||![j.licenseHash,j.stagedHash].every(x=>typeof x==='string'&&hex.test(x))||(j.previousHash!==null&&(typeof j.previousHash!=='string'||!hex.test(j.previousHash))))return fail();return j}
async function assertCurrentVault(j:LocalJournal){const v=await assertVault(getSecurityDirectory());if(v.seal.tenantId!==j.tenantId||v.identity.deviceId!==j.deviceId||digest(v.token)!==j.licenseHash)fail();return v}
async function assertDb(path:string,j:LocalJournal){await assertPair(path,getSecurityDirectory());const d=openBackupDb(path,true);try{inspectPolicyCoverage(readSchema(d));assertDatabaseIntegrity(d)}finally{d.close()}await assertCurrentVault(j)}
function credentialState(path:string,j:LocalJournal):string{
 const d=openBackupDb(path,true);try{const row=d.prepare("SELECT c.credentialVersion,c.publicKeyFingerprint,c.expiresAt FROM Device x JOIN DeviceCredential c ON c.tenantId=x.tenantId AND c.deviceId=x.id AND c.credentialVersion=x.activeCredentialVersion WHERE x.tenantId=? AND x.id=? AND x.status='ACTIVE' AND c.status='ACTIVE' AND c.purpose='AUTHENTICATION'").get(j.tenantId,j.deviceId);if(!row)fail();return JSON.stringify(row)}finally{d.close()}
}
function assertSameCredential(original:string,staged:string,j:LocalJournal){if(credentialState(original,j)!==credentialState(staged,j))fail()}
async function checkpoint(path:string){await hash(path);for(const suffix of ['-wal','-shm','-journal']){const s=await exists(path+suffix);if(s&&(!s.isFile()||s.isSymbolicLink()))fail()}const db=openBackupDb(path,false);try{assertDatabaseIntegrity(db);db.pragma('wal_checkpoint(TRUNCATE)');if(String(db.pragma('journal_mode = DELETE',{simple:true})).toLowerCase()!=='delete')fail()}finally{db.close()}await noSidecars(path)}

/** Only after current OWNER reauthentication and authenticated staged-owner proof.
 * The current vault is never moved, copied, or rewritten by this transaction. */
export async function queueLocalRecovery(source:string,tenantId:string,deviceId:string,token:string,reauthorize:()=>Promise<void>):Promise<void>{
 if(process.platform!=='win32'||await exists(marker())||await exists(freshMarker()))fail()
 const id=randomUUID(),p=paths(id);await safeDirectory(dirname(p.db));await noSidecars(source)
 const stagedHash=await hash(source),size=await lstat(source,{bigint:true}),free=await statfs(dirname(p.db),{bigint:true})
 if(free.bavail*free.bsize<size.size+256n*1024n*1024n)fail()
 const j:LocalJournal={version:1,id,tenantId,deviceId,licenseHash:digest(token),stagedHash,previousHash:null}
 let queued=false
 try{await copyFile(source,p.staged,constants.COPYFILE_EXCL);const f=await open(p.staged,'r+');try{await f.sync()}finally{await f.close()}
  if(await hash(p.staged)!==stagedHash)fail();await assertDb(p.staged,j);await reauthorize();await assertCurrentVault(j)
  if(await exists(marker())||await exists(freshMarker()))fail()
  await writeProtectedJson(marker(),j);queued=true;markRecoveryPending()
 }finally{if(!queued)await unlink(p.staged).catch(()=>undefined)}
}

/** Before Prisma/IPC startup. Original DB is retained as a local safety copy.
 * Unexpected or tampered files are never overwritten. Roll back an interrupted
 * publication only when the original hash and active vault still validate. */
export async function finishPendingLocalRecovery():Promise<void>{
 if(!await exists(marker()))return
 if(await exists(freshMarker()))fail()
 let j=parse(await readProtectedJson(marker()));const p=paths(j.id);await safeDirectory(dirname(p.db))
 const staged=await exists(p.staged),previous=await exists(p.previous),active=await exists(p.db)
 try{
  // If a prior rollback restored the original but stopped before clearing the marker.
  if(!previous&&active&&j.previousHash&&await hash(p.db)===j.previousHash&&await exists(p.rejected)){await move(marker(),marker()+'.rejected-'+j.id);return}
  await assertCurrentVault(j)
  if(!previous){
   if(!staged||!active||await hash(p.staged)!==j.stagedHash)fail()
   await noSidecars(p.staged);await assertDb(p.staged,j);await assertDb(p.db,j);assertSameCredential(p.db,p.staged,j);await checkpoint(p.db)
   const old=await hash(p.db);if(j.previousHash!==null&&j.previousHash!==old)fail()
   j={...j,previousHash:old};await writeProtectedJson(marker(),j);await move(p.db,p.previous)
  }else{if(!j.previousHash||await hash(p.previous)!==j.previousHash)fail();await noSidecars(p.previous);await assertDb(p.previous,j)}
  if(staged){if(await exists(p.db)||await hash(p.staged)!==j.stagedHash)fail();await noSidecars(p.staged);await assertDb(p.staged,j);assertSameCredential(p.previous,p.staged,j);await move(p.staged,p.db)}
  if(await hash(p.db)!==j.stagedHash)fail();await noSidecars(p.db);await assertDb(p.db,j);assertSameCredential(p.previous,p.db,j);await unlink(marker())
 }catch(error){
  const old=await exists(p.previous),live=await exists(p.db)
  if(old&&j.previousHash&&await hash(p.previous)===j.previousHash){
   await noSidecars(p.previous);await assertDb(p.previous,j)
   if(live){if(await hash(p.db)!==j.stagedHash)throw error;await noSidecars(p.db);await move(p.db,p.rejected)}
   await move(p.previous,p.db);await move(marker(),marker()+'.rejected-'+j.id);return
  }
  if(!old&&live&&staged){await hash(p.db);await move(marker(),marker()+'.rejected-'+j.id);return}
  throw error
 }
}
