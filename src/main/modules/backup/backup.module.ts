// src/main/modules/backup/backup.module.ts

import { BrowserWindow,clipboard,dialog,webContents } from 'electron'
import { defineBackendModule } from '../../platform/modules/registry'
import { defineRpcOperation,RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import { BACKUP_CONTROL as M,BACKUP_CONTROL_POLICY as policy,isBackupEmpty,isBackupPassword,isBackupConfiguration,isBackupSettingsRequest,isBackupKeyRequest,isBackupRotation,isBackupCopyRequest,BACKUP_CONTROL_ERROR_CODES,type BackupControlErrorCode } from '../../../shared/contracts/backup/backup-control'
import { licenseService } from '../license/license.service'
import { backupActor } from './backup.access'
import { backupRuntime } from './backup.runtime'
import { validateBackupDestination } from './backup.local-paths'
import { BackupKeyLifecycle } from './backup.key-lifecycle'
import { BACKUP_INSPECTION_METHOD,isBackupInspectionRequest,BACKUP_LOCAL_RESTORE_METHOD,isBackupLocalRestoreRequest,BACKUP_SELECT_METHOD,BACKUP_PRELOGIN_EXPORT_METHOD,BACKUP_PRELOGIN_RESTORE_METHOD,isBackupPreloginRestoreRequest } from '../../../shared/contracts/backup/backup-inspection'
import { BACKUP_CONFIRM_PORTABLE_METHOD,BACKUP_CANCEL_PORTABLE_METHOD,isBackupPortableConfirmation,isBackupPortableCancellation } from '../../../shared/contracts/backup/backup-inspection'
import { inspectSelectedBackup,restoreSelectedLocal,restoreBeforeLogin,confirmPortableRecovery,cancelPortableRecovery } from './recovery/recovery.inspection'
import { isAuthLoginRequest } from '../../../shared/contracts/auth'
import { exportBeforeLogin } from './backup.prelogin'
import { selectRecoveryFile } from './recovery/recovery.selection'
async function status(actor:{tenantId:string;deviceId:string;userId:string}){const active=await licenseService.requireActiveLicenseWithDevice();if(active.claims.tenantId!==actor.tenantId||active.deviceId!==actor.deviceId)throw new RpcFault('ACCESS_DENIED');return backupRuntime.status(actor.tenantId,actor.deviceId,true,actor.userId)}
// A setup key is issued by main, never chosen by a renderer. Bind it to the
// authenticated session and consume it only when configuration is accepted.
const pendingKeys=new BackupKeyLifecycle()
const knownErrors=new Set<string>(BACKUP_CONTROL_ERROR_CODES)
async function controlled<T>(fn:()=>Promise<T>):Promise<T>{
  try{return await fn()}catch(e){
    if(e instanceof RpcFault)throw e
    if(e instanceof Error){
      if(knownErrors.has(e.message))throw new RpcFault(e.message as BackupControlErrorCode)
      if(e.message==='BACKUP_BUSY'||e.message==='POLICY_PENDING')throw new RpcFault('BUSY')
      if(e.message==='BACKUP_RATE_LIMITED')throw new RpcFault('RATE_LIMITED')
    }
    throw e
  }
}
function recheck(ctx:RpcContext,actor:Awaited<ReturnType<typeof backupActor>>){return async()=>{
  const current=await backupActor(ctx)
  if(current.sessionId!==actor.sessionId||current.userId!==actor.userId||current.tenantId!==actor.tenantId||current.deviceId!==actor.deviceId||current.credentialVersion!==actor.credentialVersion)throw new RpcFault('ACCESS_DENIED')
}}
export default defineBackendModule({id:'backup',operations:[
  defineRpcOperation({method:BACKUP_SELECT_METHOD,access:'public',validate:isBackupEmpty,handle:ctx=>selectRecoveryFile(ctx.senderId)}),
  defineRpcOperation({method:BACKUP_PRELOGIN_EXPORT_METHOD,access:'public',validate:isAuthLoginRequest,handle:(ctx,q)=>exportBeforeLogin(ctx.senderId,q)}),
  defineRpcOperation({method:BACKUP_PRELOGIN_RESTORE_METHOD,access:'public',validate:isBackupPreloginRestoreRequest,handle:(ctx,q)=>restoreBeforeLogin(ctx.senderId,q)}),
  defineRpcOperation({method:BACKUP_INSPECTION_METHOD,access:'public',validate:isBackupInspectionRequest,handle:(ctx,q)=>inspectSelectedBackup(ctx.senderId,q)}),
  defineRpcOperation({method:BACKUP_CONFIRM_PORTABLE_METHOD,access:'public',validate:isBackupPortableConfirmation,handle:(ctx,q)=>confirmPortableRecovery(ctx.senderId,q)}),
  defineRpcOperation({method:BACKUP_CANCEL_PORTABLE_METHOD,access:'public',validate:isBackupPortableCancellation,handle:(ctx,q)=>cancelPortableRecovery(ctx.senderId,q)}),
  defineRpcOperation({method:BACKUP_LOCAL_RESTORE_METHOD,access:'session',policy,validate:isBackupLocalRestoreRequest,handle:restoreSelectedLocal}),
  defineRpcOperation({method:M.STATUS,access:'session',policy,validate:isBackupEmpty,handle:async ctx=>{const a=await backupActor(ctx);return status(a)}}),
  defineRpcOperation({method:M.DESTINATION,access:'session',policy,validate:isBackupEmpty,handle:ctx=>controlled(async()=>{await backupActor(ctx);const wc=webContents.fromId(ctx.senderId),win=wc&&BrowserWindow.fromWebContents(wc);if(!win)throw new RpcFault('ACCESS_DENIED');const result=await dialog.showOpenDialog(win,{properties:['openDirectory','createDirectory']});await backupActor(ctx);return {destination:result.canceled?null:await validateBackupDestination(result.filePaths[0])}})}),
  defineRpcOperation({method:M.GENERATE_KEY,access:'session',policy,validate:isBackupKeyRequest,handle:(ctx,q)=>controlled(async()=>{
    const a=await backupActor(ctx,q.password),v=await status(a)
    if(v.running)throw new RpcFault('BUSY')
    if(!v.settings.destination)throw new RpcFault('BACKUP_SETTINGS_REQUIRED')
    if(v.configured!==(q.purpose==='rotate'))throw new RpcFault(v.configured?'BACKUP_ALREADY_CONFIGURED':'BACKUP_NOT_CONFIGURED')
    await recheck(ctx,a)()
    const recoveryKey=pendingKeys.issue(ctx.senderId,a,q.purpose,v.keyGeneration)
    return {recoveryKey,copyToken:pendingKeys.authorizeCopy(ctx.senderId,a,q.purpose,v.keyGeneration,recoveryKey)}
  })}),
  defineRpcOperation({method:M.CONFIGURE,access:'session',policy,validate:isBackupConfiguration,handle:(ctx,q)=>controlled(async()=>{
    const a=await backupActor(ctx,q.password);pendingKeys.consume(ctx.senderId,a,'setup',q.recoveryKey,q.confirmed)
    await backupRuntime.configure(a,q,recheck(ctx,a));return status(a)
  })}),
  defineRpcOperation({method:M.ROTATE_KEY,access:'session',policy,validate:isBackupRotation,handle:(ctx,q)=>controlled(async()=>{
    const a=await backupActor(ctx,q.password),generation=pendingKeys.consume(ctx.senderId,a,'rotate',q.recoveryKey,q.confirmed)
    return {jobId:await backupRuntime.rotate(a,q,generation,recheck(ctx,a))}
  })}),
  defineRpcOperation({method:M.REVEAL_KEY,access:'session',policy,validate:isBackupPassword,handle:(ctx,q)=>controlled(async()=>{
    const a=await backupActor(ctx,q.password),v=await status(a)
    if(!v.configured)throw new RpcFault('BACKUP_NOT_CONFIGURED')
    if(v.running)throw new RpcFault('BUSY')
    const recoveryKey=await backupRuntime.reveal(a,recheck(ctx,a))
    return {recoveryKey,copyToken:pendingKeys.authorizeCopy(ctx.senderId,a,'reveal',v.keyGeneration,recoveryKey)}
  })}),
  defineRpcOperation({method:M.COPY_KEY,access:'session',policy,validate:isBackupCopyRequest,handle:(ctx,q)=>controlled(async()=>{
    const a=await backupActor(ctx),v=await status(a)
    if(v.running)throw new RpcFault('BUSY')
    await recheck(ctx,a)()
    const key=pendingKeys.copyKey(ctx.senderId,a,q.copyToken,v.keyGeneration)
    try{clipboard.writeText(key)}catch{throw new RpcFault('BACKUP_CLIPBOARD_FAILED')}
    return {copied:true}
  })}),
  defineRpcOperation({method:M.DISCARD_KEY,access:'session',policy,validate:isBackupEmpty,handle:async ctx=>{const a=await backupActor(ctx);pendingKeys.discard(ctx.senderId,a);return {discarded:true}}}),
  defineRpcOperation({method:M.UPDATE_SETTINGS,access:'session',policy,validate:isBackupSettingsRequest,handle:(ctx,q)=>controlled(async()=>{const a=await backupActor(ctx);await backupRuntime.updateSettings(a,q);return status(a)})}),
  defineRpcOperation({method:M.START,access:'session',policy,validate:isBackupPassword,handle:(ctx,q)=>controlled(async()=>{const a=await backupActor(ctx,q.password);return {jobId:await backupRuntime.manual(a,recheck(ctx,a))}})}),
  defineRpcOperation({method:M.CANCEL,access:'session',policy,validate:isBackupEmpty,handle:async ctx=>{const a=await backupActor(ctx);return {cancelled:backupRuntime.cancel(a.tenantId)}}})
]})
