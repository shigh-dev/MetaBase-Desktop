// src/main/modules/backup/recovery/recovery.inspection.ts
import { app,BrowserWindow,dialog,webContents } from 'electron'
import { randomUUID } from 'node:crypto'
import { verifyRecoveryCode } from '../../password-recovery/password-recovery.totp'
import { writeRecoveryRecord,type RecoveryRecord } from '../../password-recovery/password-recovery.store'
import { validatePortableEntitlement } from '../../license/license.portable.service'
import { isRecoveryPending } from './recovery.gate'
import { lstat,mkdir,statfs,readdir,rm } from 'node:fs/promises'
import { basename,dirname,join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { normalizeAuthUsername } from '../../../../shared/contracts/auth'
import type { BackupInspectionRequest,BackupInspectionResult,BackupLocalRestoreRequest,BackupPreloginRestoreRequest,BackupPortableConfirmation,BackupPortableCancellation } from '../../../../shared/contracts/backup/backup-inspection'
import { safeDirectory } from '../backup.local-paths'
import { readProtectedJson,writeProtectedJson } from '../backup.protector'
import { decodeRecoveryKey } from '../backup.keys'
import { REVIEWED_BACKUP_TABLES } from '../backup.reviewed-policy'
import { trustedBackupMigrations } from './recovery.bundle'
import type { RecoveryTask } from './recovery.service'
import { connectDatabase } from '../../../database/client'
import { isEmptyInstallation } from '../../../database/installation-state'
import { createRecoveryIdentity,sealRecoveryIdentity } from '../../registration/registration.security'
import { createFreshRecoveryWorkspace,queueFreshRecovery,findRetiredRecoveryVaults,stageRetiredRecoveryVault } from './recovery.journal'
import type { PreparedRecoveryWorkerResult,LocalRecoveryBinding,OriginalRecoveryCandidate,CompletePortableTask } from '../backup.worker'

import { queueLocalRecovery } from './recovery.local-journal'
import { assertVault } from './recovery.journal'
import { getSecurityDirectory,getDatabasePath } from '../../../database/paths'
import { requireActiveLicenseWithDevice } from '../../license/license.service'
import { backupActor } from '../backup.access'
import type { RpcContext } from '../../../platform/ipc/rpc-router'
import { openBackupDb } from '../backup.sqlite'
import { backupRuntime } from '../backup.runtime'
import { takeRecoveryFile } from './recovery.selection'
import { verifyPreloginOwner,type PreloginOwner } from '../backup.prelogin'

let busy=false
type FreshPrepared=Extract<PreparedRecoveryWorkerResult,{status:'PREPARED'}>
interface PendingPortable {
  id:string; senderId:number; deadline:number; timer:ReturnType<typeof setTimeout>
  root:string; onDestroyed:()=>void; prepared:FreshPrepared & {portable:NonNullable<FreshPrepared['portable']>}
}
let pending:PendingPortable|undefined
export const inspectionBusy = (): boolean => busy||!!pending
function detach(p:PendingPortable){
  if(pending===p)pending=undefined
  clearTimeout(p.timer)
  webContents.fromId(p.senderId)?.removeListener('destroyed',p.onDestroyed)
}
async function disposePending(p:PendingPortable){
  detach(p)
  await rm(p.prepared.directory,{recursive:true,force:true}).catch(()=>undefined)
}
async function expirePending(p:PendingPortable){
  if(pending!==p||busy)return
  busy=true
  try{await disposePending(p)}finally{busy=false}
}
function completePortableWorker(completion:CompletePortableTask):Promise<boolean>{
  return new Promise((resolve,reject)=>{
    const worker=new Worker(join(__dirname,'backup-worker.js'),{workerData:{kind:'metabase-confirm-portable-v1',completion},resourceLimits:{maxOldGenerationSizeMb:192,maxYoungGenerationSizeMb:32}})
    let result=false,failed=false
    worker.on('message',(v:unknown)=>{result=v===true})
    worker.once('error',()=>{failed=true})
    worker.once('exit',code=>{if(code!==0||failed)reject(new Error('BACKUP_CONFIRM_FAILED'));else resolve(result)})
  })
}
const WINDOW_MS=300_000
const RESERVE=256n*1024n*1024n

async function consume(root:string,attemptsFile='attempts.dat'):Promise<boolean>{
  const file=join(root,attemptsFile),old=await readProtectedJson(file),now=Date.now()
  let count=0,since=now
  if(old!==null){
    if(typeof old!=='object'||!old||!('since' in old)||!('count' in old)||typeof old.since!=='number'||typeof old.count!=='number'||!Number.isSafeInteger(old.since)||!Number.isSafeInteger(old.count)||old.count<0||old.count>5||now<old.since)return false
    if(now-old.since<WINDOW_MS){since=old.since;count=old.count}
  }
  if(count>=5)return false
  await writeProtectedJson(file,{since,count:count+1});return true
}
async function prepareRoot(){
  const userData=await safeDirectory(app.getPath('userData'))
  const root=join(userData,'backup-inspection-v1');await mkdir(root,{mode:0o700}).catch(e=>{if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e})
  await safeDirectory(root)
  // Only this dedicated directory is used for inspection; no active database is ever touched.
  for(const entry of await readdir(root,{withFileTypes:true})){
    if(!entry.isDirectory()||entry.isSymbolicLink()||!/^restore-[A-Za-z0-9]{6}$/.test(entry.name))continue
    const p=join(root,entry.name);await safeDirectory(p);await rm(p,{recursive:true,force:true})
  }
  return root
}
function inspectWorker<T>(task:RecoveryTask,fresh=false,binding?:LocalRecoveryBinding,originals:readonly OriginalRecoveryCandidate[]=[]):Promise<T>{
  return new Promise((resolve,reject)=>{
    const worker=new Worker(join(__dirname,'backup-worker.js'),{workerData:binding?{kind:'metabase-local-recovery-v1',task,binding}:fresh?{kind:'metabase-fresh-recovery-v1',task,originals}:{kind:'metabase-inspection-v1',task},resourceLimits:{maxOldGenerationSizeMb:192,maxYoungGenerationSizeMb:32}})
    let result:T|undefined,failed=false
    worker.on('message',(v:T)=>{result=v})
    worker.once('error',()=>{failed=true})
    worker.once('exit',code=>{if(code!==0||failed||!result)reject(new Error('BACKUP_INSPECTION_FAILED'));else resolve(result)})
  })
}
export async function cleanupInspectionWorkspaces():Promise<void>{if(inspectionBusy())return;busy=true;try{await prepareRoot()}finally{busy=false}}
export async function inspectSelectedBackup(senderId:number,request:BackupInspectionRequest):Promise<BackupInspectionResult>{
  if(inspectionBusy()||isRecoveryPending())return {status:'FAILED',reason:'BUSY'};busy=true
  let key:Buffer|undefined
  try{
    const wc=webContents.fromId(senderId),win=wc&&BrowserWindow.fromWebContents(wc)
    if(!wc||!win||win.isDestroyed())return {status:'FAILED',reason:'UNAVAILABLE'}
    if(request.restoreNew){
      if(request.confirmed!==true||!request.selectionId)return {status:'FAILED',reason:'INVALID_BACKUP'}
      const db=await connectDatabase()
      if(!await db.$transaction(tx=>isEmptyInstallation(tx)))return {status:'FAILED',reason:'NOT_EMPTY'}
    }
    let input:string
    if(request.selectionId)input=await takeRecoveryFile(senderId,request.selectionId)
    else {const selection=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'MetaBase Backup',extensions:['mbbackup']}]});if(selection.canceled||selection.filePaths.length!==1)return {status:'CANCELLED'};input=selection.filePaths[0]}
    if(wc.isDestroyed())return {status:'FAILED',reason:'UNAVAILABLE'}
    const root=await prepareRoot()
    await safeDirectory(dirname(input))
    const file=await lstat(input,{bigint:true})
    if(!file.isFile()||file.isSymbolicLink()||!input.toLowerCase().endsWith('.mbbackup'))return {status:'FAILED',reason:'INVALID_BACKUP'}
    const fs=await statfs(root,{bigint:true}),available=fs.bavail*fs.bsize
    if(available<RESERVE+file.size)return {status:'FAILED',reason:'INSUFFICIENT_SPACE'}
    if(!await consume(root))return {status:'FAILED',reason:'RATE_LIMITED'}
    key=decodeRecoveryKey(request.recoveryKey)
    const task:RecoveryTask={input,rootKey:key,privateRoot:root,bundle:trustedBackupMigrations(),reviewedTables:REVIEWED_BACKUP_TABLES,usernameNormalized:normalizeAuthUsername(request.username),password:request.password,maxStagingBytes:(available-RESERVE)/3n}
    if(!request.restoreNew)return await inspectWorker<BackupInspectionResult>(task)
    let work:Awaited<ReturnType<typeof createFreshRecoveryWorkspace>>|undefined,queued=false,retained=false,stagedDirectory:string|undefined
    try{
      const candidates=await findRetiredRecoveryVaults()
      const originals=candidates.map(({identity,tenantId,token})=>({identity,tenantId,token}))
      const prepared=await inspectWorker<PreparedRecoveryWorkerResult>(task,true,undefined,originals)
      if(prepared.status!=='PREPARED')return {status:'FAILED',reason:prepared.reason??'INVALID_BACKUP'}
      if(dirname(prepared.directory)!==root||!/^restore-[A-Za-z0-9]{6}$/.test(basename(prepared.directory)))return {status:'FAILED',reason:'UNAVAILABLE'}
      stagedDirectory=prepared.directory;await safeDirectory(stagedDirectory)
      if(wc.isDestroyed())return {status:'FAILED',reason:'UNAVAILABLE'}
      const current=await connectDatabase()
      if(!await current.$transaction(tx=>isEmptyInstallation(tx)))return {status:'FAILED',reason:'NOT_EMPTY'}
      if(wc.isDestroyed())return {status:'FAILED',reason:'UNAVAILABLE'}
      if(prepared.originalIndex!==undefined){
        if(!Number.isSafeInteger(prepared.originalIndex)||prepared.originalIndex<0||prepared.originalIndex>=candidates.length)return {status:'FAILED',reason:'UNAVAILABLE'}
        const candidate=candidates[prepared.originalIndex]
        if(candidate.tenantId!==prepared.tenantId||candidate.token!==prepared.token)return {status:'FAILED',reason:'UNAVAILABLE'}
        work=await createFreshRecoveryWorkspace()
        await createRecoveryIdentity(work.p.vaultStage)
        await stageRetiredRecoveryVault(work,candidate)
      }else{
        if(prepared.token.startsWith('MB1.'))return {status:'FAILED',reason:'ORIGINAL_IDENTITY_UNAVAILABLE'}
        if(!prepared.portable)return {status:'FAILED',reason:'AUTHENTICATOR_REQUIRED'}
        const id=randomUUID(),deadline=performance.now()+WINDOW_MS
        const timer=setTimeout(()=>{const p=pending;if(p?.id===id)void expirePending(p)},WINDOW_MS)
        const onDestroyed=()=>{const p=pending;if(p?.id===id)void expirePending(p)}
        pending={id,senderId,deadline,timer,root,onDestroyed,prepared:{...prepared,portable:prepared.portable}}
        retained=true
        wc.once('destroyed',onDestroyed)
        // Only an opaque challenge ID crosses the renderer boundary.
        return {status:'CODE_REQUIRED',challengeId:id}
      }
      if(!work)return {status:'FAILED',reason:'UNAVAILABLE'}
      await queueFreshRecovery(work,join(stagedDirectory,'staged.db'));queued=true
      await backupRuntime.stop().catch(()=>undefined)
      return {status:'RESTORE_PREPARED'}
    }finally{
      // Once the authenticated journal exists, startup owns the staged files.
      if(!queued&&work)await work.dispose()
      if(stagedDirectory&&!retained)await rm(stagedDirectory,{recursive:true,force:true}).catch(()=>undefined)
    }
  }catch{return {status:'FAILED',reason:'UNAVAILABLE'}}finally{key?.fill(0);busy=false}
}

