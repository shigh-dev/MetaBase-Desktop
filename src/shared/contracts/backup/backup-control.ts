// src/shared/contracts/backup/backup-control.ts
import type { BackupProgress, BackupResult } from './backup'
import { isBackupSettings, type BackupSettings } from './backup-settings'
export const BACKUP_CONTROL_POLICY = 'backup.owner' as const
export const BACKUP_CONTROL = Object.freeze({STATUS:'backup.status',DESTINATION:'backup.destination',GENERATE_KEY:'backup.generate-key',CONFIGURE:'backup.configure',ROTATE_KEY:'backup.rotate-key',REVEAL_KEY:'backup.reveal-key',COPY_KEY:'backup.copy-key',DISCARD_KEY:'backup.discard-key',UPDATE_SETTINGS:'backup.update-settings',START:'backup.start',CANCEL:'backup.cancel'} as const)
export type BackupKeyPurpose = 'setup' | 'rotate'
export interface BackupKeyRequest { password:string; purpose:BackupKeyPurpose }
export interface BackupConfigurationRequest { recoveryKey:string; password:string; confirmed:true; startNow:boolean; enableAutomatic:boolean }
export interface BackupRotationRequest { recoveryKey:string; password:string; confirmed:true }
export interface BackupSettingsRequest {settings:BackupSettings}
export function isBackupSettingsRequest(v:unknown):v is BackupSettingsRequest{return record(v)&&Object.keys(v).length===1&&isBackupSettings(v.settings)}
export interface BackupKeyDisplay { recoveryKey:string; copyToken:string }
export interface BackupCopyRequest { copyToken:string }
export function isBackupCopyRequest(v:unknown):v is BackupCopyRequest{return record(v)&&Object.keys(v).length===1&&typeof v.copyToken==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v.copyToken)}
export const BACKUP_CONTROL_ERROR_CODES=['BACKUP_COPY_EXPIRED','BACKUP_CLIPBOARD_FAILED','BACKUP_KEY_CONFIRMATION_REQUIRED','BACKUP_KEY_STALE','BACKUP_ALREADY_CONFIGURED','BACKUP_NOT_CONFIGURED','BACKUP_SETTINGS_REQUIRED','BACKUP_PATH_INVALID','BACKUP_SPACE_INSUFFICIENT','BACKUP_LICENSE_MISMATCH','BACKUP_LICENSE_INVALID','BACKUP_SCHEMA_MISMATCH','BACKUP_CATALOG_LIMIT','BACKUP_PROTECTION_UNAVAILABLE'] as const
export type BackupControlErrorCode=typeof BACKUP_CONTROL_ERROR_CODES[number]
export interface BackupPasswordRequest {password:string}
export interface BackupHistoryResult extends BackupResult {keyStatus:'CURRENT'|'HISTORICAL'|'UNKNOWN'}
export type PortableBackupReadiness = 'READY' | 'LICENSE_REQUIRED' | 'AUTHENTICATOR_REQUIRED'
export interface BackupControlStatus {portableReadiness?:PortableBackupReadiness;configured:boolean;licenseReady:boolean;settings:BackupSettings;running:boolean;jobId:string|null;progress:BackupProgress|null;lastResult:BackupResult|null;lastError:string|null;history:readonly BackupHistoryResult[];keyGeneration:string|null;keyChangedAt:number|null;rotating:boolean}
function record(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v)}
export function isBackupEmpty(v:unknown):v is Record<string,never>{return record(v)&&Object.keys(v).length===0}
export function isBackupPassword(v:unknown):v is BackupPasswordRequest{return record(v)&&Object.keys(v).length===1&&typeof v.password==='string'&&v.password.length>0&&v.password.length<=1024}
export function isBackupKeyRequest(v:unknown):v is BackupKeyRequest{return record(v)&&Object.keys(v).length===2&&(v.purpose==='setup'||v.purpose==='rotate')&&isBackupPassword({password:v.password})}
function confirmedKey(v:Record<string,unknown>):boolean{return v.confirmed===true&&typeof v.recoveryKey==='string'&&/^MBRK1-[A-Za-z0-9_-]{43}$/.test(v.recoveryKey)&&isBackupPassword({password:v.password})}
export function isBackupConfiguration(v:unknown):v is BackupConfigurationRequest{return record(v)&&Object.keys(v).length===5&&confirmedKey(v)&&typeof v.startNow==='boolean'&&typeof v.enableAutomatic==='boolean'}
export function isBackupRotation(v:unknown):v is BackupRotationRequest{return record(v)&&Object.keys(v).length===3&&confirmedKey(v)}
