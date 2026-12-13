// src/main/modules/backup/backup.keys.ts

import { randomBytes, hkdfSync } from 'node:crypto'
import { BackupError } from '../../../shared/contracts/backup/backup'
const DOMAIN = Buffer.from('MetaBase/MBF1/frame-key/v1','utf8')
export function generateRecoveryKey(): Buffer { return randomBytes(32) }
export function encodeRecoveryKey(key: Uint8Array): string { if(key.byteLength!==32) throw new BackupError('FORMAT_INVALID'); return 'MBRK1-'+Buffer.from(key).toString('base64url') }
export function decodeRecoveryKey(value: string): Buffer {
  if(!/^MBRK1-[A-Za-z0-9_-]{43}$/.test(value)) throw new BackupError('FORMAT_INVALID')
  const bytes=Buffer.from(value.slice(6),'base64url'); if(bytes.length!==32||encodeRecoveryKey(bytes)!==value){bytes.fill(0);throw new BackupError('FORMAT_INVALID')} return bytes
}
export function deriveBackupKey(rootKey: Uint8Array, salt: Uint8Array): Buffer {
  if(rootKey.byteLength!==32||salt.byteLength!==32) throw new BackupError('FORMAT_INVALID')
  return Buffer.from(hkdfSync('sha256',rootKey,salt,DOMAIN,32))
}