/** Second phase: staged files remain disposable until code and license are verified.
 * A challenge is scoped to the originating renderer and expires in five minutes.
 * The attempt counter is DPAPI-protected and survives app restart. */
export async function confirmPortableRecovery(senderId:number,request:BackupPortableConfirmation):Promise<BackupInspectionResult>{
  if(busy||isRecoveryPending())return {status:'FAILED',reason:'BUSY'}
  const p=pending
  if(!p||p.senderId!==senderId||p.id!==request.challengeId)return {status:'FAILED',reason:'CHALLENGE_EXPIRED'}
  busy=true;let queued=false,keep=false,work:Awaited<ReturnType<typeof createFreshRecoveryWorkspace>>|undefined
  try{
    const wc=webContents.fromId(senderId)
    if(!wc||wc.isDestroyed()||performance.now()>=p.deadline)return {status:'FAILED',reason:'CHALLENGE_EXPIRED'}
    if(!await consume(p.root,'portable-attempts.dat'))return {status:'FAILED',reason:'RATE_LIMITED'}
    const {portable,tenantId,token}=p.prepared
    try{validatePortableEntitlement(token,tenantId,Date.now(),portable.createdAtMs)}catch{return {status:'FAILED',reason:'DEVICE_LICENSE_REQUIRED'}}
    const now=Date.now()
    const step=await verifyRecoveryCode(portable.record.secret,request.code,now,portable.record.lastStep)
    if(step===null){keep=true;return {status:'FAILED',reason:'INVALID_CODE'}}
    if(performance.now()>=p.deadline||wc.isDestroyed())return {status:'FAILED',reason:'CHALLENGE_EXPIRED'}
    const db=await connectDatabase()
    if(!await db.$transaction(tx=>isEmptyInstallation(tx)))return {status:'FAILED',reason:'NOT_EMPTY'}
    // Consume this challenge before publishing anything; no retries after proof.
    detach(p)
    await safeDirectory(p.prepared.directory)
    const path=join(p.prepared.directory,'staged.db')
    const info=await lstat(path)
    if(!info.isFile()||info.isSymbolicLink())return {status:'FAILED',reason:'INVALID_BACKUP'}
    work=await createFreshRecoveryWorkspace()
    const identity=await createRecoveryIdentity(work.p.vaultStage)
    const authenticator:RecoveryRecord={format:1,userId:portable.ownerId,tenantId,deviceId:identity.deviceId,factorId:randomUUID(),secret:portable.record.secret,lastStep:step,attempts:0,windowStartedAt:now,blockedUntil:0}
    if(!await completePortableWorker({path,databaseHash:portable.databaseHash,tenantId,ownerId:portable.ownerId,token,identity,authenticator}))return {status:'FAILED',reason:'INVALID_BACKUP'}
    if(wc.isDestroyed()||!await db.$transaction(tx=>isEmptyInstallation(tx)))return {status:'FAILED',reason:'NOT_EMPTY'}
    // The stage contains a freshly encrypted local authenticator; no old DPAPI blob is copied.
    await sealRecoveryIdentity(work.p.vaultStage,tenantId,identity.deviceId,token)
    await writeRecoveryRecord(authenticator,work.p.vaultStage)
    await queueFreshRecovery(work,path);queued=true
    await backupRuntime.stop().catch(()=>undefined)
    return {status:'RESTORE_PREPARED'}
  }catch{return {status:'FAILED',reason:'UNAVAILABLE'}}
  finally{
    if(work&&!queued)await work.dispose().catch(()=>undefined)
    const sender=webContents.fromId(senderId)
    if(!keep||performance.now()>=p.deadline||!sender||sender.isDestroyed())await disposePending(p)
    busy=false
  }
}
export async function cancelPortableRecovery(senderId:number,request:BackupPortableCancellation):Promise<BackupInspectionResult>{
  if(busy)return {status:'FAILED',reason:'BUSY'}
  const p=pending
  if(!p||p.senderId!==senderId||p.id!==request.challengeId)return {status:'CANCELLED'}
  busy=true
  try{await disposePending(p);return {status:'CANCELLED'}}finally{busy=false}
}

