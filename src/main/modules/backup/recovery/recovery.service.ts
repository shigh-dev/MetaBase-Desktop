// src/main/modules/backup/recovery/recovery.service.ts

import { lstat } from 'node:fs/promises'
import { BackupError } from '../../../../shared/contracts/backup/backup'
import { createRecoveryWorkspace,type RecoveryWorkspace } from './recovery.transaction'
import { importLogicalBackup } from './recovery.import'
import { applyTrustedMigrations,type BundledMigration } from './recovery.migrations'
import { openBackupDb,assertDatabaseIntegrity,readSchema,limitDatabaseSize } from '../backup.sqlite'
import { inspectPolicyCoverage } from '../backup.policy'
import { verifyStagedOwner } from '../backup.owner'
import { verifyBackupLicense } from '../backup.license'
import { checkCancelled } from '../backup.security'
import type { RecordManifest } from '../backup.manifest'
export interface RecoveryTask {readonly input:string;readonly rootKey:Uint8Array;readonly privateRoot:string;readonly bundle:readonly BundledMigration[];readonly reviewedTables:readonly string[];readonly usernameNormalized:string;readonly password:string;readonly maxStagingBytes?:bigint}
export interface StagedRecovery {readonly workspace:RecoveryWorkspace;readonly manifest:RecordManifest;readonly ownerId:string}
// Internal only. Caller owns rate limiting, path selection, trusted migration bundle, owner/session
// checks for replacing an existing installation, and explicit user confirmation. Does NOT activate.
export async function stageRecovery(task:RecoveryTask,verify:(hash:string,password:string)=>Promise<boolean>,signal?:AbortSignal):Promise<StagedRecovery>{
  if(task.rootKey.byteLength!==32)throw new BackupError('FORMAT_INVALID');const info=await lstat(task.input);if(!info.isFile()||info.isSymbolicLink()||info.size<55)throw new BackupError('FORMAT_INVALID')
  const key=Buffer.from(task.rootKey);let workspace:RecoveryWorkspace|undefined
  try{workspace=await createRecoveryWorkspace(task.privateRoot);checkCancelled(signal)
    const m=await importLogicalBackup(task.input,key,workspace.database,task.bundle,new Set(task.reviewedTables),signal,task.maxStagingBytes);checkCancelled(signal)
    const db=openBackupDb(workspace.database,false);let ownerId:string
    try{if(task.maxStagingBytes!==undefined)limitDatabaseSize(db,task.maxStagingBytes);ownerId=await verifyStagedOwner(db,m.tenantId,task.usernameNormalized,task.password,verify);checkCancelled(signal);applyTrustedMigrations(db,task.bundle);inspectPolicyCoverage(readSchema(db));assertDatabaseIntegrity(db);verifyBackupLicense(m.portableLicense,m.tenantId)}finally{db.close()}
    if(m.portableRecovery && m.portableRecovery.userId!==ownerId)throw new BackupError('AUTHENTICATION_FAILED');checkCancelled(signal);return {workspace,manifest:m,ownerId}
  }catch(e){await workspace?.dispose();throw e}finally{key.fill(0)}
}
