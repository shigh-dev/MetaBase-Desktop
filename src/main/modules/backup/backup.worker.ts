// src/main/modules/backup/backup.worker.ts

import type { PortableRecoveryV1 } from '../../../shared/contracts/backup/backup-manifest'
import type { RecoveryRecord } from '../password-recovery/password-recovery.store'
import { validatePortableEntitlement } from '../license/license.portable.service'
import { hashBackupFile } from './backup.verification'
import { verifyBackupLicense,verifyOriginalBackupLicense } from './backup.license'
import { BackupError } from '../../../shared/contracts/backup/backup'
import { openBackupDb,assertDatabaseIntegrity } from './backup.sqlite'
import { isMainThread, parentPort, workerData } from 'node:worker_threads'
import { createLogicalBackup, type BackupTask } from './backup.service'
import * as argon2 from 'argon2'
import { stageRecovery, type RecoveryTask } from './recovery/recovery.service'
import type { BackupInspectionResult } from '../../../shared/contracts/backup/backup-inspection'

// Dedicated worker entry. Wire a bundled worker URL from main in P3; never expose workerData to IPC.
export async function runBackupWorker(task:BackupTask,signal?:AbortSignal){return createLogicalBackup(task,signal)}
if(!isMainThread&&parentPort&&workerData?.kind==='metabase-backup-v1'){
  const port=parentPort,controller=new AbortController(),task=workerData.task as BackupTask
  const cancel=(value:unknown)=>{if(value==='cancel')controller.abort()};port.on('message',cancel)
  void createLogicalBackup(task,controller.signal,v=>port.postMessage({type:'progress',value:v})).then(value=>port.postMessage({type:'result',value}),()=>port.postMessage({type:'failure',code:controller.signal.aborted?'CANCELLED':'BACKUP_FAILED'})).finally(()=>{if(task.rootKey instanceof Uint8Array)task.rootKey.fill(0);port.off('message',cancel);port.close()})
}

export async function inspectRecovery(task:RecoveryTask,signal?:AbortSignal):Promise<BackupInspectionResult>{
  try {
    const staged=await stageRecovery(task,(hash,password)=>argon2.verify(hash,password),signal)
    try {
      const m=staged.manifest
      return {status:'VERIFIED',createdAt:m.createdAt,recordCount:m.counts.reduce((n,c)=>n+BigInt(c),0n).toString(),tableCount:m.tables.length,mediaIncluded:false,activationAvailable:false}
    } finally { await staged.workspace.dispose() }
  } catch { return {status:'FAILED',reason:'INVALID_BACKUP'} }
}
if(!isMainThread&&parentPort&&workerData?.kind==='metabase-inspection-v1'){
  const port=parentPort,task=workerData.task as RecoveryTask,controller=new AbortController()
  const cancel=(m:unknown)=>{if(m==='cancel')controller.abort()}
  port.on('message',cancel)
  void inspectRecovery(task,controller.signal).then(result=>port.postMessage(result)).finally(()=>{if(task.rootKey instanceof Uint8Array)task.rootKey.fill(0);port.off('message',cancel);port.close()})
}


