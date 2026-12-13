// src/main/modules/backup/backup.verification.ts

import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { BackupError, BACKUP_MAX_RECORD_BYTES } from '../../../shared/contracts/backup/backup'
import { decryptBackup } from './backup.crypto'
import { decodeRow, type BackupValue } from './backup.codec'
import { checkCancelled } from './backup.security'
export function* unpackRecords(block:Buffer):Generator<BackupValue[]>{
  let p=0;while(p<block.length){if(block.length-p<4)throw new BackupError('FORMAT_INVALID');const n=block.readUInt32BE(p);p+=4;if(!n||n>BACKUP_MAX_RECORD_BYTES||n>block.length-p)throw new BackupError('FORMAT_INVALID');yield decodeRow(block.subarray(p,p+n));p+=n}
}
// Completeness is established only once this promise resolves (authenticated final frame and EOF).
export async function verifyRecordStream(path:string,key:Uint8Array,inspect:(row:readonly BackupValue[])=>void,signal?:AbortSignal):Promise<bigint>{
  const source=createReadStream(path,{highWaterMark:64*1024,signal});let count=0n
  try{for await(const block of decryptBackup(source,key)){checkCancelled(signal);for(const row of unpackRecords(block)){checkCancelled(signal);inspect(row);count++}}return count}finally{source.destroy()}
}
export async function hashBackupFile(path:string,signal?:AbortSignal):Promise<string>{const h=createHash('sha256');const s=createReadStream(path,{signal});try{for await(const chunk of s){checkCancelled(signal);h.update(chunk)}return h.digest('hex')}finally{s.destroy()}}