/** Authenticated, explicit same-installation restore. Separate from public inspection. */
async function restoreLocal(senderId:number,request:BackupLocalRestoreRequest|BackupPreloginRestoreRequest,authorize:()=>Promise<PreloginOwner & {sessionId?:string}>,reauthorize:()=>Promise<PreloginOwner & {sessionId?:string}>):Promise<BackupInspectionResult>{
 if(inspectionBusy()||isRecoveryPending())return {status:'FAILED',reason:'BUSY'};busy=true
 let key:Buffer|undefined,stagedDirectory:string|undefined
 try{
  const actor=await authorize(),live=await requireActiveLicenseWithDevice(),vault=await assertVault(getSecurityDirectory())
  if(actor.tenantId!==vault.seal.tenantId||actor.deviceId!==vault.identity.deviceId||live.deviceId!==actor.deviceId||live.claims.licenseId!==vault.claims.licenseId)return {status:'FAILED',reason:'UNAVAILABLE'}
  const db=openBackupDb(getDatabasePath(),true);let credentialVersion:number,credentialExpiresAt:string|number|null
  try{const row=db.prepare("SELECT d.activeCredentialVersion,c.expiresAt FROM Device d JOIN DeviceCredential c ON c.deviceId=d.id AND c.tenantId=d.tenantId AND c.credentialVersion=d.activeCredentialVersion WHERE d.id=? AND d.tenantId=? AND c.status='ACTIVE' AND c.purpose='AUTHENTICATION'").get(actor.deviceId,actor.tenantId) as {activeCredentialVersion:number;expiresAt:string|number|null}|undefined;if(!row||!Number.isSafeInteger(row.activeCredentialVersion)||row.activeCredentialVersion<1||!(row.expiresAt===null||typeof row.expiresAt==='string'||typeof row.expiresAt==='number'))return {status:'FAILED',reason:'UNAVAILABLE'};credentialVersion=row.activeCredentialVersion;credentialExpiresAt=row.expiresAt}finally{db.close()}
  const wc=webContents.fromId(senderId),win=wc&&BrowserWindow.fromWebContents(wc)
  if(!wc||!win||win.isDestroyed())return {status:'FAILED',reason:'UNAVAILABLE'}
  let input:string
  if(request.selectionId)input=await takeRecoveryFile(senderId,request.selectionId)
  else{const selection=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'MetaBase Backup',extensions:['mbbackup']}]});if(selection.canceled||selection.filePaths.length!==1)return {status:'CANCELLED'};input=selection.filePaths[0]}
  if(wc.isDestroyed())return {status:'FAILED',reason:'UNAVAILABLE'}
  const root=await prepareRoot();await safeDirectory(dirname(input))
  const file=await lstat(input,{bigint:true});if(!file.isFile()||file.isSymbolicLink()||!input.toLowerCase().endsWith('.mbbackup'))return {status:'FAILED',reason:'INVALID_BACKUP'}
  const fs=await statfs(root,{bigint:true}),available=fs.bavail*fs.bsize;if(available<RESERVE+file.size)return {status:'FAILED',reason:'INSUFFICIENT_SPACE'}
  if(!await consume(root))return {status:'FAILED',reason:'RATE_LIMITED'}
  key=decodeRecoveryKey(request.recoveryKey)
  const task:RecoveryTask={input,rootKey:key,privateRoot:root,bundle:trustedBackupMigrations(),reviewedTables:REVIEWED_BACKUP_TABLES,usernameNormalized:normalizeAuthUsername(request.username),password:request.password,maxStagingBytes:(available-RESERVE)/3n}
  const binding:LocalRecoveryBinding={identity:vault.identity,tenantId:actor.tenantId,ownerId:actor.userId,licenseId:vault.claims.licenseId,credentialVersion,credentialExpiresAt}
  const prepared=await inspectWorker<PreparedRecoveryWorkerResult>(task,false,binding)
  if(prepared.status!=='PREPARED')return {status:'FAILED',reason:prepared.reason??'INVALID_BACKUP'}
  if(dirname(prepared.directory)!==root||!/^restore-[A-Za-z0-9]{6}$/.test(basename(prepared.directory)))return {status:'FAILED',reason:'UNAVAILABLE'}
  stagedDirectory=prepared.directory;await safeDirectory(stagedDirectory)
  if(prepared.tenantId!==actor.tenantId||wc.isDestroyed())return {status:'FAILED',reason:'UNAVAILABLE'}
  await queueLocalRecovery(join(stagedDirectory,'staged.db'),actor.tenantId,actor.deviceId,vault.token,async()=>{
   const current=await reauthorize();const active=await requireActiveLicenseWithDevice();if(current.sessionId!==actor.sessionId||current.tenantId!==actor.tenantId||current.deviceId!==actor.deviceId||current.userId!==actor.userId||current.credentialVersion!==actor.credentialVersion||active.deviceId!==actor.deviceId||active.claims.licenseId!==vault.claims.licenseId||wc.isDestroyed())throw new Error('LOCAL_RECOVERY_MISMATCH')
  })
  await backupRuntime.stop()
  return {status:'RESTORE_PREPARED'}
 }catch{return {status:'FAILED',reason:'UNAVAILABLE'}}finally{key?.fill(0);if(stagedDirectory)await rm(stagedDirectory,{recursive:true,force:true}).catch(()=>undefined);busy=false}
}

export function restoreSelectedLocal(ctx:RpcContext,request:BackupLocalRestoreRequest):Promise<BackupInspectionResult>{
 return restoreLocal(ctx.senderId,request,()=>backupActor(ctx,request.currentPassword),()=>backupActor(ctx))
}
export function restoreBeforeLogin(senderId:number,request:BackupPreloginRestoreRequest):Promise<BackupInspectionResult>{
 const credentials={username:request.currentUsername,password:request.currentPassword}
 return restoreLocal(senderId,request,()=>verifyPreloginOwner(senderId,credentials),()=>verifyPreloginOwner(senderId,credentials,false))
}