import { enrollRecoveredDevice,findOriginalRecoveryCredential } from './recovery/recovery.identity'
import type { InstallationIdentity } from '../registration/registration.security'
export interface OriginalRecoveryCandidate {identity:InstallationIdentity;tenantId:string;token:string}
export type PreparedRecoveryWorkerResult = {status:'PREPARED';directory:string;tenantId:string;token:string;originalIndex?:number;portable?:{ownerId:string;record:PortableRecoveryV1;databaseHash:string;createdAtMs:number}} | {status:'FAILED';reason?:'DEVICE_LICENSE_REQUIRED'|'ORIGINAL_IDENTITY_UNAVAILABLE'|'AUTHENTICATOR_REQUIRED'}
if(!isMainThread&&parentPort&&workerData?.kind==='metabase-fresh-recovery-v1'){
  const port=parentPort,task=workerData.task as RecoveryTask
  void (async():Promise<PreparedRecoveryWorkerResult>=>{
    const staged=await stageRecovery(task,(h,p)=>argon2.verify(h,p))
    try{
      if(staged.manifest.portableLicense.startsWith('MB1.')){
        const candidates=workerData.originals as readonly OriginalRecoveryCandidate[]|undefined
        const matches=(candidates??[]).map((candidate,index)=>({candidate,index})).filter(({candidate})=>{
          if(candidate.tenantId!==staged.manifest.tenantId)return false
          try{verifyOriginalBackupLicense(staged.manifest.portableLicense,candidate.token,candidate.tenantId,candidate.identity);return true}catch{return false}
        })
        if(matches.length!==1){await staged.workspace.dispose();return {status:'FAILED',reason:matches.length===0&&(!candidates||candidates.length===0)?'DEVICE_LICENSE_REQUIRED':'ORIGINAL_IDENTITY_UNAVAILABLE'}}
        const {candidate,index}=matches[0]
        let credential:ReturnType<typeof findOriginalRecoveryCredential>
        try{credential=findOriginalRecoveryCredential(staged.workspace.database,candidate.tenantId,candidate.identity)}catch(e){
          if(e instanceof BackupError&&e.code==='POLICY_PENDING'){await staged.workspace.dispose();return {status:'FAILED',reason:'ORIGINAL_IDENTITY_UNAVAILABLE'}}
          throw e
        }
        bindLocalRecovery(staged.workspace.database,candidate.tenantId,staged.ownerId,candidate.identity,credential.credentialVersion,credential.credentialExpiresAt)
        return {status:'PREPARED',directory:staged.workspace.directory,tenantId:candidate.tenantId,token:candidate.token,originalIndex:index}
      }
      // Validate an issuer-signed, unexpired entitlement before asking for the code.
      try{validatePortableEntitlement(staged.manifest.portableLicense,staged.manifest.tenantId,Date.now(),Date.parse(staged.manifest.createdAt))}catch{await staged.workspace.dispose();return {status:'FAILED',reason:'DEVICE_LICENSE_REQUIRED'}}
      const record=staged.manifest.portableRecovery
      if(!record||record.userId!==staged.ownerId){await staged.workspace.dispose();return {status:'FAILED',reason:'AUTHENTICATOR_REQUIRED'}}
      // Keep the DB inactive until the main process verifies the short-lived code.
      return {status:'PREPARED',directory:staged.workspace.directory,tenantId:staged.manifest.tenantId,token:staged.manifest.portableLicense,portable:{ownerId:staged.ownerId,record,createdAtMs:Date.parse(staged.manifest.createdAt),databaseHash:await hashBackupFile(staged.workspace.database)}}
    }catch(e){await staged.workspace.dispose();throw e}
  })().then(result=>port.postMessage(result),()=>port.postMessage({status:'FAILED'} satisfies PreparedRecoveryWorkerResult)).finally(()=>{if(task.rootKey instanceof Uint8Array)task.rootKey.fill(0);port.close()})
}

