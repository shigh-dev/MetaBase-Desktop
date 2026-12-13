// src/main/modules/backup/backup.key-vault.ts

import { open,link,unlink,lstat,readFile } from 'node:fs/promises'
import { dirname,join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { BackupError } from '../../../shared/contracts/backup/backup'
import { UUID_PATTERN } from '../../../shared/contracts/license-portable'
import { encodeRecoveryKey,decodeRecoveryKey } from './backup.keys'
// Adapter must be backed by the existing Electron safeStorage implementation, not a plaintext fallback.
export interface LocalKeyProtector {seal(text:string):Promise<Uint8Array>;unseal(data:Uint8Array):Promise<string>}
export async function createProtectedRecoveryKey(path:string,tenantId:string,key:Uint8Array,protector:LocalKeyProtector):Promise<void>{
  if(!UUID_PATTERN.test(tenantId)||key.byteLength!==32)throw new BackupError('FORMAT_INVALID')
  const sealed=await protector.seal(JSON.stringify({version:1,tenantId,key:encodeRecoveryKey(key)}));if(!sealed.length||sealed.length>16384)throw new BackupError('INTEGRITY_FAILED')
  const tmp=join(dirname(path),'.key-'+randomUUID()+'.partial');const f=await open(tmp,'wx',0o600)
  try{try{await f.writeFile(sealed);await f.sync()}finally{await f.close()}await link(tmp,path)}finally{await unlink(tmp).catch(()=>undefined)}
}
export async function readProtectedRecoveryKey(path:string,tenantId:string,protector:LocalKeyProtector):Promise<Buffer>{
  const s=await lstat(path);if(!s.isFile()||s.isSymbolicLink()||s.size<1||s.size>16384)throw new BackupError('INTEGRITY_FAILED')
  const v=JSON.parse(await protector.unseal(await readFile(path))) as {version?:unknown;tenantId?:unknown;key?:unknown}
  if(!v||Object.keys(v).length!==3||v.version!==1||v.tenantId!==tenantId||typeof v.key!=='string')throw new BackupError('AUTHENTICATION_FAILED');return decodeRecoveryKey(v.key)
}
