// src/main/modules/backup/backup.preferences.ts
import { UUID_PATTERN } from '../../../shared/contracts/license-portable'
import { isBackupSettings, type BackupSettings } from '../../../shared/contracts/backup/backup-settings'
import { readProtectedJson, writeProtectedJson } from './backup.protector'
export interface BackupPreferences { version:1; tenantId:string; deviceId:string; settings:BackupSettings }
function parse(value:unknown):BackupPreferences {
  if(!value||typeof value!=='object'||Array.isArray(value)) throw new Error('BACKUP_SETTINGS_INVALID')
  const v=value as BackupPreferences
  if(Object.keys(v).length!==4||v.version!==1||typeof v.tenantId!=='string'||!UUID_PATTERN.test(v.tenantId)||typeof v.deviceId!=='string'||!UUID_PATTERN.test(v.deviceId)||!isBackupSettings(v.settings)) throw new Error('BACKUP_SETTINGS_INVALID')
  return v
}
export async function loadPreferences(path:string):Promise<BackupPreferences|null>{const v=await readProtectedJson(path);return v===null?null:parse(v)}
export async function savePreferences(path:string,value:BackupPreferences):Promise<void>{await writeProtectedJson(path,parse(value))}
