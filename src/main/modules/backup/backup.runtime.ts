// src/main/modules/backup/backup.runtime.ts
import { createRecoveryAuthorization,isPortableAuthorizationToken,validatePortableEntitlement } from '../license/license.portable.service'
import { getExistingInstallationIdentity,signInstallationProof } from '../registration/registration.security'
import type { PortableRecoveryV1 } from '../../../shared/contracts/backup/backup-manifest'
import type { PortableBackupReadiness } from '../../../shared/contracts/backup/backup-control'
import {maintenance} from '../../platform/lifecycle/maintenance.gate'

import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import type { BackupControlStatus,BackupConfigurationRequest,BackupSettingsRequest,BackupRotationRequest } from '../../../shared/contracts/backup/backup-control'
import { DEFAULT_BACKUP_SETTINGS,type BackupSettings } from '../../../shared/contracts/backup/backup-settings'
import type { BackupProgress,BackupResult } from '../../../shared/contracts/backup/backup'
import { requireActiveLicenseWithDevice,licenseService } from '../license/license.service'
import { BackupJobs } from './backup.jobs'
import { BackupScheduler,type ScheduleState } from './backup.scheduler'
import { backupPaths,ensureBackupPaths,validateBackupDestination,checkBackupSpace } from './backup.local-paths'
import { loadEnrollment,saveEnrollment,assertEnrollmentLicense,type BackupEnrollment } from './backup.entitlement.store'
import { keyGeneration } from './backup.key-lifecycle'
import { decodeRecoveryKey } from './backup.keys'
import { readLocalBackupSettings,writeLocalBackupSettings } from './backup.settings.store'
import { loadCatalog,saveCatalog,pruneCatalog,type CatalogEntry } from './backup.catalog'
import { assertCurrentOwner } from './backup.access'
import { executeBackupWorker } from './backup.worker-client'
import { REVIEWED_BACKUP_TABLES } from './backup.reviewed-policy'
import { trustedBackupMigrations } from './recovery/recovery.bundle'
import { validateMigrationPrefix } from './recovery/recovery.migrations'
import { openBackupDb } from './backup.sqlite'
import { readMigrations } from './backup.manifest'
import { loadPreferences,savePreferences,type BackupPreferences } from './backup.preferences'
import { isRecoveryPending } from './recovery/recovery.gate'
function pathFailure(e:unknown):never{
  if(e instanceof Error&&e.message==='BACKUP_PATH_INVALID')throw e
  if(e&&typeof e==='object'&&'code' in e&&['ENOENT','ENOTDIR','EACCES','EPERM','EROFS'].includes(String(e.code)))throw new Error('BACKUP_PATH_INVALID')
  throw e
}
class BackupRuntime {
  async checkUpdateIdle(){await this.queue;if(this.jobs.busy||this.rotating)throw new Error('UPDATE_BUSY')}
  private jobs=new BackupJobs();private rotating=false;private scheduler:BackupScheduler|undefined;private enrollment:BackupEnrollment|null=null;private preferences:BackupPreferences|null=null;private schedulerGeneration=0;private schedule:ScheduleState={lastSuccessMs:0,lastAttemptMs:0};private history:CatalogEntry[]=[];private jobId:string|null=null;private progress:BackupProgress|null=null;private lastResult:BackupResult|null=null;private lastError:string|null=null;private queue=Promise.resolve();private stopped=false;private initializationFailed=false
  private serial<T>(fn:()=>Promise<T>):Promise<T>{const operation=this.queue.then(fn);this.queue=operation.then(()=>undefined,()=>undefined);return operation}
  async initialize():Promise<void>{return this.serial(async()=>{if(this.stopped)return;const p=backupPaths();const loaded=await loadEnrollment(p.configuration);if(!loaded){this.preferences=await loadPreferences(p.preferences);return}await ensureBackupPaths();const history=await loadCatalog(p.catalog);const schedule=(await readLocalBackupSettings(p.schedule)).schedule;this.enrollment=loaded;this.history=history;this.schedule=schedule;this.arm()}).catch(e=>{this.initializationFailed=true;throw e})}
  private arm(){this.scheduler?.stop();const generation=++this.schedulerGeneration;if(this.stopped||!this.enrollment||isRecoveryPending())return;this.scheduler=new BackupScheduler(()=>this.jobs.busy?{...(this.enrollment?.settings??DEFAULT_BACKUP_SETTINGS),enabled:false}:this.enrollment?.settings??DEFAULT_BACKUP_SETTINGS,()=>this.schedule,async()=>{const job=await this.serial(()=>{if(maintenance()||generation!==this.schedulerGeneration||this.jobs.busy||this.stopped||isRecoveryPending())throw new Error('BACKUP_SCHEDULE_STALE');return this.start(true)});await job.done},async s=>{await this.serial(async()=>{if(generation!==this.schedulerGeneration||this.stopped)return;const next={lastSuccessMs:Math.max(s.lastSuccessMs,this.schedule.lastSuccessMs),lastAttemptMs:Math.max(s.lastAttemptMs,this.schedule.lastAttemptMs)};await writeLocalBackupSettings(backupPaths().schedule,{version:1,settings:this.enrollment?.settings??DEFAULT_BACKUP_SETTINGS,schedule:next});this.schedule=next})},e=>{if(generation===this.schedulerGeneration&&!this.stopped&&!(e instanceof Error&&e.message==='BACKUP_SCHEDULE_STALE'))this.lastError='BACKUP_AUTOMATIC_FAILED'});this.scheduler.start()}
  private async portableRecovery(tenantId:string,deviceId:string,userId:string,token:string):Promise<PortableRecoveryV1|undefined>{
    if(!token.startsWith('MB1.')&&!isPortableAuthorizationToken(token))return undefined
    const {passwordRecoveryService}=await import('../password-recovery/password-recovery.service')
    const record=await passwordRecoveryService.readForPortableBackup({tenantId,deviceId,userId})
    if(!record)return undefined
    return {version:1,userId:record.userId,deviceId:record.deviceId,factorId:record.factorId,secret:record.secret,lastStep:record.lastStep}
  }
  private async archiveAuthorization(token:string,tenantId:string,deviceId:string):Promise<string>{
    if(isPortableAuthorizationToken(token)){
      validatePortableEntitlement(token,tenantId)
      return token
    }
    const identity=await getExistingInstallationIdentity()
    if(identity.deviceId!==deviceId)throw new Error('BACKUP_LICENSE_MISMATCH')
    return createRecoveryAuthorization(token,tenantId,identity,signInstallationProof)
  }
  private async portableReadiness(tenantId:string,deviceId:string,userId:string):Promise<PortableBackupReadiness>{
    let token:string
    try{
      const live=await licenseService.getActiveBackupAuthorization()
      if(live.claims.tenantId!==tenantId||live.deviceId!==deviceId||(!live.token.startsWith('MB1.')&&!isPortableAuthorizationToken(live.token)))return 'LICENSE_REQUIRED'
      if(isPortableAuthorizationToken(live.token))validatePortableEntitlement(live.token,tenantId)
      token=live.token
    }catch{return 'LICENSE_REQUIRED'}
    try{return await this.portableRecovery(tenantId,deviceId,userId,token)?'READY':'AUTHENTICATOR_REQUIRED'}
    catch{return 'AUTHENTICATOR_REQUIRED'}
  }
  status(tenantId:string,deviceId:string,licenseReady:boolean,userId?:string):Promise<BackupControlStatus>{return this.serial(async()=>{if(this.initializationFailed)throw new Error('BACKUP_INITIALIZATION_FAILED');const valid=this.enrollment?.tenantId===tenantId&&this.enrollment.deviceId===deviceId;const prefs=this.preferences?.tenantId===tenantId&&this.preferences.deviceId===deviceId?this.preferences.settings:DEFAULT_BACKUP_SETTINGS;const generation=valid?keyGeneration(this.enrollment!.recoveryKey):null;const history=this.history.filter(e=>e.tenantId===tenantId).slice(0,50).map(e=>({...e.result,keyStatus:e.keyGeneration===undefined||generation===null?'UNKNOWN' as const:e.keyGeneration===generation?'CURRENT' as const:'HISTORICAL' as const}));const portableReadiness=userId?await this.portableReadiness(tenantId,deviceId,userId):undefined;return {configured:valid,licenseReady,...(portableReadiness?{portableReadiness}:{}),settings:valid?{...this.enrollment!.settings}:{...prefs,enabled:false},running:valid&&this.jobs.busy,jobId:valid?this.jobId:null,progress:valid?this.progress:null,lastResult:valid&&this.lastResult?{...this.lastResult}:null,lastError:valid?this.lastError:null,history,keyGeneration:generation,keyChangedAt:valid?this.enrollment!.keyChangedAt??null:null,rotating:valid&&this.rotating}})}
  configure(actor:{tenantId:string;userId:string;deviceId:string},input:BackupConfigurationRequest,reauthorize:()=>Promise<void>):Promise<void>{return this.serial(async()=>{
    if(this.initializationFailed||this.stopped||this.jobs.busy||isRecoveryPending())throw new Error('BACKUP_BUSY')
    const {claims,deviceId,token}=await licenseService.getActiveBackupAuthorization();assertCurrentOwner(actor.tenantId,actor.userId)
    if(deviceId!==actor.deviceId||claims.tenantId!==actor.tenantId)throw new Error('BACKUP_LICENSE_MISMATCH')
    const p=await ensureBackupPaths(),old=await loadEnrollment(p.configuration)
    // No key rotation or replacement via setup. Existing recovery key remains authoritative.
    if(old||input.confirmed!==true)throw new Error('BACKUP_ALREADY_CONFIGURED')
    const prefs=await loadPreferences(p.preferences)
    if(!prefs||prefs.tenantId!==actor.tenantId||prefs.deviceId!==deviceId||!prefs.settings.destination)throw new Error('BACKUP_SETTINGS_REQUIRED')
    const destination=await validateBackupDestination(prefs.settings.destination).catch(pathFailure)
    const config:BackupEnrollment={version:1,tenantId:actor.tenantId,ownerId:actor.userId,deviceId,token,recoveryKey:input.recoveryKey,settings:{...prefs.settings,destination,enabled:input.enableAutomatic},lastObservedMs:Date.now(),keyChangedAt:Date.now()}
    assertEnrollmentLicense(config,claims,deviceId,token);assertCurrentOwner(actor.tenantId,actor.userId)
    const catalog=await loadCatalog(p.catalog);await reauthorize();if(isRecoveryPending())throw new Error('BACKUP_BUSY');await saveEnrollment(p.configuration,config)
    this.enrollment=config;this.history=catalog;this.lastError=null
    try{if(input.startNow||input.enableAutomatic)await this.start(false,reauthorize)}catch(e){this.lastError='BACKUP_FAILED';throw e}finally{this.arm()}
  })}
  updateSettings(actor:{tenantId:string;userId:string;deviceId:string},input:BackupSettingsRequest):Promise<void>{return this.serial(async()=>{
    if(this.initializationFailed||this.stopped||this.jobs.busy||isRecoveryPending())throw new Error('BACKUP_BUSY')
    const {claims,deviceId}=await requireActiveLicenseWithDevice()
    if(deviceId!==actor.deviceId||claims.tenantId!==actor.tenantId)throw new Error('BACKUP_LICENSE_MISMATCH')
    assertCurrentOwner(actor.tenantId,actor.userId)
    const p=await ensureBackupPaths(),old=await loadEnrollment(p.configuration)
    const destination=input.settings.destination?await validateBackupDestination(input.settings.destination).catch(pathFailure):''
    const settings:BackupSettings={...input.settings,destination}
    assertCurrentOwner(actor.tenantId,actor.userId)
    if(old){
      if(old.tenantId!==actor.tenantId||old.deviceId!==deviceId)throw new Error('BACKUP_LICENSE_MISMATCH')
      // Settings do not change key, token, owner, device or clock watermark.
      const config:BackupEnrollment={...old,settings};await saveEnrollment(p.configuration,config);this.enrollment=config
    }else{
      if(settings.enabled)throw new Error('BACKUP_KEY_CONFIRMATION_REQUIRED')
      const prefs:BackupPreferences={version:1,tenantId:actor.tenantId,deviceId,settings};await savePreferences(p.preferences,prefs);this.preferences=prefs
    }
    this.lastError=null;this.arm()
  })}
  reveal(actor:{tenantId:string;userId:string;deviceId:string},reauthorize:()=>Promise<void>):Promise<string>{return this.serial(async()=>{
    const config=this.enrollment;if(!config||this.stopped||isRecoveryPending()||config.tenantId!==actor.tenantId||config.deviceId!==actor.deviceId||this.rotating)throw new Error('BACKUP_NOT_CONFIGURED')
    const {claims,deviceId,token}=await licenseService.getActiveBackupAuthorization();assertEnrollmentLicense(config,claims,deviceId,token);assertCurrentOwner(actor.tenantId,actor.userId);await reauthorize();return config.recoveryKey
  })}
  rotate(actor:{tenantId:string;userId:string;deviceId:string},input:BackupRotationRequest,expectedGeneration:string|null,reauthorize:()=>Promise<void>):Promise<string>{return this.serial(async()=>{
    const current=this.enrollment
    if(!current||current.tenantId!==actor.tenantId||current.deviceId!==actor.deviceId||input.confirmed!==true||keyGeneration(current.recoveryKey)!==expectedGeneration||current.recoveryKey===input.recoveryKey)throw new Error('BACKUP_KEY_STALE')
    assertCurrentOwner(actor.tenantId,actor.userId)
    const job=await this.start(false,reauthorize,{...current,ownerId:actor.userId,recoveryKey:input.recoveryKey,keyChangedAt:Date.now()})
    return job.id
  })}
  protectionConfigured(tenantId:string,deviceId:string):Promise<boolean>{return this.serial(async()=>!!this.enrollment&&this.enrollment.tenantId===tenantId&&this.enrollment.deviceId===deviceId)}
  manual(actor:{tenantId:string;userId:string;deviceId:string},reauthorize:()=>Promise<void>):Promise<string>{return this.serial(async()=>{if(this.enrollment?.tenantId!==actor.tenantId||this.enrollment.deviceId!==actor.deviceId)throw new Error('BACKUP_NOT_CONFIGURED');assertCurrentOwner(actor.tenantId,actor.userId);return (await this.start(false,reauthorize)).id})}
  async manualVerified(actor:{tenantId:string;userId:string;deviceId:string},reauthorize:()=>Promise<void>):Promise<BackupResult>{
    const job=await this.serial(async()=>{
      if(this.enrollment?.tenantId!==actor.tenantId||this.enrollment.deviceId!==actor.deviceId)throw new Error('BACKUP_NOT_CONFIGURED')
      assertCurrentOwner(actor.tenantId,actor.userId);return this.start(false,reauthorize)
    });return job.done
  }
  private async start(automatic:boolean,reauthorize?:()=>Promise<void>,replacement?:BackupEnrollment){
    if(this.initializationFailed||this.stopped||this.jobs.busy||isRecoveryPending())throw new Error('BACKUP_BUSY')
    const config=this.enrollment;if(!config||automatic&&!config.settings.enabled)throw new Error('BACKUP_NOT_CONFIGURED')
    const p=await ensureBackupPaths(),{claims,deviceId,token}=await licenseService.getActiveBackupAuthorization()
    assertEnrollmentLicense(config,claims,deviceId,token);assertCurrentOwner(config.tenantId,replacement?.ownerId??config.ownerId)
    const destination=await validateBackupDestination(config.settings.destination).catch(pathFailure);await checkBackupSpace(p.source,p.privateRoot,destination)
    const db=openBackupDb(p.source,true);try{const migrations=trustedBackupMigrations();const applied=readMigrations(db);validateMigrationPrefix(applied,migrations);if(applied.length!==migrations.length)throw new Error('BACKUP_SCHEMA_MISMATCH')}finally{db.close()}
    if(this.history.length>=1000)throw new Error('BACKUP_CATALOG_LIMIT')
    const next={...(replacement??config),token,lastObservedMs:Date.now()}
    assertEnrollmentLicense(next,claims,deviceId,token)
    if(reauthorize)await reauthorize();if(this.stopped||isRecoveryPending())throw new Error('BACKUP_BUSY')
    // A rotation must never publish the new active key before a verified archive exists.
    if(!replacement){await saveEnrollment(p.configuration,next);this.enrollment=next}
    if(this.stopped||isRecoveryPending())throw new Error('BACKUP_BUSY')
    if(maintenance())throw Error("UPDATE_BUSY")
    const path=join(destination,'MetaBase_'+new Date().toISOString().replace(/[:.]/g,'-')+'_'+randomUUID()+'.mbbackup')
    this.progress=null;this.lastError=null;this.rotating=!!replacement
    const job=this.jobs.start(async(signal,report)=>{
      const key=decodeRecoveryKey(next.recoveryKey)
      try{
        const portableRecovery=await this.portableRecovery(next.tenantId,next.deviceId,next.ownerId,token)
        // Only a backup with the verified owner Authenticator carries a new
        // recovery grant. The source's stored MB1 is not replaced or reissued.
        const archiveToken=portableRecovery?await this.archiveAuthorization(token,next.tenantId,next.deviceId):token
        const result=await executeBackupWorker({source:p.source,privateRoot:p.privateRoot,destination:path,tenantId:next.tenantId,portableLicense:archiveToken,rootKey:key,reviewedTables:REVIEWED_BACKUP_TABLES,...(portableRecovery?{portableRecovery}:{})},signal,report)
        const entry:CatalogEntry={path,tenantId:next.tenantId,createdAt:result.createdAt,sha256:result.sha256,verified:true,automatic,protected:!automatic,result,keyGeneration:keyGeneration(next.recoveryKey)}
        const entries=[entry,...this.history];await saveCatalog(p.catalog,entries);this.history=entries
        if(replacement){
          // A cancelled or interrupted operation keeps the old configuration.
          if(signal.aborted||this.stopped||isRecoveryPending())throw new Error('BACKUP_CANCELLED')
          if(reauthorize)await reauthorize()
          const live=await licenseService.getActiveBackupAuthorization();assertEnrollmentLicense(next,live.claims,live.deviceId,live.token);assertCurrentOwner(next.tenantId,next.ownerId)
          if(signal.aborted||this.stopped||isRecoveryPending())throw new Error('BACKUP_CANCELLED')
          const committed={...next,token:live.token,lastObservedMs:Date.now(),keyChangedAt:Date.now()}
          await saveEnrollment(p.configuration,committed);this.enrollment=committed
        }
        this.lastResult=result
        if(automatic)this.history=await pruneCatalog(p.catalog,entries,entry,next.settings.retentionCount)
        else{const schedule={...this.schedule,lastSuccessMs:Date.now()};this.schedule=schedule;try{await writeLocalBackupSettings(p.schedule,{version:1,settings:next.settings,schedule})}catch{this.lastError='BACKUP_SCHEDULE_SAVE_FAILED'}}
        return result
      }catch(e){this.lastError=replacement?'BACKUP_ROTATION_FAILED':signal.aborted?'BACKUP_CANCELLED':'BACKUP_FAILED';throw e}
      finally{key.fill(0);this.jobId=null;this.rotating=false}
    },(_id,v)=>{this.progress=v})
    this.jobId=job.id;void job.done.catch(()=>undefined);return job
  }
  cancel(tenantId:string):boolean{return !this.rotating&&this.enrollment?.tenantId===tenantId&&this.jobId!==null&&this.jobs.cancel(this.jobId)}
  async stop(){this.stopped=true;this.schedulerGeneration++;this.scheduler?.stop();await this.queue;await this.jobs.stop();this.enrollment=null}
}
export const backupRuntime=new BackupRuntime()
