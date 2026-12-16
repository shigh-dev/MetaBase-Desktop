// src/main/modules/connect/cloud/directory.ts
import { performance } from 'node:perf_hooks'
import { connectRecord,exactKeys } from '../../../../shared/contracts/connect/connect.protocol'
import { isConnectDeviceId } from '../../../../shared/contracts/connect/connect.device-id'
import { CLOUD_LEASE_MS,type CloudDirectoryRecord } from '../../../../shared/contracts/connect/connect.cloud'
import { CloudIdentity,verifyDirectory } from './identity'
import { serverTime } from './config'
import { CloudHttpError,type CloudDatabase } from './client'
import { deviceAlias } from '../connect.relationship'
export class CloudDirectory {
 private serverAt=0
 private localAt=0
 private record:CloudDirectoryRecord|null=null
 constructor(private readonly db:CloudDatabase,readonly uid:string,readonly identity:CloudIdentity){}
 now():number {if(!this.serverAt)throw new Error('CONNECT_CLOUD_SESSION');return this.serverAt+Math.max(0,performance.now()-this.localAt)}
 private get path(){return 'codes/'+this.identity.code}
 get own():CloudDirectoryRecord{if(!this.record)throw new Error('CONNECT_CLOUD_SESSION');return this.record}
 async initialize(signal:AbortSignal):Promise<void>{
  const path='identities/'+this.uid,expected={peerId:this.identity.peerId,code:this.identity.code}
  const prior=await this.db.get(path,signal,true)
  if(prior.value===null){
   try{await this.db.put(path,expected,signal,'null_etag')}
   catch(e){if(!(e instanceof CloudHttpError&&e.status===412))throw e}
  }
  const value=(await this.db.get(path,signal)).value
  if(!connectRecord(value)||!exactKeys(value,['peerId','code'])||value.peerId!==expected.peerId||value.code!==expected.code)throw new Error('CONNECT_CLOUD_IDENTITY')
  await this.publish(signal,true)
 }
 async publish(signal:AbortSignal,initial=false):Promise<void>{
  const prior=await this.db.get(this.path,signal,true)
  if(prior.value!==null){
   const current=verifyDirectory(prior.value,this.identity.code)
   if(current.peerId!==this.identity.peerId||current.uid!==this.uid)throw new Error('CONNECT_ID_COLLISION')
   if(!initial&&current.epoch!==this.identity.epoch)throw new Error('CONNECT_CLOUD_SESSION')
  }else if(!initial)throw new Error('CONNECT_CLOUD_SESSION')
  if(prior.value!==null&&!prior.etag)throw new Error('CONNECT_CLOUD_PROTOCOL')
  const next={...this.identity.directory(this.uid),seen:serverTime}
  const write=await this.db.put(this.path,next,signal,prior.etag??'null_etag')
  const raw=connectRecord(write.value)&&typeof write.value.seen==='number'?write.value:(await this.db.get(this.path,signal)).value
  const record=verifyDirectory(raw,this.identity.code,this.identity.peerId)
  if(record.uid!==this.uid||record.epoch!==this.identity.epoch||record.seen<=0)throw new Error('CONNECT_CLOUD_SESSION')
  this.record=record;this.serverAt=record.seen;this.localAt=performance.now()
 }
 async find(code:string,signal:AbortSignal,expected?:string):Promise<CloudDirectoryRecord>{
  if(!isConnectDeviceId(code))throw new Error('CONNECT_ID_INVALID')
  if(code===this.identity.code)throw new Error('CONNECT_SELF')
  const {value}=await this.db.get('codes/'+code,signal)
  if(value===null)throw new Error('CONNECT_CLOUD_PEER_OFFLINE')
  const record=verifyDirectory(value,code,expected)
  if(record.uid===this.uid||record.peerId===this.identity.peerId)throw new Error('CONNECT_SELF')
  if(record.seen===0||this.now()-record.seen>CLOUD_LEASE_MS)throw new Error('CONNECT_CLOUD_PEER_OFFLINE')
  return record
 }
 resolve(peerId:string,signal:AbortSignal):Promise<CloudDirectoryRecord>{return this.find(deviceAlias(peerId),signal,peerId)}
 async offline(signal:AbortSignal):Promise<void>{
  const current=await this.db.get(this.path,signal,true)
  if(current.value===null||!current.etag)return
  const record=verifyDirectory(current.value,this.identity.code,this.identity.peerId)
  if(record.uid===this.uid&&record.epoch===this.identity.epoch)await this.db.put(this.path,{...record,seen:0},signal,current.etag)
 }
}
