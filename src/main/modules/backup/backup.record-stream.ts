// src/main/modules/backup/backup.record-stream.ts

import { createReadStream } from 'node:fs'
import { BackupError } from '../../../shared/contracts/backup/backup'
import { decryptBackup } from './backup.crypto'
import { exportTableRecords, packRecords } from './backup.export'
import { encodeRow, type BackupValue } from './backup.codec'
import { encodeManifest, decodeManifest, type RecordManifest } from './backup.manifest'
import { unpackRecords } from './backup.verification'
import { checkCancelled } from './backup.security'
import { rows, type BackupDb } from './backup.sqlite'
// First authenticated frame = manifest. Subsequent frames contain table marker + records.
export function* logicalBlocks(db:BackupDb,m:RecordManifest,signal?:AbortSignal):Generator<Buffer>{
  yield encodeManifest(m)
  function* records(){for(const t of m.tables){checkCancelled(signal);yield encodeRow([t.name]);yield* exportTableRecords({iterate:sql=>rows(db,sql)},t.name,t.columns,signal)}}
  yield* packRecords(records(),signal)
}
export interface RecordVisitor { manifest(m:RecordManifest):void|Promise<void>; row(table:string,values:readonly BackupValue[]):void|Promise<void> }
export async function visitBackup(path:string,key:Uint8Array,visitor:RecordVisitor,signal?:AbortSignal):Promise<RecordManifest>{
  const stream=createReadStream(path,{highWaterMark:64*1024,signal});let m:RecordManifest|undefined,index=-1,left=0n
  try{for await(const block of decryptBackup(stream,key)){
    checkCancelled(signal)
    if(!m){m=decodeManifest(block);await visitor.manifest(m);continue}
    for(const row of unpackRecords(block)){
      checkCancelled(signal)
      if(left===0n){index++;const t=m.tables[index];if(!t||row.length!==1||row[0]!==t.name)throw new BackupError('FORMAT_INVALID');left=BigInt(m.counts[index]);continue}
      const t=m.tables[index];if(row.length!==t.columns.length)throw new BackupError('SCHEMA_MISMATCH');await visitor.row(t.name,row);left--
    }
  }if(!m||left!==0n||index!==m.tables.length-1)throw new BackupError('INTEGRITY_FAILED');return m}finally{stream.destroy()}
}
