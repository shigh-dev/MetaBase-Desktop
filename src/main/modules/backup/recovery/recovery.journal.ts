// src/main/modules/backup/recovery/recovery.journal.ts

import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile,lstat,mkdir,open,readdir,rename,rm,unlink,statfs } from 'node:fs/promises'
import { basename,dirname,join } from 'node:path'
import { getDatabasePath,getSecurityDirectory,getDevelopmentSecurityRoot } from '../../../database/paths'
import { getExistingInstallationIdentity,getRegistrationSeal } from '../../registration/registration.security'
import { verifyLiveBackupLicense } from '../backup.license'
import { UUID_PATTERN } from '../../../../shared/contracts/license-portable'
import { safeDirectory } from '../backup.local-paths'
import { readProtectedJson,writeProtectedJson } from '../backup.protector'
import { loadEnrollment,saveEnrollment,assertEnrollmentLicense } from '../backup.entitlement.store'
import { hashBackupFile } from '../backup.verification'
import { inspectPolicyCoverage } from '../backup.policy'
import { openBackupDb,readSchema } from '../backup.sqlite'
import { quoteIdentifier as q } from '../backup.schema'
import type { OriginalRecoveryCandidate } from '../backup.worker'
import { readRecoveryRecord } from '../../password-recovery/password-recovery.store'
import { markRecoveryPending } from './recovery.gate'

const VAULT_FILES=['installation-device.json','registration-complete.dat','license-activation.dat'] as const
const HEX=/^[a-f0-9]{64}$/
interface Journal {version:1;id:string;databaseHash:string;vaultHashes:string[]}
const fail=():never=>{throw new Error('RECOVERY_JOURNAL_BLOCKED')}
function paths(id:string){
  if(!UUID_PATTERN.test(id))return fail()
  const db=getDatabasePath(),vault=getSecurityDirectory(),suffix='.recovery-'+id
  return {db,vault,dbStage:db+suffix+'.staged',dbPrevious:db+suffix+'.previous',vaultStage:vault+suffix+'.staged',vaultPrevious:vault+suffix+'.previous'}
}
function marker(){return join(dirname(getSecurityDirectory()),'recovery-pending-v1.dat')}
async function exists(p:string){try{return await lstat(p)}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return null;throw e}}
async function regularHash(p:string):Promise<string>{const st=await exists(p);if(!st?.isFile()||st.isSymbolicLink()||!st.size)return fail();return hashBackupFile(p)}
async function noSidecars(p:string){for(const s of ['-wal','-shm','-journal'])if(await exists(p+s))fail()}
async function vaultHashes(p:string):Promise<string[]>{
  await safeDirectory(p)
  const names=(await readdir(p)).sort(),base=[...VAULT_FILES]
  const hasConfig=names.includes('backup-v1'),hasRecovery=names.includes('password-recovery')
  const allowed=[...base,...(hasConfig?['backup-v1']:[]),...(hasRecovery?['password-recovery']:[])].sort()
  if(JSON.stringify(names)!==JSON.stringify(allowed))return fail()
  const hashes=await Promise.all(VAULT_FILES.map(n=>regularHash(join(p,n))))
  if(hasConfig){const root=join(p,'backup-v1');await safeDirectory(root);if(JSON.stringify(await readdir(root))!==JSON.stringify(['configuration.dat']))return fail();hashes.push(await regularHash(join(root,'configuration.dat')))}
  if(hasRecovery){const root=join(p,'password-recovery');await safeDirectory(root);if(JSON.stringify(await readdir(root))!==JSON.stringify(['active.dat']))return fail();hashes.push(await regularHash(join(root,'active.dat')))}
  return hashes
}
async function emptyVault(p:string):Promise<void>{await safeDirectory(p);if((await readdir(p)).length)fail()}
async function emptyDb(p:string):Promise<void>{
  const st=await exists(p);if(!st?.isFile()||st.isSymbolicLink())fail()
  for(const suffix of ['-wal','-shm','-journal']){const side=await exists(p+suffix);if(side&&(!side.isFile()||side.isSymbolicLink()))fail()}
  // Read the actual state including any WAL. Only a confirmed empty database may
  // be checkpointed. Never discard or manually unlink SQLite sidecar files.
  const db=openBackupDb(p,false)
  try{const schema=readSchema(db);inspectPolicyCoverage(schema);for(const t of schema){if(['_prisma_migrations','Currency','Unit'].includes(t.name))continue;if(db.prepare(`SELECT 1 FROM ${q(t.name)} LIMIT 1`).get())fail()}
    db.pragma('wal_checkpoint(TRUNCATE)');if(String(db.pragma('journal_mode = DELETE',{simple:true})).toLowerCase()!=='delete')fail()
  }finally{db.close()}
  await noSidecars(p)
}
function parse(v:unknown):Journal{if(!v||typeof v!=='object')return fail();const x=v as Journal;if(Object.keys(x).length!==4||x.version!==1||typeof x.id!=='string'||!UUID_PATTERN.test(x.id)||typeof x.databaseHash!=='string'||!HEX.test(x.databaseHash)||!Array.isArray(x.vaultHashes)||![3,4,5].includes(x.vaultHashes.length)||x.vaultHashes.some(h=>typeof h!=='string'||!HEX.test(h)))return fail();return x}

