// src/main/modules/backup/backup.crypto.ts

import { createCipheriv, createDecipheriv } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import { BackupError, BACKUP_MAX_FRAME_BYTES } from '../../../shared/contracts/backup/backup'
import { deriveBackupKey } from './backup.keys'
import { makeHeader, parseHeader, frameHeader, frameNonce, parseFrameHeader, HEADER_BYTES, FRAME_HEADER_BYTES, TAG_BYTES } from './backup.format'
// Call in a worker. Each compressed frame has independent AEAD; final frame authenticates completeness.
export async function* encryptBackup(blocks: AsyncIterable<Buffer> | Iterable<Buffer>, rootKey:Uint8Array):AsyncGenerator<Buffer>{
  const header=makeHeader(),key=deriveBackupKey(rootKey,header.subarray(6,38));let seq=0
  function seal(data:Buffer,final:boolean):Buffer { const h=frameHeader(seq,data.length,final); const c=createCipheriv('aes-256-gcm',key,frameNonce(header,seq++),{authTagLength:TAG_BYTES});c.setAAD(Buffer.concat([header,h]));return Buffer.concat([h,c.update(data),c.final(),c.getAuthTag()]) }
  try {yield Buffer.from(header);for await(const b of blocks){if(!b.length||b.length>BACKUP_MAX_FRAME_BYTES)throw new BackupError('LIMIT_EXCEEDED');yield seal(gzipSync(b,{level:6}),false)}yield seal(Buffer.alloc(0),true)}finally{key.fill(0)}
}
class Reader {
  private chunk:Buffer=Buffer.alloc(0);private pos=0
  constructor(private readonly it:AsyncIterator<Buffer>){}
  async read(n:number,allowEof=false):Promise<Buffer|null>{const out=Buffer.alloc(n);let p=0;while(p<n){if(this.pos===this.chunk.length){const r=await this.it.next();if(r.done){if(!p&&allowEof)return null;throw new BackupError('FORMAT_INVALID')}this.chunk=r.value;this.pos=0;continue}const size=Math.min(n-p,this.chunk.length-this.pos);this.chunk.copy(out,p,this.pos,this.pos+size);this.pos+=size;p+=size}return out}
}
export async function* decryptBackup(source:AsyncIterable<Buffer>,rootKey:Uint8Array):AsyncGenerator<Buffer>{
  const it=source[Symbol.asyncIterator](),reader=new Reader(it);let key:Buffer|undefined
  try { const header=(await reader.read(HEADER_BYTES))!;parseHeader(header);key=deriveBackupKey(rootKey,header.subarray(6,38));let seq=0
    for(;;){const h=(await reader.read(FRAME_HEADER_BYTES))!;const {size,final}=parseFrameHeader(h,seq);const body=(await reader.read(size+TAG_BYTES))!;let plain:Buffer
      try{const d=createDecipheriv('aes-256-gcm',key,frameNonce(header,seq++),{authTagLength:TAG_BYTES});d.setAAD(Buffer.concat([header,h]));d.setAuthTag(body.subarray(size));plain=Buffer.concat([d.update(body.subarray(0,size)),d.final()])}catch{throw new BackupError('AUTHENTICATION_FAILED')}
      if(final){if(await reader.read(1,true)!==null)throw new BackupError('FORMAT_INVALID');return}
      try{const block=gunzipSync(plain,{maxOutputLength:BACKUP_MAX_FRAME_BYTES});if(!block.length)throw new Error();yield block}catch(e){if(e instanceof BackupError)throw e;throw new BackupError('FORMAT_INVALID')}
    }
  }finally{key?.fill(0);await it.return?.()}
}
