// src/main/modules/backup/backup.module.ts

import { BrowserWindow,dialog,webContents } from 'electron'
import { defineBackendModule } from '../../platform/modules/registry'
import { defineRpcOperation,RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import { BACKUP_CONTROL as M,BACKUP_CONTROL_POLICY as policy,isBackupEmpty,isBackupPassword,isBackupConfiguration,isBackupSettingsRequest } from '../../../shared/contracts/backup/backup-control'
import { licenseService } from '../license/license.service'
import { backupActor } from './backup.access'
import { backupRuntime } from './backup.runtime'
import { validateBackupDestination } from './backup.local-paths'
import { generateRecoveryKey,encodeRecoveryKey } from './backup.keys'
import { BACKUP_INSPECTION_METHOD,isBackupInspectionRequest,BACKUP_LOCAL_RESTORE_METHOD,isBackupLocalRestoreRequest,BACKUP_SELECT_METHOD,BACKUP_PRELOGIN_EXPORT_METHOD,BACKUP_PRELOGIN_RESTORE_METHOD,isBackupPreloginRestoreRequest } from '../../../shared/contracts/backup/backup-inspection'
import { inspectSelectedBackup,restoreSelectedLocal,restoreBeforeLogin } from './recovery/recovery.inspection'
import { isAuthLoginRequest } from '../../../shared/contracts/auth'
import { exportBeforeLogin } from './backup.prelogin'
import { selectRecoveryFile } from './recovery/recovery.selection'
async function status(actor:{tenantId:string;deviceId:string}){const active=await licenseService.requireActiveLicenseWithDevice();if(active.claims.tenantId!==actor.tenantId||active.deviceId!==actor.deviceId)throw new RpcFault('ACCESS_DENIED');return backupRuntime.status(actor.tenantId,actor.deviceId,true)}
// A setup key is issued by main, never chosen by a renderer. Bind it to the
// authenticated session and consume it only when configuration is accepted.
const pendingKeys=new Map<number,{sessionId:string;key:string;expires:number}>()
function clearExpiredKeys(){const now=Date.now();for(const [id,v] of pendingKeys)if(v.expires<=now)pendingKeys.delete(id)}
function recheck(ctx:RpcContext,actor:Awaited<ReturnType<typeof backupActor>>){return async()=>{
  const current=await backupActor(ctx)
  if(current.sessionId!==actor.sessionId||current.userId!==actor.userId||current.tenantId!==actor.tenantId||current.deviceId!==actor.deviceId||current.credentialVersion!==actor.credentialVersion)throw new RpcFault('ACCESS_DENIED')
}}
export default defineBackendModule({id:'backup',operations:[
  defineRpcOperation({method:BACKUP_SELECT_METHOD,access:'public',validate:isBackupEmpty,handle:ctx=>selectRecoveryFile(ctx.senderId)}),
  defineRpcOperation({method:BACKUP_PRELOGIN_EXPORT_METHOD,access:'public',validate:isAuthLoginRequest,handle:(ctx,q)=>exportBeforeLogin(ctx.senderId,q)}),
  defineRpcOperation({method:BACKUP_PRELOGIN_RESTORE_METHOD,access:'public',validate:isBackupPreloginRestoreRequest,handle:(ctx,q)=>restoreBeforeLogin(ctx.senderId,q)}),
  defineRpcOperation({method:BACKUP_INSPECTION_METHOD,access:'public',validate:isBackupInspectionRequest,handle:(ctx,q)=>inspectSelectedBackup(ctx.senderId,q)}),
  defineRpcOperation({method:BACKUP_LOCAL_RESTORE_METHOD,access:'session',policy,validate:isBackupLocalRestoreRequest,handle:restoreSelectedLocal}),
  defineRpcOperation({method:M.STATUS,access:'session',policy,validate:isBackupEmpty,handle:async ctx=>{const a=await backupActor(ctx);return status(a)}}),
  defineRpcOperation({method:M.DESTINATION,access:'session',policy,validate:isBackupEmpty,handle:async ctx=>{await backupActor(ctx);const wc=webContents.fromId(ctx.senderId),win=wc&&BrowserWindow.fromWebContents(wc);if(!win)throw new RpcFault('ACCESS_DENIED');const result=await dialog.showOpenDialog(win,{properties:['openDirectory','createDirectory']});await backupActor(ctx);return {destination:result.canceled?null:await validateBackupDestination(result.filePaths[0])}}}),
  defineRpcOperation({method:M.GENERATE_KEY,access:'session',policy,validate:isBackupPassword,handle:async(ctx,q)=>{const a=await backupActor(ctx,q.password);const v=await status(a);if(v.configured||!v.settings.destination||v.running)throw new RpcFault('ACCESS_DENIED');clearExpiredKeys();if(pendingKeys.size>=64&&!pendingKeys.has(ctx.senderId))throw new RpcFault('RATE_LIMITED');const existing=pendingKeys.get(ctx.senderId);if(existing?.sessionId===a.sessionId)return {recoveryKey:existing.key};const key=generateRecoveryKey();try{const recoveryKey=encodeRecoveryKey(key);pendingKeys.set(ctx.senderId,{sessionId:a.sessionId,key:recoveryKey,expires:Date.now()+900000});return {recoveryKey}}finally{key.fill(0)}}}),
  defineRpcOperation({method:M.CONFIGURE,access:'session',policy,validate:isBackupConfiguration,handle:async(ctx,q)=>{const a=await backupActor(ctx,q.password);clearExpiredKeys();const pending=pendingKeys.get(ctx.senderId);if(!pending||pending.sessionId!==a.sessionId||pending.key!==q.recoveryKey)throw new RpcFault('ACCESS_DENIED');await backupRuntime.configure(a,q,recheck(ctx,a));pendingKeys.delete(ctx.senderId);return status(a)}}),
  defineRpcOperation({method:M.UPDATE_SETTINGS,access:'session',policy,validate:isBackupSettingsRequest,handle:async(ctx,q)=>{const a=await backupActor(ctx);await backupRuntime.updateSettings(a,q);return status(a)}}),
  defineRpcOperation({method:M.START,access:'session',policy,validate:isBackupPassword,handle:async(ctx,q)=>{const a=await backupActor(ctx,q.password);return {jobId:await backupRuntime.manual(a,recheck(ctx,a))}}}),
  defineRpcOperation({method:M.CANCEL,access:'session',policy,validate:isBackupEmpty,handle:async ctx=>{const a=await backupActor(ctx);return {cancelled:backupRuntime.cancel(a.tenantId)}}})
]})