/** Fresh installation only. The old database and old (empty) vault are never deleted. */
export async function createFreshRecoveryWorkspace(){
  if(process.platform!=='win32')fail()
  const p=paths(randomUUID());await safeDirectory(dirname(p.db));await safeDirectory(dirname(p.vault));await emptyVault(p.vault)
  if(await exists(marker())||await exists(join(dirname(getSecurityDirectory()),'recovery-local-v1.dat')))fail()
  await mkdir(p.vaultStage,{mode:0o700})
  return {p,async dispose(){await rm(p.vaultStage,{recursive:true,force:true});await unlink(p.dbStage).catch(e=>{if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e})}}
}
export async function queueFreshRecovery(work:Awaited<ReturnType<typeof createFreshRecoveryWorkspace>>,source:string):Promise<void>{
  const {p}=work;await emptyVault(p.vault);await noSidecars(source);if(await exists(marker())||await exists(join(dirname(getSecurityDirectory()),'recovery-local-v1.dat')))fail()
  const sourceHash=await regularHash(source)
  const free=await statfs(dirname(p.db),{bigint:true}),size=await lstat(source,{bigint:true})
  if(free.bavail*free.bsize<size.size+64n*1024n*1024n)fail()
  await copyFile(source,p.dbStage,constants.COPYFILE_EXCL)
  const f=await open(p.dbStage,'r+');try{await f.sync()}finally{await f.close()}
  if(await regularHash(p.dbStage)!==sourceHash)fail()
  const id=p.dbStage.slice(p.db.length+'.recovery-'.length,-'.staged'.length)
  const j:Journal={version:1,id,databaseHash:sourceHash,vaultHashes:await vaultHashes(p.vaultStage)}
  // Publishing the authenticated journal is the last operation; before it, startup
  // cannot see an incomplete staged recovery. After it, never dispose the stage.
  await assertPair(p.dbStage,p.vaultStage,j)
  await writeProtectedJson(marker(),j)
  markRecoveryPending()
}

