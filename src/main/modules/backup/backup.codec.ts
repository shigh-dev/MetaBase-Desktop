// src/main/modules/backup/backup.codec.ts

import { BackupError, BACKUP_MAX_COLUMNS, BACKUP_MAX_RECORD_BYTES } from '../../../shared/contracts/backup/backup'
export type BackupValue = null | bigint | number | string
const decoder = new TextDecoder('utf-8',{fatal:true})
// Binary row: count/u16, then per value: tag/u8 and canonical value. BLOB is forbidden.
export function encodeRow(values: readonly BackupValue[]): Buffer {
  if (!values.length || values.length > BACKUP_MAX_COLUMNS) throw new BackupError('LIMIT_EXCEEDED')
  const count = Buffer.alloc(2); count.writeUInt16BE(values.length); const parts: Buffer[]=[count]; let length=2
  for (const value of values) {
    let b: Buffer
    if (value === null) b=Buffer.from([0])
    else if (typeof value === 'bigint') { if(value<-(1n<<63n)||value>(1n<<63n)-1n) throw new BackupError('LIMIT_EXCEEDED'); b=Buffer.alloc(9); b[0]=1; b.writeBigInt64BE(value,1) }
    else if (typeof value === 'number') { if (!Number.isFinite(value)) throw new BackupError('FORMAT_INVALID'); b=Buffer.alloc(9); b[0]=2; b.writeDoubleBE(value,1) }
    else if (typeof value === 'string') { const len=Buffer.byteLength(value); if (len>BACKUP_MAX_RECORD_BYTES-5 || decoder.decode(Buffer.from(value))!==value) throw new BackupError('LIMIT_EXCEEDED'); b=Buffer.alloc(5+len); b[0]=3; b.writeUInt32BE(len,1); b.write(value,5,len,'utf8') }
    else throw new BackupError('FORMAT_INVALID')
    length+=b.length; if(length>BACKUP_MAX_RECORD_BYTES) throw new BackupError('LIMIT_EXCEEDED'); parts.push(b)
  }
  return Buffer.concat(parts,length)
}
export function decodeRow(b: Buffer): BackupValue[] {
  if (b.length<2 || b.length>BACKUP_MAX_RECORD_BYTES) throw new BackupError('FORMAT_INVALID')
  const count=b.readUInt16BE(); if(!count||count>BACKUP_MAX_COLUMNS) throw new BackupError('FORMAT_INVALID')
  let p=2; const result: BackupValue[]=[]
  const requireBytes=(n:number):void=>{if(n>b.length-p) throw new BackupError('FORMAT_INVALID')}
  for(let i=0;i<count;i++) { requireBytes(1); const tag=b[p++]; if(tag===0) result.push(null); else if(tag===1){requireBytes(8);result.push(b.readBigInt64BE(p));p+=8} else if(tag===2){requireBytes(8);const n=b.readDoubleBE(p);if(!Number.isFinite(n))throw new BackupError('FORMAT_INVALID');result.push(n);p+=8} else if(tag===3){requireBytes(4);const n=b.readUInt32BE(p);p+=4;requireBytes(n);result.push(decoder.decode(b.subarray(p,p+n)));p+=n}else throw new BackupError('FORMAT_INVALID') }
  if(p!==b.length) throw new BackupError('FORMAT_INVALID'); return result
}
