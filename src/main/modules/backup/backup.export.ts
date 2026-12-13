// src/main/modules/backup/backup.export.ts

import { BackupError, BACKUP_MAX_FRAME_BYTES, BACKUP_MAX_RECORD_BYTES } from '../../../shared/contracts/backup/backup'
import { encodeRow, type BackupValue } from './backup.codec'
import { quoteIdentifier } from './backup.schema'
import { checkCancelled } from './backup.security'
// Low-level row exporter: caller must supply an approved, transformed staging source.
// Not wired to live data; policy and recovery transforms are required before production use.
export interface RowReader { iterate(sql:string):Iterable<readonly BackupValue[]> }
export function* exportTableRecords(db:RowReader,table:string,columns:readonly string[],signal?:AbortSignal):Generator<Buffer>{
  if(!columns.length||new Set(columns).size!==columns.length)throw new BackupError('SCHEMA_MISMATCH')
  const sql=`SELECT ${columns.map(quoteIdentifier).join(',')} FROM ${quoteIdentifier(table)}`
  for(const row of db.iterate(sql)){checkCancelled(signal);if(row.length!==columns.length)throw new BackupError('SCHEMA_MISMATCH');yield encodeRow(row)}
}
// Records never cross block boundaries. The four-byte length is authenticated by the outer frame.
export function* packRecords(records:Iterable<Buffer>,signal?:AbortSignal):Generator<Buffer>{
  let block=Buffer.allocUnsafe(BACKUP_MAX_FRAME_BYTES),used=0
  for(const row of records){checkCancelled(signal);if(!row.length||row.length>BACKUP_MAX_RECORD_BYTES)throw new BackupError('LIMIT_EXCEEDED');if(used+4+row.length>block.length){yield block.subarray(0,used);block=Buffer.allocUnsafe(BACKUP_MAX_FRAME_BYTES);used=0}block.writeUInt32BE(row.length,used);used+=4;row.copy(block,used);used+=row.length}
  if(used)yield block.subarray(0,used)
}
