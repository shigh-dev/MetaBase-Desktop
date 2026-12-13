// src/main/modules/backup/backup.runtime.ts

import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import type { BackupControlStatus,BackupConfigurationRequest,BackupSettingsRequest } from '../../../shared/contracts/backup/backup-control'
import { DEFAULT_BACKUP_SETTINGS,type BackupSettings } from '../../../shared/contracts/backup/backup-settings'
import type { BackupProgress,BackupResult } from '../../../shared/contracts/backup/backup'
import { requireActiveLicenseWithDevice,licenseService } from '../license/license.service'
import { BackupJobs } from './backup.jobs'
import { BackupScheduler,type ScheduleState } from './backup.scheduler'
import { backupPaths,ensureBackupPaths,validateBackupDestination,checkBackupSpace } from './backup.local-paths'
import { loadEnrollment,saveEnrollment,assertEnrollmentLicense,type BackupEnrollment } from './backup.entitlement.store'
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
class BackupRuntime {
  private jobs=new BackupJobs();private scheduler:BackupScheduler|undefined;private enrollment:BackupEnrollment|null=null;private preferences:BackupPreferences|null=null;private schedulerGeneration=0;private schedule:ScheduleState={lastSuccessMs:0,lastAttemptMs:0};private history:CatalogEntry[]=[];private jobId:string|null=null;private progress:BackupProgress|null=null;private lastResult:BackupResult|null=null;private lastError:string|null=null;private queue=Promise.resolve();private stopped=false;private initializationFailed=false
  private serial<T>(fn:()=>Promise<T>):Promise<T>{const operation=this.queue.then(fn);this.queue=operation.then(()=>undefined,()=>undefined);return operation}
  async initialize():Promise<void>{return this.serial(async()=>{if(this.stopped)return;const p=backupPaths();const loaded=await loadEnrollment(p.configuration);if(!loaded){this.preferences=await loadPreferences(p.preferences);return}await ensureBackupPaths();const history=await loadCatalog(p.catalog);const schedule=(await readLocalBackupSettings(p.schedule)).schedule;this.enrollment=loaded;this.history=history;this.schedule=schedule;this.arm()}).catch(e=>{this.initializationFailed=true;throw e})}
  private arm(){this.scheduler?.stop();const generation=++this.schedulerGeneration;if(this.stopped||!this.enrollment||isRecoveryPending())return;this.scheduler=new BackupScheduler(()=>this.jobs.busy?{...(this.enrollment?.settings??DEFAULT_BACKUP_SETTINGS),enabled:false}:this.enrollment?.settings??DEFAULT_BACKUP_SETTINGS,()=>this.schedule,async()=>{const job=await this.serial(()=>{if(generation!==this.schedulerGeneration)throw new Error('BACKUP_SCHEDULE_STALE');return this.start(true)});await job.done},async s=>{await this.serial(async()=>{if(generation!==this.schedulerGeneration||this.stopped)return;const next={lastSuccessMs:Math.max(s.lastSuccessMs,this.schedule.lastSuccessMs),lastAttemptMs:Math.max(s.lastAttemptMs,this.schedule.lastAttemptMs)};await writeLocalBackupSettings(backupPaths().schedule,{version:1,settings:this.enrollment?.settings??DEFAULT_BACKUP_SETTINGS,schedule:next});this.schedule=next})},()=>{this.lastError='BACKUP_AUTOMATIC_FAILED'});this.scheduler.start()}
  status(tenantId:string,deviceId:string,licenseReady:boolean):Promise<BackupControlStatus>{return this.serial(async()=>{if(this.initializationFailed)throw new Error('BACKUP_INITIALIZATION_FAILED');const valid=this.enrollment?.tenantId===tenantId&&this.enrollment.deviceId===deviceId;const prefs=this.preferences?.tenantId===tenantId&&this.preferences.deviceId===deviceId?this.preferences.settings:DEFAULT_BACKUP_SETTINGS;const history=this.history.filter(e=>e.tenantId===tenantId).slice(0,50).map(e=>({...e.result}));return {configured:valid,licenseReady,settings:{...(valid?this.enrollment!.settings:prefs)},running:valid&&this.jobs.busy,jobId:valid?this.jobId:null,progress:valid?this.progress:null,lastResult:valid&&this.lastResult?{...this.lastResult}:null,lastError:valid?this.lastError:null,history}})}
  configure(actor:{tenantId:string;userId:string;deviceId:string},input:BackupConfigurationRequest,reauthorize:()=>Promise<void>):Promise<void>{return this.serial(async()=>{
    if(this.initializationFailed||this.stopped||this.jobs.busy||isRecoveryPending())throw new Error('BACKUP_BUSY')
    const {claims,deviceId,token}=await licenseService.getActiveBackupAuthorization();assertCurrentOwner(actor.tenantId,actor.userId)
    if(deviceId!==actor.deviceId||claims.tenantId!==actor.tenantId)throw new Error('BACKUP_LICENSE_MISMATCH')
    const p=await ensureBackupPaths(),old=await loadEnrollment(p.configuration)
    // No key rotation or replacement via setup. Existing recovery key remains authoritative.
    if(old)throw new Error('BACKUP_ALREADY_CONFIGURED')
    const prefs=await loadPreferences(p.preferences)
    if(!prefs||prefs.tenantId!==actor.tenantId||prefs.deviceId!==deviceId||!prefs.settings.destination)throw new Error('BACKUP_SETTINGS_REQUIRED')
    const destination=await validateBackupDestination(prefs.settings.destination)
    const config:BackupEnrollment={version:1,tenantId:actor.tenantId,ownerId:actor.userId,deviceId,token,recoveryKey:input.recoveryKey,settings:{...prefs.settings,destination},lastObservedMs:Date.now()}
    assertEnrollmentLicense(config,claims,deviceId,token);assertCurrentOwner(actor.tenantId,actor.userId)
    const catalog=await loadCatalog(p.catalog);await reauthorize();if(isRecoveryPending())throw new Error('BACKUP_BUSY');await saveEnrollment(p.configuration,config)
    this.enrollment=config;this.history=catalog;this.lastError=null;this.arm()
    if(input.startNow)await this.start(false,reauthorize)
  })}
  updateSettings(actor:{tenantId:string;userId:string;deviceId:string},input:BackupSettingsRequest):Promise<void>{return this.serial(async()=>{
    if(this.initializationFailed||this.stopped||this.jobs.busy||isRecoveryPending())throw new Error('BACKUP_BUSY')
    const {claims,deviceId}=await requireActiveLicenseWithDevice()
    if(deviceId!==actor.deviceId||claims.tenantId!==actor.tenantId)throw new Error('BACKUP_LICENSE_MISMATCH')
    assertCurrentOwner(actor.tenantId,actor.userId)
    const p=await ensureBackupPaths(),old=await loadEnrollment(p.configuration)
    const destination=input.settings.destination?await validateBackupDestination(input.settings.destination):''
    const settings:BackupSettings={...input.settings,destination}
    assertCurrentOwner(actor.tenantId,actor.userId)
    if(old){
      if(old.tenantId!==actor.tenantId||old.deviceId!==deviceId)throw new Error('BACKUP_LICENSE_MISMATCH')
      // Settings do not change key, token, owner, device or clock watermark.
      const config:BackupEnrollment={...old,settings};await saveEnrollment(p.configuration,config);this.enrollment=config
    }else{
      const prefs:BackupPreferences={version:1,tenantId:actor.tenantId,deviceId,settings};await savePreferences(p.preferences,prefs);this.preferences=prefs
    }
    this.lastError=null;this.arm()
  })}
  manual(actor:{tenantId:string;userId:string;deviceId:string},reauthorize:()=>Promise<void>):Promise<string>{return this.serial(async()=>{if(this.enrollment?.tenantId!==actor.tenantId||this.enrollment.deviceId!==actor.deviceId)throw new Error('BACKUP_NOT_CONFIGURED');assertCurrentOwner(actor.tenantId,actor.userId);return (await this.start(false,reauthorize)).id})}
  async manualVerified(actor:{tenantId:string;userId:string;deviceId:string},reauthorize:()=>Promise<void>):Promise<BackupResult>{
    const job=await this.serial(async()=>{
      if(this.enrollment?.tenantId!==actor.tenantId||this.enrollment.deviceId!==actor.deviceId)throw new Error('BACKUP_NOT_CONFIGURED')
      assertCurrentOwner(actor.tenantId,actor.userId);return this.start(false,reauthorize)
    });return job.done
  }
  private async start(automatic:boolean,reauthorize?:()=>Promise<void>){if(this.initializationFailed||this.stopped||this.jobs.busy||isRecoveryPending())throw new Error('BACKUP_BUSY');const config=this.enrollment;if(!config||automatic&&!config.settings.enabled)throw new Error('BACKUP_NOT_CONFIGURED');const p=await ensureBackupPaths();const {claims,deviceId,token}=await licenseService.getActiveBackupAuthorization();assertEnrollmentLicense(config,claims,deviceId,token);assertCurrentOwner(config.tenantId,config.ownerId);const destination=await validateBackupDestination(config.settings.destination);await checkBackupSpace(p.source,p.privateRoot,destination);const db=openBackupDb(p.source,true);try{const migrations=trustedBackupMigrations();const applied=readMigrations(db);validateMigrationPrefix(applied,migrations);if(applied.length!==migrations.length)throw new Error('BACKUP_SCHEMA_MISMATCH')}finally{db.close()}if(this.history.length>=1000)throw new Error('BACKUP_CATALOG_LIMIT');const next={...config,token,lastObservedMs:Date.now()};await saveEnrollment(p.configuration,next);this.enrollment=next;if(reauthorize)await reauthorize();if(isRecoveryPending())throw new Error('BACKUP_BUSY');const path=join(destination,'MetaBase_'+new Date().toISOString().replace(/[:.]/g,'-')+'_'+randomUUID()+'.mbbackup');this.progress=null;this.lastError=null;const job=this.jobs.start(async(signal,report)=>{const key=decodeRecoveryKey(config.recoveryKey);try{const result=await executeBackupWorker({source:p.source,privateRoot:p.privateRoot,destination:path,tenantId:config.tenantId,portableLicense:token,rootKey:key,reviewedTables:REVIEWED_BACKUP_TABLES},signal,report);const entry:CatalogEntry={path,tenantId:config.tenantId,createdAt:result.createdAt,sha256:result.sha256,verified:true,automatic,protected:!automatic,result};const entries=[entry,...this.history];await saveCatalog(p.catalog,entries);this.history=entries;this.lastResult=result;if(automatic)this.history=await pruneCatalog(p.catalog,entries,entry,config.settings.retentionCount);else{const schedule={...this.schedule,lastSuccessMs:Date.now()};await writeLocalBackupSettings(p.schedule,{version:1,settings:config.settings,schedule});this.schedule=schedule}return result}catch(e){this.lastError=signal.aborted?'BACKUP_CANCELLED':'BACKUP_FAILED';throw e}finally{key.fill(0);this.jobId=null}},(_id,v)=>{this.progress=v});this.jobId=job.id;void job.done.catch(()=>undefined);return job}
  cancel(tenantId:string):boolean{return this.enrollment?.tenantId===tenantId&&this.jobId!==null&&this.jobs.cancel(this.jobId)}
  async stop(){this.stopped=true;this.schedulerGeneration++;this.scheduler?.stop();await this.queue;await this.jobs.stop();this.enrollment=null}
}
export const backupRuntime=new BackupRuntime()