export async function assertVault(path:string,j?:Journal){
  await safeDirectory(path)
  if(j&&JSON.stringify(await vaultHashes(path))!==JSON.stringify(j.vaultHashes))fail()
  if(await exists(join(path,'registration-pending.dat')))fail()
  const identity=await getExistingInstallationIdentity(path),seal=await getRegistrationSeal(path)
  const stored=await readProtectedJson(join(path,'license-activation.dat')) as {version?:unknown;tenantId?:unknown;deviceId?:unknown;licenseKey?:unknown;lastObservedAt?:unknown}|null
  if(!seal||seal.deviceId!==identity.deviceId||!stored||stored.version!==1||stored.deviceId!==seal.deviceId||stored.tenantId!==seal.tenantId||typeof stored.licenseKey!=='string'||typeof stored.lastObservedAt!=='string')return fail()
  const lastObservedMs=Date.parse(stored.lastObservedAt)
  const claims=verifyLiveBackupLicense(stored.licenseKey,seal.tenantId,identity,Date.now(),lastObservedMs)
  if(j&&await exists(join(path,'backup-v1'))){
    if(claims.version!==1)return fail()
    const config=await loadEnrollment(join(path,'backup-v1','configuration.dat'))
    if(!config||config.settings.enabled)return fail()
    assertEnrollmentLicense(config,claims,identity.deviceId,stored.licenseKey)
  }
  const recoveryRecord=j?await readRecoveryRecord(path):null
  if(j&&claims.version===2&&!recoveryRecord)return fail()
  if(recoveryRecord&&(recoveryRecord.tenantId!==seal.tenantId||recoveryRecord.deviceId!==identity.deviceId))return fail()
  return {identity,seal,claims,token:stored.licenseKey,lastObservedMs,recoveryRecord}
}
export async function assertPair(database:string,vault:string,j?:Journal):Promise<void>{
  const {identity,seal,claims,recoveryRecord}=await assertVault(vault,j)
  const db=openBackupDb(database,true)
  try{
    const tenant=db.prepare("SELECT id,status FROM Tenant LIMIT 2").all() as {id:string;status:string}[]
    const devices=db.prepare("SELECT id,tenantId,installationIdHash,publicKeyFingerprint,activeCredentialVersion,trustStatus,requiresReauthentication FROM Device WHERE status='ACTIVE' LIMIT 2").all() as {id:string;tenantId:string;installationIdHash:string;publicKeyFingerprint:string;activeCredentialVersion:number;trustStatus:string;requiresReauthentication:number}[]
    const d=devices[0]
    if(tenant.length!==1||tenant[0].id!==seal.tenantId||tenant[0].status!=='ACTIVE'||devices.length!==1||d.id!==identity.deviceId||d.tenantId!==seal.tenantId||d.installationIdHash!==identity.installationIdHash||d.publicKeyFingerprint!==identity.publicKeyFingerprint||d.trustStatus!=='VERIFIED'||d.requiresReauthentication!==0||d.activeCredentialVersion<1)fail()
    if(!db.prepare("SELECT 1 FROM DeviceCredential WHERE tenantId=? AND deviceId=? AND credentialVersion=? AND purpose='AUTHENTICATION' AND status='ACTIVE' AND keyAlgorithm='ED25519' AND publicKey=? AND publicKeyFingerprint=? AND proofOfPossessionVerifiedAt IS NOT NULL AND (CASE WHEN typeof(validFrom)='integer' THEN julianday(validFrom/1000.0,'unixepoch') ELSE julianday(validFrom) END)<=julianday(?) AND (expiresAt IS NULL OR (CASE WHEN typeof(expiresAt)='integer' THEN julianday(expiresAt/1000.0,'unixepoch') ELSE julianday(expiresAt) END)>julianday(?)) LIMIT 1").get(seal.tenantId,d.id,d.activeCredentialVersion,identity.publicKeyPem,identity.publicKeyFingerprint,new Date().toISOString(),new Date().toISOString()))fail()
    if(recoveryRecord){
      const factor=db.prepare("SELECT a.id,a.lastUsedAt FROM UserAuthenticator a JOIN Device d ON d.assignedUserId=a.userId WHERE d.id=? AND d.tenantId=? AND a.id=? AND a.userId=? AND a.status='ACTIVE' AND a.authenticatorType='TOTP' AND a.name='MetaBase Password Recovery' AND a.secretStorageRef='password-recovery/v1' AND a.revokedAt IS NULL AND a.algorithm='SHA1' AND a.digits=6 AND a.periodSeconds=30").get(identity.deviceId,seal.tenantId,recoveryRecord.factorId,recoveryRecord.userId) as {id:string;lastUsedAt:string|number}|undefined
      const used=factor?(typeof factor.lastUsedAt==='number'?factor.lastUsedAt:Date.parse(factor.lastUsedAt)):NaN
      if(!factor||used!==recoveryRecord.lastStep*30_000)return fail()
    }
    const seats=db.prepare("SELECT count(*) AS n FROM UserMembership WHERE tenantId=? AND status='ACTIVE'").safeIntegers(true).get(seal.tenantId) as {n:bigint}
    if(seats.n>BigInt(claims.maxUsers))fail()
  }finally{db.close()}
  if(j)await noSidecars(database)
}
async function moveAbsent(from:string,to:string):Promise<void>{if(await exists(to))fail();await rename(from,to)}

