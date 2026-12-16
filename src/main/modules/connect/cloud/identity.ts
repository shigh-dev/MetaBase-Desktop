// src/main/modules/connect/cloud/identity.ts
import { createPrivateKey,createPublicKey,generateKeyPairSync,randomBytes,sign,verify,type KeyObject } from 'node:crypto'
import { isConnectPeerId } from '../../../../shared/contracts/connect/connect.protocol'
import { isCloudDirectoryRecord,type CloudDirectoryRecord } from '../../../../shared/contracts/connect/connect.cloud'
import { deviceAlias } from '../connect.relationship'
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const prefix=Buffer.from([0,36,8,1,18,32])
const edSpki=Buffer.from('302a300506032b6570032100','hex')
const xSpki=Buffer.from('302a300506032b656e032100','hex')
function encode(bytes:Uint8Array):string {
 let n=BigInt('0x'+Buffer.from(bytes).toString('hex')),s=''
 while(n){s=alphabet[Number(n%58n)]+s;n/=58n}
 for(const b of bytes){if(b!==0)break;s='1'+s}
 return s
}
function publicBytes(id:string):Buffer {
 if(!isConnectPeerId(id))throw new Error('CONNECT_CLOUD_IDENTITY')
 let n=0n;for(const c of id)n=n*58n+BigInt(alphabet.indexOf(c))
 const hex=n.toString(16),raw=Buffer.concat([Buffer.from([0]),Buffer.from(hex.length%2?'0'+hex:hex,'hex')])
 if(raw.length!==38||!raw.subarray(0,6).equals(prefix)||encode(raw)!==id)throw new Error('CONNECT_CLOUD_IDENTITY')
 return raw.subarray(6)
}
function signingKey(seed:Uint8Array):KeyObject {
 if(seed.length!==32)throw new Error('CONNECT_CLOUD_IDENTITY')
 const der=Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),seed])
 try{return createPrivateKey({key:der,format:'der',type:'pkcs8'})}finally{der.fill(0)}
}
function peerId(key:KeyObject):string {
 const pub=createPublicKey(key).export({format:'der',type:'spki'})
 const id=encode(Buffer.concat([prefix,pub.subarray(-32)]))
 if(!isConnectPeerId(id))throw new Error('CONNECT_CLOUD_IDENTITY')
 return id
}
export const cloudPeerId=(seed:Uint8Array):string=>peerId(signingKey(seed))
export function peerSigningKey(id:string):KeyObject{return createPublicKey({key:Buffer.concat([edSpki,publicBytes(id)]),format:'der',type:'spki'})}
export function cloudPublicKey(encoded:string):KeyObject {
 const bytes=Buffer.from(encoded,'base64url')
 if(bytes.length!==32||bytes.toString('base64url')!==encoded)throw new Error('CONNECT_CLOUD_CRYPTO')
 return createPublicKey({key:Buffer.concat([xSpki,bytes]),format:'der',type:'spki'})
}
function directoryBytes(d:Omit<CloudDirectoryRecord,'seen'|'signature'>):Buffer {
 return Buffer.from(JSON.stringify(['metabase-cloud-directory-v1',d.v,d.uid,d.code,d.peerId,d.epoch,d.key]))
}
export class CloudIdentity {
 readonly peerId:string
 readonly code:string
 readonly epoch=randomBytes(16).toString('hex')
 readonly agreement:KeyObject
 readonly publicAgreement:string
 private readonly signing:KeyObject
 constructor(seed:Uint8Array){
  this.signing=signingKey(seed);this.peerId=peerId(this.signing);this.code=deviceAlias(this.peerId)
  const pair=generateKeyPairSync('x25519');this.agreement=pair.privateKey
  this.publicAgreement=pair.publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('base64url')
 }
 directory(uid:string):Omit<CloudDirectoryRecord,'seen'> {
  const data={v:1 as const,uid,code:this.code,peerId:this.peerId,epoch:this.epoch,key:this.publicAgreement}
  return {...data,signature:this.sign(directoryBytes(data))}
 }
 sign(input:Buffer):string{return sign(null,input,this.signing).toString('base64url')}
}
export function verifyDirectory(value:unknown,code:string,expectedPeer?:string):CloudDirectoryRecord {
 if(!isCloudDirectoryRecord(value)||value.code!==code||deviceAlias(value.peerId)!==code||
    (expectedPeer!==undefined&&expectedPeer!==value.peerId))throw new Error('CONNECT_CLOUD_IDENTITY')
 try {
  cloudPublicKey(value.key)
  if(!verify(null,directoryBytes(value),peerSigningKey(value.peerId),Buffer.from(value.signature,'base64url')))throw new Error()
 }catch{throw new Error('CONNECT_CLOUD_IDENTITY')}
 return value
}
