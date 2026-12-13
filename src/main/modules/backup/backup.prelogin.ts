// src/main/modules/backup/backup.prelogin.ts
import { app, webContents } from 'electron'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import * as argon2 from 'argon2'
import type { BackupPreloginExportResult } from '../../../shared/contracts/backup/backup-inspection'
import { normalizeAuthUsername, type AuthLoginRequest } from '../../../shared/contracts/auth'
import { authSessionService } from '../auth/auth.session'
import { enforceAuthRateLimit, withAccountLock } from '../auth/auth.security'
import { requireActiveLicenseWithDevice } from '../license/license.service'
import { getDatabasePath } from '../../database/paths'
import { openBackupDb,type BackupDb } from './backup.sqlite'
import { verifyStagedOwner } from './backup.owner'
import { assertCurrentOwner } from './backup.access'
import { readProtectedJson, writeProtectedJson } from './backup.protector'
import { safeDirectory } from './backup.local-paths'
import { isRecoveryPending } from './recovery/recovery.gate'
import { backupRuntime } from './backup.runtime'

// One global, durable pre-login password-attempt bucket. Never accept a username-
// scoped counter from the renderer, and do not reset the bucket on process restart.
let attemptQueue:Promise<void>=Promise.resolve()
function consumeAttempt():Promise<void>{
 const operation=attemptQueue.then(async()=>{
  const root=join(await safeDirectory(app.getPath('userData')),'backup-auth-v1')
  await mkdir(root,{mode:0o700}).catch(e=>{if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e})
  await safeDirectory(root)
  const file=join(root,'attempts.dat'),old=await readProtectedJson(file),now=Date.now()
  let since=now,count=0
  if(old!==null){
   if(typeof old!=='object'||!old||!('since' in old)||!('count' in old)||typeof old.since!=='number'||typeof old.count!=='number'||!Number.isSafeInteger(old.since)||!Number.isSafeInteger(old.count)||old.since<0||old.count<0||old.count>5||now<old.since)throw new Error('BACKUP_RATE_LIMITED')
   if(now-old.since<300000){since=old.since;count=old.count}
  }
  if(count>=5)throw new Error('BACKUP_RATE_LIMITED')
  await writeProtectedJson(file,{since,count:count+1})
 });attemptQueue=operation.catch(()=>undefined);return operation
}
export async function assertPreloginSender(senderId:number):Promise<void>{
 const wc=webContents.fromId(senderId)
 if(!wc||wc.isDestroyed()||isRecoveryPending()||(await authSessionService.inspect(senderId)).state!=='ANONYMOUS')throw new Error('BACKUP_ACCESS_DENIED')
}
// A password-only endpoint must not bypass the normal workspace MFA policy.
function assertPasswordOnlyPolicy(db:BackupDb,tenantId:string,userId:string):void {
 const policy=db.prepare("SELECT s.requireMfaForAdministrators FROM TenantSettings s JOIN Tenant t ON t.id=s.tenantId WHERE t.id=? AND t.status='ACTIVE' AND t.archivedAt IS NULL").get(tenantId) as {requireMfaForAdministrators:number}|undefined
 if(!policy||policy.requireMfaForAdministrators!==0||db.prepare("SELECT 1 FROM UserAuthenticator WHERE userId=? AND status='ACTIVE' LIMIT 1").get(userId))throw new Error('BACKUP_MFA_REQUIRED')
}
export interface PreloginOwner {tenantId:string;deviceId:string;userId:string;credentialVersion:number}
export async function verifyPreloginOwner(senderId:number,input:AuthLoginRequest,initial=true):Promise<PreloginOwner>{
 await assertPreloginSender(senderId)
 const username=normalizeAuthUsername(input.username)
 if(initial){await consumeAttempt();enforceAuthRateLimit(senderId,username)}
 return withAccountLock(username,async()=>{
  const {claims,deviceId}=await requireActiveLicenseWithDevice()
  const db=openBackupDb(getDatabasePath(),true)
  try{
   const before=db.prepare("SELECT u.id,c.credentialVersion,c.passwordHash FROM User u JOIN UserCredential c ON c.userId=u.id WHERE u.usernameNormalized=? AND c.status='ACTIVE' AND c.revokedAt IS NULL").get(username) as {id:string;credentialVersion:number;passwordHash:string}|undefined
   const userId=await verifyStagedOwner(db,claims.tenantId,username,input.password,(h,p)=>argon2.verify(h,p))
   const row=db.prepare("SELECT credentialVersion,passwordHash FROM UserCredential WHERE userId=? AND status='ACTIVE' AND revokedAt IS NULL").get(userId) as {credentialVersion:number;passwordHash:string}|undefined
   if(!row||!before||before.id!==userId||before.credentialVersion!==row.credentialVersion||before.passwordHash!==row.passwordHash||!Number.isSafeInteger(row.credentialVersion)||row.credentialVersion<1)throw new Error('BACKUP_ACCESS_DENIED')
   const active=await requireActiveLicenseWithDevice()
   if(active.deviceId!==deviceId||active.claims.tenantId!==claims.tenantId||active.claims.licenseId!==claims.licenseId)throw new Error('BACKUP_ACCESS_DENIED')
   assertCurrentOwner(claims.tenantId,userId);await assertPreloginSender(senderId);assertPasswordOnlyPolicy(db,claims.tenantId,userId)
   const latest=db.prepare("SELECT credentialVersion,passwordHash FROM UserCredential WHERE userId=? AND status='ACTIVE' AND revokedAt IS NULL").get(userId) as {credentialVersion:number;passwordHash:string}|undefined
   if(latest?.credentialVersion!==row.credentialVersion||latest.passwordHash!==row.passwordHash)throw new Error('BACKUP_ACCESS_DENIED')
   return {tenantId:claims.tenantId,deviceId,userId,credentialVersion:row.credentialVersion}
  }finally{db.close()}
 })
}
let exportBusy=false
export async function exportBeforeLogin(senderId:number,input:AuthLoginRequest):Promise<BackupPreloginExportResult>{
 if(exportBusy)return {status:'FAILED' as const,reason:'BUSY' as const}
 exportBusy=true
 try{
  const owner=await verifyPreloginOwner(senderId,input)
  if(!await backupRuntime.protectionConfigured(owner.tenantId,owner.deviceId))return {status:'FAILED' as const,reason:'SETUP_REQUIRED' as const}
  const result=await backupRuntime.manualVerified(owner,async()=>{const current=await verifyPreloginOwner(senderId,input,false);if(current.userId!==owner.userId||current.tenantId!==owner.tenantId||current.deviceId!==owner.deviceId||current.credentialVersion!==owner.credentialVersion)throw new Error('BACKUP_ACCESS_DENIED')})
  return {status:'CREATED' as const,result}
 }catch{return {status:'FAILED' as const,reason:'UNAVAILABLE' as const}}finally{exportBusy=false}
}
