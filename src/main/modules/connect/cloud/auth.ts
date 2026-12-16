// src/main/modules/connect/cloud/auth.ts
import { performance } from 'node:perf_hooks'
import { connectRecord,exactKeys } from '../../../../shared/contracts/connect/connect.protocol'
import { isCloudUid } from '../../../../shared/contracts/connect/connect.cloud'
import type { ConnectBinding } from '../connect.identity'
import { CLOUD_CONFIG } from './config'
import { netFault,readJson } from './client'
export interface CloudTokenProvider {token(signal:AbortSignal):Promise<string>;invalidate(token:string):void;readonly uid:string}
interface Credentials {uid:string;refresh:string}
interface CredentialStorage {read(path:string):Promise<unknown|null>;write(path:string,value:unknown):Promise<void>}
const protectedStorage:CredentialStorage={
 read:async path=>(await import('../../backup/backup.protector')).readProtectedJson(path),
 write:async (path,value)=>(await import('../../backup/backup.protector')).writeProtectedJson(path,value)
}
const secret=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=8192&&!/\s/.test(v)
function authError(body:unknown,status:number):Error {
 const message=connectRecord(body)&&connectRecord(body.error)&&typeof body.error.message==='string'?body.error.message:''
 if(status===429||/TOO_MANY|QUOTA|RESOURCE_EXHAUSTED/i.test(message))return new Error('CONNECT_CLOUD_QUOTA')
 if(/OPERATION_NOT_ALLOWED|ADMIN_ONLY_OPERATION/i.test(message))return new Error('CONNECT_CLOUD_AUTH_DISABLED')
 if(/INVALID_REFRESH_TOKEN|TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND|PROJECT_NUMBER_MISMATCH/i.test(message))return new Error('CONNECT_CLOUD_CREDENTIAL')
 if(/API_KEY|API key|CONFIGURATION_NOT_FOUND|PROJECT_NOT_FOUND/i.test(message))return new Error('CONNECT_CLOUD_CONFIG')
 return new Error('CONNECT_CLOUD_AUTH')
}
export class CloudAuth implements CloudTokenProvider {
 private saved:Credentials|null=null
 private current:string|null=null
 private deadline=0
 private operation:Promise<string>|null=null
 constructor(private readonly path:string,private readonly binding:ConnectBinding,private readonly peerId:string,private readonly storage:CredentialStorage=protectedStorage){}
 get uid():string{if(!this.saved)throw new Error('CONNECT_CLOUD_AUTH');return this.saved.uid}
 async initialize(signal:AbortSignal):Promise<void>{
  let record:unknown
  try{record=await this.storage.read(this.path)}catch{throw new Error('CONNECT_CLOUD_CREDENTIAL')}
  if(record!==null){
   if(!connectRecord(record)||!exactKeys(record,['v','tenantId','deviceId','peerId','uid','refresh'])||record.v!==1||(record.tenantId!==this.binding.tenantId||record.deviceId!==this.binding.deviceId)||record.peerId!==this.peerId||!isCloudUid(record.uid)||!secret(record.refresh))throw new Error('CONNECT_CLOUD_CREDENTIAL')
   this.saved={uid:record.uid,refresh:record.refresh}
  }
  await this.token(signal)
 }
 invalidate(token:string){if(this.current===token)this.deadline=0}
 token(signal:AbortSignal):Promise<string>{
  signal.throwIfAborted()
  if(this.current&&performance.now()<this.deadline)return Promise.resolve(this.current)
  if(this.operation)return this.operation
  const next=this.exchange(signal)
  this.operation=next
  void next.then(()=>{if(this.operation===next)this.operation=null},()=>{if(this.operation===next)this.operation=null})
  return next
 }
 private async exchange(signal:AbortSignal):Promise<string>{
  const prior=this.saved
  const url=prior?'https://securetoken.googleapis.com/v1/token':'https://identitytoolkit.googleapis.com/v1/accounts:signUp'
  const target=new URL(url);target.searchParams.set('key',CLOUD_CONFIG.apiKey)
  const combined=AbortSignal.any([signal,AbortSignal.timeout(12_000)])
  let response:Response
  try{response=await fetch(target,{method:'POST',redirect:'error',signal:combined,headers:{'Content-Type':prior?'application/x-www-form-urlencoded':'application/json'},body:prior?new URLSearchParams({grant_type:'refresh_token',refresh_token:prior.refresh}):JSON.stringify({returnSecureToken:true})})}
  catch(error){throw netFault(error)}
  const body=await readJson(response,32_768)
  if(!response.ok)throw authError(body,response.status)
  if(!connectRecord(body))throw new Error('CONNECT_CLOUD_AUTH')
  const uid=prior?body.user_id:body.localId,refresh=prior?body.refresh_token:body.refreshToken,id=prior?body.id_token:body.idToken
  const seconds=Number(prior?body.expires_in:body.expiresIn)
  if(!isCloudUid(uid)||!secret(refresh)||!secret(id)||!Number.isFinite(seconds)||seconds<60||seconds>7200||
     (prior&&(prior.uid!==uid||String(body.project_id)!==CLOUD_CONFIG.projectNumber)))throw new Error('CONNECT_CLOUD_CREDENTIAL')
  // Persist the refresh credential before publishing any identity or issuing requests.
  if(!prior||prior.refresh!==refresh){
   try{await this.storage.write(this.path,{v:1,tenantId:this.binding.tenantId,deviceId:this.binding.deviceId,peerId:this.peerId,uid,refresh})}catch{throw new Error('CONNECT_CLOUD_CREDENTIAL')}
  }
  this.saved={uid,refresh};this.current=id;this.deadline=performance.now()+(seconds-55)*1000
  signal.throwIfAborted();return id
 }
}
