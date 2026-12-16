// src/main/modules/connect/cloud/client.ts
import { CLOUD_CONFIG } from './config'
import type { CloudTokenProvider } from './auth'
import { connectRecord } from '../../../../shared/contracts/connect/connect.protocol'
import { CLOUD_MAX_PACKET,CLOUD_MAX_REQUEST,isCloudError } from '../../../../shared/contracts/connect/connect.cloud'
export function netFault(error:unknown):Error{
 if(error instanceof Error&&isCloudError(error.message))return error
 const cause=error instanceof Error?error.cause:undefined
 const code=[error,cause].map(e=>e instanceof Error?e.name+' '+e.message+(typeof (e as NodeJS.ErrnoException).code==='string'?' '+(e as NodeJS.ErrnoException).code:''):'').join(' ')
 if(/CERT|TLS|SSL|UNABLE_TO_VERIFY|SELF_SIGNED/i.test(code))return new Error('CONNECT_CLOUD_TLS')
 if(/ENOTFOUND|EAI_AGAIN|ENODATA/i.test(code))return new Error('CONNECT_CLOUD_DNS')
 if(/TimeoutError|AbortError|TIMEOUT/i.test(code))return new Error('CONNECT_CLOUD_TIMEOUT')
 return new Error('CONNECT_CLOUD_OFFLINE')
}
export async function readJson(response:Response,max=2*(CLOUD_MAX_PACKET+CLOUD_MAX_REQUEST)+4096):Promise<unknown>{
 const reader=response.body?.getReader();if(!reader)throw new Error('CONNECT_CLOUD_PROTOCOL')
 const packets:Uint8Array[]=[];let total=0
 try{
  for(;;){const {done,value}=await reader.read();if(done)break
   total+=value.byteLength;if(total>max)throw new Error('CONNECT_CLOUD_PAYLOAD');packets.push(value)}
  try{return JSON.parse(Buffer.concat(packets,total).toString('utf8'))}catch{throw new Error('CONNECT_CLOUD_PROTOCOL')}
 }catch(error){throw netFault(error)}finally{await reader.cancel().catch(()=>undefined);reader.releaseLock()}
}
export interface CloudResult{value:unknown;etag:string|null}
export class CloudHttpError extends Error{
 constructor(readonly status:number,code:string){super(code)}
}
function fault(status:number,value:unknown):CloudHttpError{
 const msg=connectRecord(value)&&typeof value.error==='string'?value.error:''
 if(status===429||status===509||/quota|limit exceeded|resource.exhausted|billing/i.test(msg))return new CloudHttpError(status,'CONNECT_CLOUD_QUOTA')
 if(status===401&&/auth token.*(?:expired|invalid)|token.*expired/i.test(msg))return new CloudHttpError(status,'CONNECT_CLOUD_AUTH')
 if(status===401||status===403)return new CloudHttpError(status,'CONNECT_CLOUD_RULES')
 if(status===412)return new CloudHttpError(status,'CONNECT_CLOUD_BUSY')
 if(status===404)return new CloudHttpError(status,'CONNECT_CLOUD_CONFIG')
 return new CloudHttpError(status,status>=500?'CONNECT_CLOUD_OFFLINE':'CONNECT_CLOUD_PROTOCOL')
}
export interface CloudDatabase{
 get(path:string,signal:AbortSignal,etag?:boolean):Promise<CloudResult>
 put(path:string,value:unknown,signal:AbortSignal,etag?:string,silent?:boolean):Promise<CloudResult>
 stream(path:string,signal:AbortSignal):Promise<Response>
}
export class CloudClient implements CloudDatabase {
 constructor(private readonly auth:CloudTokenProvider){}
 private async response(path:string,method:string,signal:AbortSignal,value?:unknown,etag?:string,wantsEtag=false,stream=false,silent=false):Promise<Response>{
  if(!/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(path))throw new Error('CONNECT_CLOUD_PROTOCOL')
  const token=await this.auth.token(stream?AbortSignal.any([signal,AbortSignal.timeout(12_000)]):signal)
  let url=new URL(CLOUD_CONFIG.databaseURL+'/'+CLOUD_CONFIG.namespace+'/'+path+'.json')
  url.searchParams.set('auth',token)
  if(silent){if(etag!==undefined||method!=='PUT')throw new Error('CONNECT_CLOUD_PROTOCOL');url.searchParams.set('print','silent')}
  const headers:Record<string,string>={'Accept':stream?'text/event-stream':'application/json'}
  if(method==='PUT')headers['Content-Type']='application/json'
  if(wantsEtag)headers['X-Firebase-ETag']='true'
  if(etag!==undefined)headers['If-Match']=etag
  const body=method==='PUT'?JSON.stringify(value):undefined
  for(let i=0;i<4;i++){
   let response:Response
   try{response=await fetch(url,{method,headers,body,signal,redirect:'manual',cache:'no-store'})}catch(error){throw netFault(error)}
   if(response.status===307||response.status===308){
    const location=response.headers.get('location');await response.body?.cancel().catch(()=>undefined)
    if(!location)throw new Error('CONNECT_CLOUD_PROTOCOL')
    const next=new URL(location,url)
    // Redirects originate from the pinned Firebase TLS endpoint. Never forward an ID token to arbitrary hosts.
    if(next.protocol!=='https:'||next.username||next.password||next.port||!/(?:^|\.)(?:firebaseio\.com|firebasedatabase\.app)$/.test(next.hostname))throw new Error('CONNECT_CLOUD_PROTOCOL')
    next.searchParams.set('auth',token);if(silent)next.searchParams.set('print','silent');url=next;continue
   }
   if(!response.ok){const decoded=await readJson(response,320_000).catch(()=>null),failure=fault(response.status,decoded);if(failure.message==='CONNECT_CLOUD_AUTH')this.auth.invalidate(token);throw failure}
   return response
  }
  throw new Error('CONNECT_CLOUD_PROTOCOL')
 }
 async get(path:string,signal:AbortSignal,etag=false):Promise<CloudResult>{
  const response=await this.response(path,'GET',AbortSignal.any([signal,AbortSignal.timeout(30_000)]),undefined,undefined,etag)
  return {value:await readJson(response),etag:response.headers.get('etag')}
 }
 async put(path:string,value:unknown,signal:AbortSignal,etag?:string,silent=false):Promise<CloudResult>{
  const response=await this.response(path,'PUT',AbortSignal.any([signal,AbortSignal.timeout(30_000)]),value,etag,false,false,silent)
  return {value:response.status===204?null:await readJson(response),etag:response.headers.get('etag')}
 }
 async stream(path:string,signal:AbortSignal):Promise<Response>{
  const response=await this.response(path,'GET',signal,undefined,undefined,false,true)
  if(!response.headers.get('content-type')?.includes('text/event-stream')){await response.body?.cancel().catch(()=>undefined);throw new Error('CONNECT_CLOUD_PROTOCOL')}
  return response
 }
}
