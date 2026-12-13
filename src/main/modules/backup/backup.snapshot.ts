// src/main/modules/backup/backup.snapshot.ts

import { mkdtemp, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { BackupError } from '../../../shared/contracts/backup/backup'
import { checkCancelled } from './backup.security'
export interface SnapshotWriter { backup(destination:string):Promise<unknown> }
// Caller supplies trusted private directory and a read-only, application-owned SQLite handle.
// Snapshot is temporary; never published as a backup artifact.
export async function withBackupSnapshot<T>(source:SnapshotWriter,privateRoot:string,consume:(path:string)=>Promise<T>,signal?:AbortSignal):Promise<T>{
  checkCancelled(signal);const dir=await mkdtemp(join(privateRoot,'snapshot-'));const path=join(dir,'snapshot.db')
  try{await source.backup(path);checkCancelled(signal);const info=await stat(path);if(!info.isFile()||info.size<100)throw new BackupError('INTEGRITY_FAILED');return await consume(path)}finally{await rm(dir,{recursive:true,force:true})}
}
