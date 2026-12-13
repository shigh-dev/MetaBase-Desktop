// src/main/modules/backup/backup.storage.ts

import { open, link, unlink } from 'node:fs/promises'
import { dirname, basename, join, isAbsolute } from 'node:path'
import { randomUUID } from 'node:crypto'
import { BackupError } from '../../../shared/contracts/backup/backup'
import { checkCancelled } from './backup.security'
// Publish only after verification. Hard-link publication is no-clobber and atomic on supported local volumes.
// Filesystems without hard links fail safely; removable-volume fallback is a later integration task.
export async function publishVerifiedBackup(destination:string,bytes:AsyncIterable<Buffer>,verify:(temp:string)=>Promise<void>,signal?:AbortSignal):Promise<void>{
  if(!isAbsolute(destination)||!basename(destination).endsWith('.mbbackup'))throw new BackupError('FORMAT_INVALID')
  const temp=join(dirname(destination),'.mbbackup-'+randomUUID()+'.partial');const handle=await open(temp,'wx',0o600);let closed=false
  try{for await(const b of bytes){checkCancelled(signal);let p=0;while(p<b.length){const r=await handle.write(b,p,b.length-p,null);if(!r.bytesWritten)throw new BackupError('INTEGRITY_FAILED');p+=r.bytesWritten}}await handle.sync();await handle.close();closed=true;checkCancelled(signal);await verify(temp);checkCancelled(signal);await link(temp,destination)}finally{if(!closed)await handle.close().catch(()=>undefined);await unlink(temp).catch(()=>undefined)}
}
