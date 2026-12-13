// src/main/modules/backup/backup.format.ts

import { randomBytes } from 'node:crypto'
import { BackupError, BACKUP_MAGIC, BACKUP_MAX_FRAME_BYTES } from '../../../shared/contracts/backup/backup'
// MBF1 header: magic/4, version/1, codec/1, salt/32, nonce prefix/8.
export const HEADER_BYTES=46, FRAME_HEADER_BYTES=9, TAG_BYTES=16
export const MAX_FRAMES=0x100000 // at most 1 TiB of uncompressed blocks
export function makeHeader(): Buffer { return Buffer.concat([Buffer.from(BACKUP_MAGIC),Buffer.from([1,1]),randomBytes(32),randomBytes(8)]) }
export function parseHeader(b: Buffer): void { if(b.length!==HEADER_BYTES||b.toString('ascii',0,4)!==BACKUP_MAGIC) throw new BackupError('FORMAT_INVALID'); if(b[4]!==1||b[5]!==1) throw new BackupError('UNSUPPORTED_VERSION') }
export function frameHeader(sequence:number, size:number, final:boolean): Buffer {
  if(!Number.isInteger(sequence)||sequence<0||sequence>=MAX_FRAMES||!Number.isInteger(size)||size<0||size>BACKUP_MAX_FRAME_BYTES+65536||(final?size!==0:size===0)) throw new BackupError('LIMIT_EXCEEDED')
  const h=Buffer.alloc(FRAME_HEADER_BYTES);h.writeUInt32BE(sequence,0);h.writeUInt32BE(size,4);h[8]=final?1:0;return h
}
export function parseFrameHeader(h:Buffer,sequence:number): {size:number;final:boolean} { if(h.length!==FRAME_HEADER_BYTES||h.readUInt32BE()!==sequence||h[8]>1)throw new BackupError('FORMAT_INVALID');const size=h.readUInt32BE(4),final=h[8]===1;frameHeader(sequence,size,final);return {size,final} }
export function frameNonce(header:Buffer,sequence:number):Buffer {const n=Buffer.alloc(12);header.copy(n,0,38,46);n.writeUInt32BE(sequence,8);return n}