/** Run before any database client, IPC endpoint or window is initialized.
 * Idempotent roll-forward. Unexpected states fail closed, with originals retained
 * in .previous paths. Never replaces a populated or sealed installation. */
export async function finishPendingFreshRecovery():Promise<void>{
  if(!await exists(marker()))return
  const j=parse(await readProtectedJson(marker())),p=paths(j.id)
  await safeDirectory(dirname(p.db));await safeDirectory(dirname(p.vault));await noSidecars(p.dbStage)
  const ds=await exists(p.dbStage),vs=await exists(p.vaultStage),da=await exists(p.db),va=await exists(p.vault),dp=await exists(p.dbPrevious),vp=await exists(p.vaultPrevious)
  try {
    if(ds){if(await regularHash(p.dbStage)!==j.databaseHash)fail();if(da){if(dp)fail();await emptyDb(p.db)}else if(dp)await emptyDb(p.dbPrevious)}
    else {await noSidecars(p.db);if(!da||await regularHash(p.db)!==j.databaseHash)fail()}
    if(vs){await assertVault(p.vaultStage,j);if(va){if(vp)fail();await emptyVault(p.vault)}else if(vp)await emptyVault(p.vaultPrevious)}
    else {if(!va)fail();await assertVault(p.vault,j)}
    await assertPair(ds?p.dbStage:p.db,vs?p.vaultStage:p.vault,j)
  } catch(error) {
    // If no publication has begun, retain the staged files and rejected journal
    // and let the old installation start normally. Never do this mid-publication.
    if(ds&&vs&&da&&va&&!dp&&!vp){await moveAbsent(marker(),marker()+'.rejected-'+j.id);console.warn('[MetaBase] Recovery preparation rejected; original installation retained');return}
    throw error
  }
  // Both sides were validated before the first rename. Each move is recoverable
  // using its fixed stage/previous names; no archive-supplied path is trusted.
  if(ds&&da)await moveAbsent(p.db,p.dbPrevious)
  if(vs&&va)await moveAbsent(p.vault,p.vaultPrevious)
  if(vs)await moveAbsent(p.vaultStage,p.vault)
  if(ds)await moveAbsent(p.dbStage,p.db)
  if(await regularHash(p.db)!==j.databaseHash)fail()
  await assertPair(p.db,p.vault,j)
  await unlink(marker())
}

interface RetiredRecoveryVault extends OriginalRecoveryCandidate {directory:string;hashes:readonly string[];lastObservedMs:number}
const RETIRED=/^retired-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
async function originalHashes(directory:string):Promise<string[]>{
  await safeDirectory(directory)
  return Promise.all(VAULT_FILES.map(async file=>{const path=join(directory,file),st=await exists(path);if(!st?.isFile()||st.isSymbolicLink()||st.size<1||st.size>32768)return fail();return regularHash(path)}))
}
/** Explicit development recovery only, never general startup adoption. The active
 * vault must be empty. Only this project's retired DPAPI-protected vaults are
 * eligible; cross-project, legacy, symlink and backup-supplied paths are ignored. */
export async function findRetiredRecoveryVaults():Promise<RetiredRecoveryVault[]>{
  if(app.isPackaged||process.platform!=='win32')return []
  const root=getDevelopmentSecurityRoot();await safeDirectory(root);await emptyVault(getSecurityDirectory())
  const entries=(await readdir(root,{withFileTypes:true})).filter(e=>e.isDirectory()&&!e.isSymbolicLink()&&RETIRED.test(e.name))
  if(entries.length>64)return []
  const found=new Map<string,RetiredRecoveryVault>()
  for(const entry of entries){
    const directory=join(root,entry.name)
    try{
      const hashes=await originalHashes(directory),vault=await assertVault(directory)
      if(vault.claims.version!==1||JSON.stringify(hashes)!==JSON.stringify(await originalHashes(directory)))continue
      const key=JSON.stringify([vault.seal.tenantId,vault.identity.deviceId,vault.identity.installationIdHash,vault.identity.publicKeyFingerprint,vault.token])
      const old=found.get(key)
      // Multiple retained copies of the identical authorization are not a second
      // identity. Prefer its highest authenticated clock watermark. Different
      // signed tokens remain distinct; the worker refuses ambiguous matches.
      if(!old||vault.lastObservedMs>old.lastObservedMs)found.set(key,{directory,hashes,identity:vault.identity,tenantId:vault.seal.tenantId,token:vault.token,lastObservedMs:vault.lastObservedMs})
    }catch{/* Unreadable, expired, revoked or incomplete local vault: not eligible. */}
  }
  return [...found.values()]
}
/** Copy the already encrypted original key and seal locally, never from the
 * archive. Keep the source untouched and revalidate both source and stage. */
