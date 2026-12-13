// src/main/modules/backup/recovery/recovery.transaction.ts

import { mkdtemp,rm,lstat,open } from 'node:fs/promises'
import { join, isAbsolute } from 'node:path'
import { BackupError } from '../../../../shared/contracts/backup/backup'
// Staging ownership capability. No method can replace a live database or vault in P2.
export interface RecoveryWorkspace { readonly directory:string;readonly database:string;dispose():Promise<void> }
export async function createRecoveryWorkspace(privateRoot:string):Promise<RecoveryWorkspace>{
  if(!isAbsolute(privateRoot))throw new BackupError('FORMAT_INVALID');const root=await lstat(privateRoot)
  if(!root.isDirectory()||root.isSymbolicLink())throw new BackupError('INTEGRITY_FAILED')
  const directory=await mkdtemp(join(privateRoot,'restore-')),database=join(directory,'staged.db')
  try{const file=await open(database,'wx',0o600);await file.close()}catch(e){await rm(directory,{recursive:true,force:true});throw e}
  let disposed=false;return Object.freeze({directory,database,async dispose(){if(disposed)return;await rm(directory,{recursive:true,force:true});disposed=true}})
}
