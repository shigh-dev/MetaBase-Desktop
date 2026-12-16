// src/main/modules/connect/cloud/events.ts
import { setTimeout as delay } from 'node:timers/promises'
import type { CloudDatabase } from './client'
import { netFault } from './client'
// Listen only to the device-owned slot ID, not its large encrypted payload.
// SSE is a wake-up signal; polling still verifies the actual slot.
export async function watchSlot(db:CloudDatabase,path:string,signal:AbortSignal,onWake:()=>Promise<void>,onState:(error?:Error)=>void):Promise<void>{
 let retry=500
 while(!signal.aborted){
  const attempt=new AbortController(),joined=AbortSignal.any([signal,attempt.signal])
  let idle:ReturnType<typeof setTimeout>|undefined
  const arm=(ms=45_000)=>{clearTimeout(idle);idle=setTimeout(()=>attempt.abort(),ms);idle.unref()}
  try{
   arm(5_000)
   const response=await db.stream(path,joined),reader=response.body?.getReader()
   if(!reader)throw new Error('CONNECT_CLOUD_PROTOCOL')
   arm();const decoder=new TextDecoder();let pending=''
   try{
    onState();retry=500
    for(;;){
     const {done,value}=await reader.read();if(done)throw new Error('CONNECT_CLOUD_OFFLINE')
     arm();onState();pending+=decoder.decode(value,{stream:true})
     if(pending.length>16_384)throw new Error('CONNECT_CLOUD_PAYLOAD')
     for(;;){
      const match=/\r?\n\r?\n/.exec(pending);if(!match)break
      const event=pending.slice(0,match.index);pending=pending.slice(match.index+match[0].length)
      const name=/^event:\s*([^\r\n]+)/m.exec(event)?.[1]?.trim()
      if(name==='cancel')throw new Error('CONNECT_CLOUD_RULES')
      if(name==='auth_revoked')throw new Error('CONNECT_CLOUD_AUTH')
      if(name==='put'||name==='patch')await onWake()
     }
    }
   }finally{attempt.abort();await reader.cancel().catch(()=>undefined);reader.releaseLock()}
  }catch(error){
   if(signal.aborted)break
   onState(netFault(error))
   // HTTPS polling remains available when a network or proxy interrupts streaming.
   try{await onWake();onState()}catch(e){onState(netFault(e))}
   await delay(retry,undefined,{signal,ref:false}).catch(()=>undefined)
   retry=Math.min(2_000,retry*2)
  }finally{clearTimeout(idle);attempt.abort()}
 }
}
