// src/main/modules/backup/recovery/recovery.inspection.ts
import { app,BrowserWindow,dialog,webContents } from 'electron'
import { lstat,mkdir,statfs,readdir,rm } from 'node:fs/promises'
import { basename,dirname,join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { normalizeAuthUsername } from '../../../../shared/contracts/auth'
import type { BackupInspectionRequest,BackupInspectionResult,BackupLocalRestoreRequest,BackupPreloginRestoreRequest } from '../../../../shared/contracts/backup/backup-inspection'
import { safeDirectory } from '../backup.local-paths'
import { readProtectedJson,writeProtectedJson } from '../backup.protector'
import { decodeRecoveryKey } from '../backup.keys'
import { REVIEWED_BACKUP_TABLES } from '../backup.reviewed-policy'
import { trustedBackupMigrations } from './recovery.bundle'
import type { RecoveryTask } from './recovery.service'
import { connectDatabase } from '../../../database/client'
import { isEmptyInstallation } from '../../../database/installation-state'
import { createRecoveryIdentity,sealRecoveryIdentity,type InstallationIdentity } from '../../registration/registration.security'
import { createFreshRecoveryWorkspace,queueFreshRecovery,findRetiredRecoveryVaults,stageRetiredRecoveryVault } from './recovery.journal'
import type { PreparedRecoveryWorkerResult,LocalRecoveryBinding,OriginalRecoveryCandidate } from '../backup.worker'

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
export const inspectionBusy = (): boolean => busy
const WINDOW_MS=300_000
const RESERVE=256n*1024n*1024n

async function consume(root:string):Promise<boolean>{
  const file=join(root,'attempts.dat'),old=await readProtectedJson(file),now=Date.now()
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
function inspectWorker<T>(task:RecoveryTask,identity?:InstallationIdentity,binding?:LocalRecoveryBinding,originals:readonly OriginalRecoveryCandidate[]=[]):Promise<T>{
  return new Promise((resolve,reject)=>{
    const worker=new Worker(join(__dirname,'backup-worker.js'),{workerData:binding?{kind:'metabase-local-recovery-v1',task,binding}:identity?{kind:'metabase-fresh-recovery-v1',task,identity,originals}:{kind:'metabase-inspection-v1',task},resourceLimits:{maxOldGenerationSizeMb:192,maxYoungGenerationSizeMb:32}})
    let result:T|undefined,failed=false
    worker.on('message',(v:T)=>{result=v})
    worker.once('error',()=>{failed=true})
    worker.once('exit',code=>{if(code!==0||failed||!result)reject(new Error('BACKUP_INSPECTION_FAILED'));else resolve(result)})
  })
}
export async function cleanupInspectionWorkspaces():Promise<void>{if(busy)return;busy=true;try{await prepareRoot()}finally{busy=false}}
export async function inspectSelectedBackup(senderId:number,request:BackupInspectionRequest):Promise<BackupInspectionResult>{
  if(busy)return {status:'FAILED',reason:'BUSY'};busy=true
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
    const work=await createFreshRecoveryWorkspace();let queued=false,stagedDirectory:string|undefined
    try{
      const identity=await createRecoveryIdentity(work.p.vaultStage)
      const candidates=await findRetiredRecoveryVaults()
      const originals=candidates.map(({identity,tenantId,token})=>({identity,tenantId,token}))
      const prepared=await inspectWorker<PreparedRecoveryWorkerResult>(task,identity,undefined,originals)
      if(prepared.status!=='PREPARED')return {status:'FAILED',reason:prepared.reason??'INVALID_BACKUP'}
      if(dirname(prepared.directory)!==root||!/^restore-[A-Za-z0-9]{6}$/.test(basename(prepared.directory)))return {status:'FAILED',reason:'UNAVAILABLE'}
      stagedDirectory=prepared.directory;await safeDirectory(stagedDirectory)
      if(wc.isDestroyed())return {status:'FAILED',reason:'UNAVAILABLE'}
      const current=await connectDatabase()
      if(!await current.$transaction(tx=>isEmptyInstallation(tx)))return {status:'FAILED',reason:'NOT_EMPTY'}
      if(prepared.originalIndex!==undefined){
        if(!Number.isSafeInteger(prepared.originalIndex)||prepared.originalIndex<0||prepared.originalIndex>=candidates.length)return {status:'FAILED',reason:'UNAVAILABLE'}
        const candidate=candidates[prepared.originalIndex]
        if(candidate.tenantId!==prepared.tenantId||candidate.token!==prepared.token)return {status:'FAILED',reason:'UNAVAILABLE'}
        await stageRetiredRecoveryVault(work,candidate)
      }else{
        if(prepared.token.startsWith('MB1.'))return {status:'FAILED',reason:'ORIGINAL_IDENTITY_UNAVAILABLE'}
        await sealRecoveryIdentity(work.p.vaultStage,prepared.tenantId,identity.deviceId,prepared.token)
      }
      await queueFreshRecovery(work,join(stagedDirectory,'staged.db'));queued=true
      await backupRuntime.stop().catch(()=>undefined)
      return {status:'RESTORE_PREPARED'}
    }finally{
      // Once the authenticated journal exists, startup owns the staged files.
      if(!queued)await work.dispose()
      if(stagedDirectory)await rm(stagedDirectory,{recursive:true,force:true}).catch(()=>undefined)
    }
  }catch{return {status:'FAILED',reason:'UNAVAILABLE'}}finally{key?.fill(0);busy=false}
}

/** Authenticated, explicit same-installation restore. Separate from public inspection. */
async function restoreLocal(senderId:number,request:BackupLocalRestoreRequest|BackupPreloginRestoreRequest,authorize:()=>Promise<PreloginOwner & {sessionId?:string}>,reauthorize:()=>Promise<PreloginOwner & {sessionId?:string}>):Promise<BackupInspectionResult>{
 if(busy)return {status:'FAILED',reason:'BUSY'};busy=true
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
  const prepared=await inspectWorker<PreparedRecoveryWorkerResult>(task,undefined,binding)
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
