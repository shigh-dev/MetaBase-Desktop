// src/main/modules/connect/cloud/crypto.ts
import { createCipheriv,createDecipheriv,diffieHellman,hkdfSync,randomBytes,verify } from 'node:crypto'
import { gzipSync,gunzipSync } from 'node:zlib'
import { connectRecord,exactKeys,CONNECT_MAX_FRAME } from '../../../../shared/contracts/connect/connect.protocol'
import { CLOUD_MAX_CLEAR,isCloudPacket,type CloudDirectoryRecord } from '../../../../shared/contracts/connect/connect.cloud'
import { CloudIdentity,cloudPublicKey,peerSigningKey } from './identity'
type Direction='request'|'reply'
function context(from:Omit<CloudDirectoryRecord,'signature'|'seen'>,to:Omit<CloudDirectoryRecord,'signature'|'seen'>,id:string,kind:Direction,issued:number,zip?:number):Buffer {
 const fields=['metabase-cloud-packet-v1',id,kind,issued,from.uid,from.peerId,from.epoch,from.key,to.uid,to.peerId,to.epoch,to.key]
 if(zip!==undefined){fields[0]='metabase-cloud-packet-v2';fields.push(zip)}
 return Buffer.from(JSON.stringify(fields))
}
function derive(identity:CloudIdentity,peer:CloudDirectoryRecord,aad:Buffer):Buffer {
 const secret=diffieHellman({privateKey:identity.agreement,publicKey:cloudPublicKey(peer.key)})
 try{return Buffer.from(hkdfSync('sha256',secret,Buffer.from('metabase-cloud-v1'),aad,32))}finally{secret.fill(0)}
}
function signedBytes(aad:Buffer,nonce:string,body:string,tag:string):Buffer{return Buffer.concat([aad,Buffer.from(JSON.stringify([nonce,body,tag]))])}
function isBulk(payload:unknown):boolean{
 return connectRecord(payload)&&payload.ok===true&&connectRecord(payload.reply)&&(payload.reply.state==='read-batch'||payload.reply.state==='read-delta-batch')
}
export function seal(identity:CloudIdentity,uid:string,peer:CloudDirectoryRecord,id:string,kind:Direction,payload:unknown,issued:number):string {
 const clear=Buffer.from(JSON.stringify(payload)),bulk=kind==='reply'&&isBulk(payload)
 let packed=clear,key:Buffer|undefined
 try{
  if(clear.length>(bulk?CLOUD_MAX_CLEAR:CONNECT_MAX_FRAME))throw new Error('CONNECT_CLOUD_PAYLOAD')
  let zip:number|undefined
  if(bulk){
   zip=0
   if(clear.length>=512){
    const compressed=gzipSync(clear,{level:3})
    if(compressed.length<clear.length){packed=compressed;zip=1}else compressed.fill(0)
   }
  }
  const aad=context(identity.directory(uid),peer,id,kind,issued,zip),nonce=randomBytes(12)
  key=derive(identity,peer,aad)
  const cipher=createCipheriv('aes-256-gcm',key,nonce);cipher.setAAD(aad)
  const body=Buffer.concat([cipher.update(packed),cipher.final()]).toString('base64url'),tag=cipher.getAuthTag().toString('base64url'),iv=nonce.toString('base64url')
  const sig=identity.sign(signedBytes(aad,iv,body,tag))
  const wire=JSON.stringify(zip===undefined?{v:1,issued,iv,body,tag,sig}:{v:2,zip,issued,iv,body,tag,sig})
  if(!isCloudPacket(wire))throw new Error('CONNECT_CLOUD_PAYLOAD')
  return wire
 }finally{key?.fill(0);if(packed!==clear)packed.fill(0);clear.fill(0)}
}
const encoded=(v:unknown,min:number,max:number):v is string=>typeof v==='string'&&v.length>=min&&v.length<=max&&/^[A-Za-z0-9_-]+$/.test(v)
export function unseal(identity:CloudIdentity,uid:string,peer:CloudDirectoryRecord,id:string,kind:Direction,wire:string,serverTime:number):unknown {
 try{
  if(!isCloudPacket(wire))throw new Error()
  const v:unknown=JSON.parse(wire)
  if(!connectRecord(v))throw new Error()
  const keys=['v','issued','iv','body','tag','sig'],bulk=v.v===2
  if(bulk?(kind!=='reply'||!exactKeys(v,[...keys,'zip'])||(v.zip!==0&&v.zip!==1)):(v.v!==1||!exactKeys(v,keys)))throw new Error()
  const limit=bulk?CLOUD_MAX_CLEAR:CONNECT_MAX_FRAME
  if(typeof v.issued!=='number'||!Number.isSafeInteger(v.issued)||Math.abs(v.issued-serverTime)>35_000||!encoded(v.iv,16,16)||!encoded(v.tag,22,22)||!encoded(v.sig,86,86)||!encoded(v.body,1,Math.ceil(limit*4/3)))throw new Error()
  const aad=context(peer,identity.directory(uid),id,kind,v.issued,bulk?v.zip as number:undefined)
  // Verify signed ciphertext before attempting decryption or decompression.
  if(!verify(null,signedBytes(aad,v.iv,v.body,v.tag),peerSigningKey(peer.peerId),Buffer.from(v.sig,'base64url')))throw new Error()
  const key=derive(identity,peer,aad)
  try{
   const cipher=createDecipheriv('aes-256-gcm',key,Buffer.from(v.iv,'base64url'));cipher.setAAD(aad);cipher.setAuthTag(Buffer.from(v.tag,'base64url'))
   const packed=Buffer.concat([cipher.update(Buffer.from(v.body,'base64url')),cipher.final()])
   let clear=packed
   try{
    if(packed.length>limit)throw new Error()
    if(bulk&&v.zip===1)clear=gunzipSync(packed,{maxOutputLength:limit})
    if(clear.length>limit)throw new Error()
    const value:unknown=JSON.parse(clear.toString('utf8'))
    if(bulk&&!isBulk(value))throw new Error()
    return value
   }finally{if(clear!==packed)clear.fill(0);packed.fill(0)}
  }finally{key.fill(0)}
 }catch{throw new Error('CONNECT_CLOUD_CRYPTO')}
}