export async function stageRetiredRecoveryVault(work:Awaited<ReturnType<typeof createFreshRecoveryWorkspace>>,candidate:RetiredRecoveryVault):Promise<void>{
  if(app.isPackaged||dirname(candidate.directory)!==getDevelopmentSecurityRoot()||!RETIRED.test(basename(candidate.directory)))fail()
  const {p}=work;await emptyVault(p.vault);await safeDirectory(p.vaultStage)
  const source=await assertVault(candidate.directory)
  if(source.claims.version!==1||source.token!==candidate.token||source.lastObservedMs!==candidate.lastObservedMs||source.seal.tenantId!==candidate.tenantId||JSON.stringify(source.identity)!==JSON.stringify(candidate.identity)||JSON.stringify(await originalHashes(candidate.directory))!==JSON.stringify(candidate.hashes))fail()
  // createRecoveryIdentity wrote precisely this disposable device file. The
  // existing/retired original is never modified or removed.
  if(JSON.stringify(await readdir(p.vaultStage))!==JSON.stringify([VAULT_FILES[0]]))fail()
  await unlink(join(p.vaultStage,VAULT_FILES[0]))
  for(const file of VAULT_FILES){
    const target=join(p.vaultStage,file)
    await copyFile(join(candidate.directory,file),target,constants.COPYFILE_EXCL)
    const handle=await open(target,'r+');try{await handle.sync()}finally{await handle.close()}
  }
  if(JSON.stringify(await vaultHashes(p.vaultStage))!==JSON.stringify(candidate.hashes)||JSON.stringify(await originalHashes(candidate.directory))!==JSON.stringify(candidate.hashes))fail()
  const staged=await assertVault(p.vaultStage)
  if(staged.token!==candidate.token||staged.seal.tenantId!==candidate.tenantId||JSON.stringify(staged.identity)!==JSON.stringify(candidate.identity))fail()
  // The archive key is not the current key. Only reuse independently protected
  // local enrollment if all retained copies of this identity agree on the key.
  // A missing or conflicting copy requires explicit setup, not a silent rollback.
  const root=getDevelopmentSecurityRoot()
  const retired=(await readdir(root,{withFileTypes:true})).filter(e=>e.isDirectory()&&!e.isSymbolicLink()&&RETIRED.test(e.name))
  if(retired.length>64||source.claims.version!==1)return
  let config:Awaited<ReturnType<typeof loadEnrollment>>=null
  let matched=0
  try{
    for(const entry of retired){
      const directory=join(root,entry.name);await safeDirectory(directory)
      const identity=await getExistingInstallationIdentity(directory)
      if(identity.deviceId!==candidate.identity.deviceId&&identity.installationIdHash!==candidate.identity.installationIdHash&&identity.publicKeyFingerprint!==candidate.identity.publicKeyFingerprint)continue
      if(JSON.stringify(identity)!==JSON.stringify(candidate.identity))return
      const configRoot=join(directory,'backup-v1');await safeDirectory(configRoot)
      const stored=await loadEnrollment(join(configRoot,'configuration.dat'));if(!stored)return
      assertEnrollmentLicense(stored,source.claims,source.identity.deviceId,source.token)
      if(config&&config.recoveryKey!==stored.recoveryKey)return
      matched++
      // When all copies agree on the key, prefer the selected original's settings.
      if(!config||directory===candidate.directory)config=stored
    }
  }catch{return}
  if(!matched||!config)return
  const targetRoot=join(p.vaultStage,'backup-v1');await mkdir(targetRoot,{mode:0o700});await safeDirectory(targetRoot)
  // Retain the verified key; pause automatic jobs until owner reviews destination
  // and schedule on the recovered database. Do not import retired catalog paths.
  await saveEnrollment(join(targetRoot,'configuration.dat'),{...config,settings:{...config.settings,enabled:false}})
}