// Restore only the same installation's existing authenticated public identity.
// No license, private key, session, or credential from a different device is activated.
export function bindLocalRecovery(path:string,tenantId:string,ownerId:string,identity:InstallationIdentity,credentialVersion:number,credentialExpiresAt:string|number|null):void{
 const db=openBackupDb(path,false)
 try{db.transaction(()=>{
  const d=db.prepare("SELECT id FROM Device WHERE id=? AND tenantId=? AND status='RETIRED' AND isHub=1 AND publicKeyFingerprint=? AND archivedAt IS NULL AND revokedAt IS NULL AND lostAt IS NULL").get(identity.deviceId,tenantId,identity.publicKeyFingerprint)
  const c=db.prepare("SELECT id FROM DeviceCredential WHERE tenantId=? AND deviceId=? AND credentialVersion=? AND purpose='AUTHENTICATION' AND status='REVOKED' AND keyAlgorithm='ED25519' AND publicKey=? AND publicKeyFingerprint=? AND proofOfPossessionVerifiedAt IS NOT NULL").get(tenantId,identity.deviceId,credentialVersion,identity.publicKeyPem,identity.publicKeyFingerprint) as {id:string}|undefined
  if(!d||!c||db.prepare('SELECT 1 FROM DeviceRevocation WHERE tenantId=? AND deviceId=? AND (credentialId IS NULL OR credentialId=?) LIMIT 1').get(tenantId,identity.deviceId,c.id)||db.prepare("SELECT 1 FROM Device WHERE status='ACTIVE' LIMIT 1").get())throw new BackupError('POLICY_PENDING')
  const now=new Date().toISOString()
  db.prepare("UPDATE Device SET status='ACTIVE',trustStatus='VERIFIED',installationIdHash=?,activeCredentialVersion=?,requiresReauthentication=0,assignedUserId=?,retiredAt=NULL,suspendedAt=NULL,lastTrustVerifiedAt=?,updatedAt=? WHERE id=? AND tenantId=?").run(identity.installationIdHash,credentialVersion,ownerId,now,now,identity.deviceId,tenantId)
  db.prepare("UPDATE DeviceCredential SET status='ACTIVE',revokedAt=NULL,suspendedAt=NULL,revocationReasonCode=NULL,validFrom=?,activatedAt=?,updatedAt=?,expiresAt=? WHERE id=? AND tenantId=?").run(now,now,now,credentialExpiresAt,c.id,tenantId)
  assertDatabaseIntegrity(db)
 })();if(String(db.pragma('journal_mode = DELETE',{simple:true})).toLowerCase()!=='delete')throw new BackupError('INTEGRITY_FAILED')
 }finally{db.close()}
}

export interface LocalRecoveryBinding {identity:InstallationIdentity;tenantId:string;ownerId:string;licenseId:string;credentialVersion:number;credentialExpiresAt:string|number|null}
if(!isMainThread&&parentPort&&workerData?.kind==='metabase-local-recovery-v1'){
 const port=parentPort,task=workerData.task as RecoveryTask,binding=workerData.binding as LocalRecoveryBinding
 void (async():Promise<PreparedRecoveryWorkerResult>=>{
  const staged=await stageRecovery(task,(h,p)=>argon2.verify(h,p))
  try{
   const m=staged.manifest,claims=verifyBackupLicense(m.portableLicense,m.tenantId)
   if(m.tenantId!==binding.tenantId||staged.ownerId!==binding.ownerId||(claims.version===1&&(claims.installationIdHash!==binding.identity.installationIdHash||claims.devicePublicKeyFingerprint!==binding.identity.publicKeyFingerprint))||(claims.version===2&&claims.licenseId!==binding.licenseId))throw new Error('LOCAL_RECOVERY_MISMATCH')
   bindLocalRecovery(staged.workspace.database,m.tenantId,staged.ownerId,binding.identity,binding.credentialVersion,binding.credentialExpiresAt)
   return {status:'PREPARED',directory:staged.workspace.directory,tenantId:m.tenantId,token:m.portableLicense}
  }catch(e){await staged.workspace.dispose();throw e}
 })().then(result=>port.postMessage(result),()=>port.postMessage({status:'FAILED'} satisfies PreparedRecoveryWorkerResult)).finally(()=>{if(task.rootKey instanceof Uint8Array)task.rootKey.fill(0);port.close()})
}

export interface CompletePortableTask {
  path:string; databaseHash:string; tenantId:string; ownerId:string; token:string
  identity:InstallationIdentity; authenticator:RecoveryRecord
}
if(!isMainThread&&parentPort&&workerData?.kind==='metabase-confirm-portable-v1'){
  const port=parentPort,task=workerData.completion as CompletePortableTask
  void (async()=>{
    if(await hashBackupFile(task.path)!==task.databaseHash)throw new BackupError('INTEGRITY_FAILED')
    enrollRecoveredDevice(task.path,task.tenantId,task.ownerId,task.token,task.identity,task.authenticator)
    return true
  })().then(ok=>port.postMessage(ok),()=>port.postMessage(false)).finally(()=>port.close())
}

