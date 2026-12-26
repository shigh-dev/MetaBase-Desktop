// src/shared/contracts/backup/backup-inspection.ts
import { UUID_PATTERN } from '../license-portable'
import { isAuthUsername,isAuthPasswordInput,isAuthLoginRequest } from '../auth'
export const BACKUP_INSPECTION_METHOD = 'backup.inspect' as const
export interface BackupInspectionRequest { username:string; password:string; recoveryKey:string; restoreNew?:boolean; selectionId?:string; confirmed?:true }
export type BackupInspectionResult = {status:'CANCELLED'} | {status:'RESTORE_PREPARED'} | {status:'CODE_REQUIRED';challengeId:string} | {status:'VERIFIED';createdAt:string;recordCount:string;tableCount:number;mediaIncluded:false;activationAvailable:false} | {status:'FAILED';reason:'INVALID_BACKUP'|'UNAVAILABLE'|'INSUFFICIENT_SPACE'|'RATE_LIMITED'|'BUSY'|'NOT_EMPTY'|'DEVICE_LICENSE_REQUIRED'|'ORIGINAL_IDENTITY_UNAVAILABLE'|'AUTHENTICATOR_REQUIRED'|'INVALID_CODE'|'CHALLENGE_EXPIRED'}
export function isBackupInspectionRequest(v:unknown):v is BackupInspectionRequest {
  if(!v||typeof v!=='object'||Array.isArray(v))return false
  const x=v as Record<string,unknown>
  return Object.keys(x).every(k=>['username','password','recoveryKey','restoreNew','selectionId','confirmed'].includes(k))&&(x.selectionId===undefined||typeof x.selectionId==='string'&&UUID_PATTERN.test(x.selectionId))&&(x.restoreNew===undefined||typeof x.restoreNew==='boolean')&&(x.confirmed===undefined||x.confirmed===true)&&(!x.restoreNew||(x.confirmed===true&&typeof x.selectionId==='string'))&&isAuthUsername(x.username)&&isAuthPasswordInput(x.password)&&typeof x.recoveryKey==='string'&&/^MBRK1-[A-Za-z0-9_-]{43}$/.test(x.recoveryKey)
}

export const BACKUP_LOCAL_RESTORE_METHOD = 'backup.restore-local' as const
export interface BackupLocalRestoreRequest extends BackupInspectionRequest { currentPassword:string; confirmed:true }
export function isBackupLocalRestoreRequest(v:unknown):v is BackupLocalRestoreRequest {
  if(!v||typeof v!=='object'||Array.isArray(v))return false
  const x=v as Record<string,unknown>
  return Object.keys(x).every(k=>['username','password','recoveryKey','currentPassword','confirmed','selectionId'].includes(k))&&x.confirmed===true&&isAuthPasswordInput(x.currentPassword)&&isBackupInspectionRequest({username:x.username,password:x.password,recoveryKey:x.recoveryKey,selectionId:x.selectionId})
}

// Pre-login endpoints accept credentials only, never an arbitrary file or directory path.
export const BACKUP_SELECT_METHOD='backup.select-file' as const
export const BACKUP_PRELOGIN_EXPORT_METHOD='backup.prelogin-export' as const
export const BACKUP_PRELOGIN_RESTORE_METHOD='backup.prelogin-restore' as const
export interface BackupFileSelection {selectionId:string;name:string}
export interface BackupPreloginRestoreRequest extends BackupInspectionRequest {currentUsername:string;currentPassword:string;confirmed:true;selectionId:string}
export function isBackupPreloginRestoreRequest(v:unknown):v is BackupPreloginRestoreRequest {
 if(!v||typeof v!=='object'||Array.isArray(v))return false
 const x=v as Record<string,unknown>
 return Object.keys(x).length===7&&Object.keys(x).every(k=>['username','password','recoveryKey','currentUsername','currentPassword','confirmed','selectionId'].includes(k))&&x.confirmed===true&&isAuthLoginRequest({username:x.currentUsername,password:x.currentPassword})&&isBackupInspectionRequest({username:x.username,password:x.password,recoveryKey:x.recoveryKey,selectionId:x.selectionId})&&typeof x.selectionId==='string'
}

export type BackupPreloginExportResult = {status:'CREATED';result:import('./backup').BackupResult}|{status:'FAILED';reason:'BUSY'|'UNAVAILABLE'|'SETUP_REQUIRED'}

export const BACKUP_CONFIRM_PORTABLE_METHOD = 'backup.confirm-portable' as const
export const BACKUP_CANCEL_PORTABLE_METHOD = 'backup.cancel-portable' as const
export interface BackupPortableConfirmation { challengeId:string; code:string }
export interface BackupPortableCancellation { challengeId:string }
export function isBackupPortableConfirmation(v:unknown):v is BackupPortableConfirmation {
  if(!v||typeof v!=='object'||Array.isArray(v))return false
  const x=v as Record<string,unknown>
  return Object.keys(x).length===2&&typeof x.challengeId==='string'&&UUID_PATTERN.test(x.challengeId)&&typeof x.code==='string'&&/^[0-9]{6}$/.test(x.code)
}
export function isBackupPortableCancellation(v:unknown):v is BackupPortableCancellation {
  if(!v||typeof v!=='object'||Array.isArray(v))return false
  const x=v as Record<string,unknown>
  return Object.keys(x).length===1&&typeof x.challengeId==='string'&&UUID_PATTERN.test(x.challengeId)
}
