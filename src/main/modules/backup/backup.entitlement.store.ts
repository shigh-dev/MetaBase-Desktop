// src/main/modules/backup/backup.entitlement.store.ts

import type { LicenseClaimsV1 } from '../../../shared/contracts/license'
import { UUID_PATTERN } from '../../../shared/contracts/license-portable'
import { isBackupSettings, type BackupSettings } from '../../../shared/contracts/backup/backup-settings'
import { verifyBackupLicense,verifyLiveBackupLicense } from './backup.license'
import { decodeRecoveryKey } from './backup.keys'
import { readProtectedJson,writeProtectedJson } from './backup.protector'
export interface BackupEnrollment {version:1;tenantId:string;ownerId:string;deviceId:string;token:string;recoveryKey:string;settings:BackupSettings;lastObservedMs:number;keyChangedAt?:number}
// Renewing an active license for the same installation does not rotate the recovery key.
// The old signed token is checked as historical evidence, not as current authorization.
export function assertEnrollmentLicense(config:BackupEnrollment,active:LicenseClaimsV1,deviceId:string,token:string,now=Date.now()):void{
  const old=verifyBackupLicense(config.token,config.tenantId)
  const current=verifyLiveBackupLicense(token,config.tenantId,{installationIdHash:active.installationIdHash,publicKeyFingerprint:active.devicePublicKeyFingerprint},now,config.lastObservedMs)
  if(config.deviceId!==deviceId||active.tenantId!==config.tenantId||current.licenseId!==active.licenseId||old.tenantId!==current.tenantId||('installationIdHash' in old&&(old.installationIdHash!==active.installationIdHash||old.devicePublicKeyFingerprint!==active.devicePublicKeyFingerprint)))throw new Error('BACKUP_LICENSE_MISMATCH')
}
function parse(v:unknown):BackupEnrollment{if(!v||typeof v!=='object')throw new Error('BACKUP_VAULT_INVALID');const x=v as BackupEnrollment;if(Object.keys(x).some(k=>!['version','tenantId','ownerId','deviceId','token','recoveryKey','settings','lastObservedMs','keyChangedAt'].includes(k))||Object.keys(x).length!==(x.keyChangedAt===undefined?8:9)||x.version!==1||![x.tenantId,x.ownerId,x.deviceId].every(v=>typeof v==='string'&&UUID_PATTERN.test(v))||typeof x.token!=='string'||x.token.length>8192||typeof x.recoveryKey!=='string'||!isBackupSettings(x.settings)||!Number.isSafeInteger(x.lastObservedMs)||x.lastObservedMs<0||(x.keyChangedAt!==undefined&&(!Number.isSafeInteger(x.keyChangedAt)||x.keyChangedAt<=0)))throw new Error('BACKUP_VAULT_INVALID');decodeRecoveryKey(x.recoveryKey).fill(0);return x}
export async function loadEnrollment(path:string){const v=await readProtectedJson(path);return v===null?null:parse(v)}
export async function saveEnrollment(path:string,value:BackupEnrollment){await writeProtectedJson(path,parse(value))}
