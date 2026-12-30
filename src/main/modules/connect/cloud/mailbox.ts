// src/main/modules/connect/cloud/mailbox.ts
import { randomBytes } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { CLOUD_CALL_MS,CLOUD_SYNC_CALL_MS,CLOUD_SLOT_MS,cloudReplyPacket,isCloudSlot,isCloudError,isConnectOperationError,type CloudDirectoryRecord } from '../../../../shared/contracts/connect/connect.cloud'
import { isConnectReply,isConnectRequest,type ConnectReply,type ConnectRequest } from '../../../../shared/contracts/connect/connect.pairing'
import { connectRecord,exactKeys } from '../../../../shared/contracts/connect/connect.protocol'
import { CloudHttpError,netFault,type CloudDatabase,type CloudResult } from './client'
import { CloudDirectory } from './directory'
import { seal,unseal } from './crypto'
import { cleanupOwnCall,removeSlot } from './cleanup'
import { serverTime } from './config'
import type { ConnectHandler } from '../connect.transport'
import { connectFailure } from '../connect.audit'
import { ConnectRateLimit } from '../connect.rate-limit'
interface Cached {reply:string|null;bulk:boolean;expires:number}
const transient=(e:unknown)=>e instanceof Error&&['CONNECT_CLOUD_OFFLINE','CONNECT_CLOUD_TIMEOUT','CONNECT_CLOUD_DNS','CONNECT_CLOUD_AUTH'].includes(e.message)
// A single CAS-protected mailbox per receiving device bounds outstanding storage.
// The two directions use different locations; each sender can receive replies while serving a request.
export class CloudMailbox{
 private readonly handled=new Map<string,Cached>()
 private readonly outbound=new Map<string,Promise<unknown>>()
 private incoming:Promise<void>|null=null
 private readonly admission=new ConnectRateLimit()
 constructor(private readonly db:CloudDatabase,private readonly directory:CloudDirectory,private readonly handler:ConnectHandler,private readonly lifetime:AbortSignal){}
 get path(){return 'slots/'+this.directory.uid}
 private async process(signal:AbortSignal):Promise<void>{
  const result=await this.db.get(this.path,signal,true)
  if(result.value===null)return
  if(!isCloudSlot(result.value)||!result.etag){await removeSlot(this.db,this.path,result,signal);return}
  const slot=result.value,now=this.directory.now()
  if(slot.created+ CLOUD_SLOT_MS<=now){await removeSlot(this.db,this.path,result,signal);return}
  if(slot.reply!==undefined)return
  let peer:CloudDirectoryRecord,request:unknown
  try{
   peer=await this.directory.find(slot.code,signal)
   if(peer.uid!==slot.from)throw new Error('CONNECT_CLOUD_IDENTITY')
   request=unseal(this.directory.identity,this.directory.uid,peer,slot.id,'request',slot.request,slot.created)
   if(!isConnectRequest(request))throw new Error('CONNECT_CLOUD_PROTOCOL')
  }catch(error){
   // Keep undecided requests during an actual network outage. Invalid/authenticated stale messages are discarded.
   if(transient(error)||signal.aborted)throw error
   await removeSlot(this.db,this.path,result,signal);return
  }
  signal.throwIfAborted()
  const key=peer.uid+':'+peer.epoch+':'+slot.id
  for(const [k,v] of this.handled)if(v.expires<=now)this.handled.delete(k)
  let cached=this.handled.get(key)
  if(cached?.reply===null){await removeSlot(this.db,this.path,result,signal);return}
  if(!cached){
   // A previous slot no longer exists. Retain its replay tombstone, not its large encrypted response.
   for(const [k,v] of this.handled)if(k!==key&&v.reply!==null)v.reply=null
   let payload:unknown
   try{
    // Bound untrusted pairing attempts, without throttling pages in authorized read sessions.
    if(request.kind==='pair'||request.kind==='pair-challenge'){
     if(!this.admission.allowPair(peer.peerId)){payload={ok:true,reply:{version:1,state:'denied',reason:'rate'}}}
    }
    if(payload===undefined){
     if(this.handled.size>=8192)throw new Error('CONNECT_CLOUD_BUSY')
     const reply=await this.handler(peer.peerId,request)
     if(!isConnectReply(reply))throw new Error('CONNECT_CLOUD_PROTOCOL')
     payload={ok:true,reply}
    }
   }catch(error){
    const code=error instanceof Error?error.message:''
    connectFailure('remote-request',error)
    payload={ok:false,code:code==='CONNECT_SESSION_INVALID'?'CONNECT_REMOTE_SESSION_INVALID':code==='CONNECT_OWNER_REQUIRED'?'CONNECT_REMOTE_OWNER_REQUIRED':code==='CONNECT_WORKSPACE_DENIED'?'CONNECT_REMOTE_WORKSPACE_DENIED':isConnectOperationError(code)?code:code==='CONNECT_ACCESS_DENIED'||code==='ACCESS_DENIED'?'CONNECT_ACCESS_DENIED':code==='CONNECT_SNAPSHOT_TIMEOUT'?'CONNECT_CLOUD_TIMEOUT':code.startsWith('CONNECT_SNAPSHOT_')?'CONNECT_CLOUD_SESSION':code==='CONNECT_ROW_LIMIT'||code==='CONNECT_PAGE_LIMIT'?'CONNECT_CLOUD_PAYLOAD':code==='CONNECT_SYNC_INVALID'?'CONNECT_CLOUD_PROTOCOL':isCloudError(code)?code:'CONNECT_CLOUD_REMOTE'}
   }
   signal.throwIfAborted()
   let reply:string,bulk=false
   try{
    bulk=connectRecord(payload)&&payload.ok===true&&connectRecord(payload.reply)&&(payload.reply.state==='read-batch'||payload.reply.state==='read-delta-batch')
    reply=seal(this.directory.identity,this.directory.uid,peer,slot.id,'reply',payload,slot.created)
   }catch(error){bulk=false;reply=seal(this.directory.identity,this.directory.uid,peer,slot.id,'reply',{ok:false,code:netFault(error).message},slot.created)}
   cached={reply,bulk,expires:slot.created+2*CLOUD_SLOT_MS}
   if(this.handled.size<8192)this.handled.set(key,cached)
  }
  const reply=cached.reply
  if(reply===null)return
  try{
   if(cached.bulk){
    // Rules bind the child reply to the exact *current* request fields. This is safe without
    // a parent CAS, and avoids downloading a large write echo.
    try{await this.db.put(this.path+'/reply',{id:slot.id,from:slot.from,created:slot.created,request:slot.request,packet:reply},signal,undefined,true)}
    catch(error){
     if(!(error instanceof CloudHttpError&&(error.status===401||error.status===403)))throw error
     // Old rules reject the new reply object. Send a small authenticated diagnostic
     // through the original CAS path; a replacement slot cannot be overwritten.
     const diagnostic=seal(this.directory.identity,this.directory.uid,peer,slot.id,'reply',{ok:false,code:'CONNECT_CLOUD_RULES'},slot.created)
     await this.db.put(this.path,{...slot,reply:diagnostic},signal,result.etag)
    }
   }else await this.db.put(this.path,{...slot,reply},signal,result.etag)
   cached.reply=null
  }catch(error){if(error instanceof CloudHttpError&&error.status===412){cached.reply=null;return}throw error}
 }
 wake():Promise<void>{
  if(this.incoming)return this.incoming
  const p=this.process(this.lifetime);this.incoming=p
  void p.then(()=>{if(this.incoming===p)this.incoming=null},()=>{if(this.incoming===p)this.incoming=null})
  return p
 }
 async settle():Promise<void>{await Promise.allSettled([this.incoming,...this.outbound.values()]);this.handled.clear()}
 call(peer:CloudDirectoryRecord,request:ConnectRequest,external?:AbortSignal):Promise<ConnectReply>{
  const previous=this.outbound.get(peer.uid)
  // Serialize requests to a peer, including background status/revocation operations.
  const next=Promise.resolve(previous).catch(()=>undefined).then(()=>this.exchange(peer,request,external))
  this.outbound.set(peer.uid,next)
  void next.then(()=>{if(this.outbound.get(peer.uid)===next)this.outbound.delete(peer.uid)},()=>{if(this.outbound.get(peer.uid)===next)this.outbound.delete(peer.uid)})
  return next
 }
 private async exchange(peer:CloudDirectoryRecord,request:ConnectRequest,external?:AbortSignal):Promise<ConnectReply>{
  const signal=AbortSignal.any([this.lifetime,...(external?[external]:[]),AbortSignal.timeout(request.kind==='read-open'||request.kind==='read-batch'||request.kind==='read-delta-batch'?CLOUD_SYNC_CALL_MS:CLOUD_CALL_MS)])
  const uid=this.directory.uid,id=randomBytes(16).toString('hex'),path='slots/'+peer.uid
  const packet=seal(this.directory.identity,uid,peer,id,'request',request,Math.round(this.directory.now()))
  const data={from:uid,code:this.directory.identity.code,id,created:serverTime,request:packet}
  let submitted=false,started=false,completedSlot:CloudResult|undefined
  try{
   // Create-only compare-and-swap. On uncertain delivery, inspect only our own call before retrying.
   while(!submitted){
    signal.throwIfAborted()
    try{started=true;await this.db.put(path,data,signal,'null_etag');submitted=true}
    catch(error){
     if(!(error instanceof CloudHttpError&&(error.status===401||error.status===403||error.status===412))&&!transient(error))throw error
     const seen=await this.db.get(path,signal).catch(()=>null)
     if(seen&&isCloudSlot(seen.value)&&seen.value.from===uid&&seen.value.id===id)submitted=true
     if(!submitted)await delay(300+Math.floor(Math.random()*250),undefined,{signal,ref:false})
    }
   }
   let wait=request.kind==='read-open'?250:80
   for(;;){
    signal.throwIfAborted()
    let completed:CloudResult|undefined
    try{completed=await this.db.get(path,signal,true)}
    catch(error){if(!transient(error))throw error}
    if(completed){
     const confirmed=completed.value
     if(!isCloudSlot(confirmed)||confirmed.from!==uid||confirmed.id!==id||!completed.etag)throw new Error('CONNECT_CLOUD_PROTOCOL')
     if(confirmed.reply!==undefined){
      completedSlot=completed
      const opened=unseal(this.directory.identity,uid,peer,id,'reply',cloudReplyPacket(confirmed.reply),confirmed.created)
      if(!connectRecord(opened))throw new Error('CONNECT_CLOUD_PROTOCOL')
      if(exactKeys(opened,['ok','reply'])&&opened.ok===true&&isConnectReply(opened.reply))return opened.reply
      if(exactKeys(opened,['ok','code'])&&opened.ok===false){
       const code=opened.code
       if(code==='CONNECT_ACCESS_DENIED'||isConnectOperationError(code)||isCloudError(code))throw new Error(code)
      }
      throw new Error('CONNECT_CLOUD_PROTOCOL')
     }
    }
    await delay(wait,undefined,{signal,ref:false});wait=Math.min(request.kind==='read-open'?900:450,Math.ceil(wait*1.5))
   }
  }catch(error){
   if(signal.aborted){if(this.lifetime.aborted||external?.aborted)throw new Error('CONNECT_CLOUD_SESSION');throw new Error(submitted?'CONNECT_CLOUD_TIMEOUT':'CONNECT_CLOUD_BUSY')}
   if(error instanceof Error&&(error.message==='CONNECT_ACCESS_DENIED'||isConnectOperationError(error.message)))throw error
   throw netFault(error)
  }finally{
   if(started){const cleanup=AbortSignal.timeout(2200)
    if(completedSlot?.etag)await removeSlot(this.db,path,completedSlot,cleanup).catch(()=>undefined)
    else await cleanupOwnCall(this.db,path,uid,id,cleanup).catch(()=>undefined)
   }
  }
 }
}
