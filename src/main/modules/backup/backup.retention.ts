// src/main/modules/backup/backup.retention.ts

import { isAbsolute,dirname,resolve,basename } from 'node:path'
import { lstat,unlink,realpath } from 'node:fs/promises'
import { hashBackupFile } from './backup.verification'
export interface ManagedBackup {readonly path:string;readonly createdAt:string;readonly sha256:string;readonly verified:boolean;readonly automatic:boolean;readonly protected:boolean}
// Only a trusted local catalog may supply entries. No wildcard deletion or directory scanning.
export function planRetention(entries:readonly ManagedBackup[],keep:number):ManagedBackup[]{
  if(!Number.isInteger(keep)||keep<1||keep>365)throw new Error('BACKUP_RETENTION_INVALID')
  const good=entries.filter(x=>x.verified&&Number.isFinite(Date.parse(x.createdAt))&&/^[a-f0-9]{64}$/.test(x.sha256)).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)||a.path.localeCompare(b.path))
  const grouped=new Map<string,ManagedBackup[]>();for(const x of good){const key=resolve(x.path);const group=grouped.get(key)??[];group.push(x);grouped.set(key,group)}
  const distinct=[...grouped.values()].map(group=>group.length===1?group[0]:{...group[0],protected:true}).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt))
  // Keep latest verified file, even if manual; manual and protected backups are never removed.
  return distinct.slice(keep).filter(x=>x.automatic&&!x.protected)
}
export async function removeVerifiedManagedBackup(root:string,entry:ManagedBackup):Promise<void>{
  if(!isAbsolute(root)||!isAbsolute(entry.path)||!entry.verified||!entry.automatic||entry.protected||!basename(entry.path).endsWith('.mbbackup')||resolve(dirname(entry.path))!==resolve(root)||await realpath(dirname(entry.path))!==await realpath(root))throw new Error('BACKUP_RETENTION_REFUSED')
  const before=await lstat(entry.path);if(!before.isFile()||before.isSymbolicLink()||await hashBackupFile(entry.path)!==entry.sha256)throw new Error('BACKUP_RETENTION_REFUSED')
  const after=await lstat(entry.path);if(before.ino!==after.ino||before.dev!==after.dev||before.size!==after.size||before.mtimeMs!==after.mtimeMs||after.isSymbolicLink())throw new Error('BACKUP_RETENTION_REFUSED');await unlink(entry.path)
}
