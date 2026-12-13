// src/shared/contracts/backup/backup-control.ts

import type { BackupProgress, BackupResult } from './backup'
import { isBackupSettings, type BackupSettings } from './backup-settings'
export const BACKUP_CONTROL_POLICY = 'backup.owner' as const
export const BACKUP_CONTROL = Object.freeze({STATUS:'backup.status',DESTINATION:'backup.destination',GENERATE_KEY:'backup.generate-key',CONFIGURE:'backup.configure',UPDATE_SETTINGS:'backup.update-settings',START:'backup.start',CANCEL:'backup.cancel'} as const)
export interface BackupConfigurationRequest {recoveryKey:string;password:string;startNow?:boolean}
export interface BackupSettingsRequest {settings:BackupSettings}
export function isBackupSettingsRequest(v:unknown):v is BackupSettingsRequest{return record(v)&&Object.keys(v).length===1&&isBackupSettings(v.settings)}
export interface BackupPasswordRequest {password:string}
export interface BackupControlStatus {configured:boolean;licenseReady:boolean;settings:BackupSettings;running:boolean;jobId:string|null;progress:BackupProgress|null;lastResult:BackupResult|null;lastError:string|null;history:readonly BackupResult[]}
function record(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v)}
export function isBackupEmpty(v:unknown):v is Record<string,never>{return record(v)&&Object.keys(v).length===0}
export function isBackupPassword(v:unknown):v is BackupPasswordRequest{return record(v)&&Object.keys(v).length===1&&typeof v.password==='string'&&v.password.length>0&&v.password.length<=1024}
export function isBackupConfiguration(v:unknown):v is BackupConfigurationRequest{return record(v)&&Object.keys(v).every(k=>['recoveryKey','password','startNow'].includes(k))&&(v.startNow===undefined||typeof v.startNow==='boolean')&&typeof v.recoveryKey==='string'&&/^MBRK1-[A-Za-z0-9_-]{43}$/.test(v.recoveryKey)&&isBackupPassword({password:v.password})}
