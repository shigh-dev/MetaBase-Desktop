// src/main/modules/backup/backup.service.ts
import { isPortableAuthorizationToken } from '../license/license.portable.service'

import { stat, lstat, realpath } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import type { BackupResult, BackupProgress } from '../../../shared/contracts/backup/backup'
import { BackupError } from '../../../shared/contracts/backup/backup'
import { withBackupSnapshot } from './backup.snapshot'
import { openBackupDb, assertDatabaseIntegrity } from './backup.sqlite'
import { sanitizeSnapshot } from './backup.policy-data'
import { makeManifest } from './backup.manifest'
import { logicalBlocks, visitBackup } from './backup.record-stream'
import { encryptBackup } from './backup.crypto'
import { publishVerifiedBackup } from './backup.storage'
import { hashBackupFile } from './backup.verification'
import type { PortableRecoveryV1 } from '../../../shared/contracts/backup/backup-manifest'
import { isPortableRecovery } from './backup.manifest'
import { validateImportedData } from './recovery/recovery.validation'
export interface BackupTask { readonly source:string; readonly privateRoot:string; readonly destination:string; readonly tenantId:string; readonly portableLicense:string; readonly rootKey:Uint8Array; readonly reviewedTables:readonly string[]; readonly portableRecovery?:PortableRecoveryV1 }
// Internal worker contract only. Session/owner authorization and destination selection must be enforced by the caller.
export async function createLogicalBackup(task:BackupTask,signal?:AbortSignal,progress?:(v:BackupProgress)=>void):Promise<BackupResult>{
  if(task.rootKey.byteLength!==32||resolve(task.source)===resolve(task.destination)||!task.destination.endsWith('.mbbackup'))throw new BackupError('FORMAT_INVALID')
  const [sourceInfo,rootInfo,destInfo]=await Promise.all([lstat(task.source),lstat(task.privateRoot),lstat(dirname(task.destination))]);
  if(!sourceInfo.isFile()||sourceInfo.isSymbolicLink()||!rootInfo.isDirectory()||rootInfo.isSymbolicLink()||!destInfo.isDirectory()||destInfo.isSymbolicLink())throw new BackupError('INTEGRITY_FAILED')
  if(await realpath(task.privateRoot)===await realpath(dirname(task.destination)))throw new BackupError('FORMAT_INVALID')
  const key=Buffer.from(task.rootKey);let source:ReturnType<typeof openBackupDb>|undefined
  const report=(phase:BackupProgress['phase'],records=0n,bytes=0n)=>progress?.({phase,records:records.toString(),bytes:bytes.toString()})
  try{source=openBackupDb(task.source,true);report('snapshot')
    return await withBackupSnapshot(source,task.privateRoot,async path=>{
      const db=openBackupDb(path,false);try{
        assertDatabaseIntegrity(db)
        let portableRecovery=task.portableRecovery
        if(portableRecovery){
          if(!isPortableRecovery(portableRecovery)||!isPortableAuthorizationToken(task.portableLicense))throw new BackupError('POLICY_PENDING')
          const factor=db.prepare("SELECT lastUsedAt FROM UserAuthenticator WHERE id=? AND userId=? AND authenticatorType='TOTP' AND status='ACTIVE' AND revokedAt IS NULL AND suspendedAt IS NULL AND name='MetaBase Password Recovery' AND secretStorageRef='password-recovery/v1' AND algorithm='SHA1' AND digits=6 AND periodSeconds=30").get(portableRecovery.factorId,portableRecovery.userId) as {lastUsedAt:string|number|null}|undefined
          const device=db.prepare("SELECT 1 FROM Device WHERE id=? AND tenantId=? AND status='ACTIVE' AND isHub=1 AND trustStatus='VERIFIED'").get(portableRecovery.deviceId,task.tenantId)
          if(!factor||!device)throw new BackupError('POLICY_PENDING')
          const last=factor.lastUsedAt===null?0:typeof factor.lastUsedAt==='number'?factor.lastUsedAt:Date.parse(factor.lastUsedAt)
          if(!Number.isSafeInteger(last)||last<0)throw new BackupError('INTEGRITY_FAILED')
          portableRecovery={...portableRecovery,lastStep:Math.max(portableRecovery.lastStep,Math.floor(last/30_000))}
        }
        sanitizeSnapshot(db,new Set(task.reviewedTables));const manifest=makeManifest(db,task.tenantId,task.portableLicense,portableRecovery);validateImportedData(db,manifest,new Set(task.reviewedTables));report('export')
        let size=0n;const encrypted=encryptBackup(logicalBlocks(db,manifest,signal),key)
        async function* output(){for await(const b of encrypted){size+=BigInt(b.length);yield b}}
        let digest='';await publishVerifiedBackup(task.destination,output(),async temp=>{
          report('verify');let n=0n
          const m=await visitBackup(temp,key,{manifest:()=>{},row:()=>{n++}},signal)
          if(JSON.stringify(m)!==JSON.stringify(manifest)||n!==manifest.counts.reduce((a,b)=>a+BigInt(b),0n))throw new BackupError('INTEGRITY_FAILED')
          digest=await hashBackupFile(temp,signal);report('publish',n,size)
        },signal)
        const info=await stat(task.destination,{bigint:true});if(info.size!==size)throw new BackupError('INTEGRITY_FAILED');report('complete',manifest.counts.reduce((a,b)=>a+BigInt(b),0n),size)
        return {backupId:manifest.backupId,createdAt:manifest.createdAt,sizeBytes:size.toString(),sha256:digest}
      }finally{db.close()}
    },signal)
  }finally{source?.close();key.fill(0)}
}
