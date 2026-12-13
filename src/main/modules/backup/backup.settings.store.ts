// src/main/modules/backup/backup.settings.store.ts

import { lstat,readFile,open,rename,unlink } from 'node:fs/promises'
import { dirname,join,isAbsolute } from 'node:path'
import { randomUUID } from 'node:crypto'
import { DEFAULT_BACKUP_SETTINGS,isBackupSettings,type BackupSettings } from '../../../shared/contracts/backup/backup-settings'
import type { ScheduleState } from './backup.scheduler'
export interface LocalBackupSettings { readonly version:1;readonly settings:BackupSettings;readonly schedule:ScheduleState }
function validate(v:unknown):v is LocalBackupSettings{
  if(!v||typeof v!=='object')return false;const x=v as LocalBackupSettings
  return x.version===1&&isBackupSettings(x.settings)&&(!x.settings.destination||isAbsolute(x.settings.destination))&&!!x.schedule&&Number.isSafeInteger(x.schedule.lastSuccessMs)&&x.schedule.lastSuccessMs>=0&&Number.isSafeInteger(x.schedule.lastAttemptMs)&&x.schedule.lastAttemptMs>=0
}
export async function readLocalBackupSettings(path:string):Promise<LocalBackupSettings>{
  try{const s=await lstat(path);if(!s.isFile()||s.isSymbolicLink()||s.size>32768)throw new Error('BACKUP_SETTINGS_INVALID');const value:unknown=JSON.parse(await readFile(path,'utf8'));if(!validate(value))throw new Error('BACKUP_SETTINGS_INVALID');return value}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;return {version:1,settings:{...DEFAULT_BACKUP_SETTINGS},schedule:{lastSuccessMs:0,lastAttemptMs:0}}}
}
// Single main-process writer; storage path is application-owned, outside restored data.
export async function writeLocalBackupSettings(path:string,value:LocalBackupSettings):Promise<void>{
  if(!validate(value))throw new Error('BACKUP_SETTINGS_INVALID');const tmp=join(dirname(path),'.backup-settings-'+randomUUID()+'.partial');const f=await open(tmp,'wx',0o600)
  try{try{await f.writeFile(JSON.stringify(value),'utf8');await f.sync()}finally{await f.close()}await rename(tmp,path)}finally{await unlink(tmp).catch(()=>undefined)}
}
