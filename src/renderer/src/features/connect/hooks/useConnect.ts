// src/renderer/src/features/connect/hooks/useConnect.ts
import { useCallback,useEffect,useRef,useState } from 'react'
import { isConnectDataDenial } from '../../../../../shared/contracts/connect/connect.cloud'
import { CONNECT_METHODS as M } from '../../../../../shared/contracts/connect/connect.control'
import { isConnectStatus } from '../../../../../shared/contracts/connect/connect.views'
import type { ConnectStatus } from '../../../../../shared/contracts/connect/connect.transport'
import type { ConnectSyncStatus } from '../../../../../shared/contracts/connect/connect.sync'
import { driveConnectSync,type ConnectInvoke } from './syncDriver'
export const connectInvoke:ConnectInvoke=(method,payload)=>window.api.rpc.invoke(method,payload)
type Message='saved'|'reachable'|'notReachable'|'pending'|'denied'|'complete'|'cancelled'|'copied'|'connected'|'approved'|'requestCancelled'|'revokedLocal'|'revocationPending'|'revocationComplete'|'consentGranted'
type AuthRequest={label:string;work:(password:string)=>void|Promise<void>}
const sessionError=(code:string)=>['ACCESS_DENIED','AUTH_REQUIRED','LOCK_REQUIRED','SESSION_EXPIRED','SETUP_REQUIRED','CONNECT_SESSION_INVALID','CONNECT_OWNER_REQUIRED'].includes(code)
const codeOf=(error:unknown)=>error instanceof Error?error.message:'UNAVAILABLE'
export function useConnect(){
  const [status,setStatus]=useState<ConnectStatus|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[message,setMessage]=useState<Message|null>(null)
  const [auth,setAuth]=useState<AuthRequest|null>(null),[progress,setProgress]=useState<ConnectSyncStatus|null>(null),[viewEpoch,setViewEpoch]=useState(0)
  const active=useRef(false),operation=useRef<AbortController|null>(null),revision=useRef(0),polling=useRef(false),authRef=useRef<AuthRequest|null>(null)
  const refresh=useCallback(async(signal:AbortSignal)=>{
    const v=await connectInvoke<unknown>(M.STATUS,{})
    signal.throwIfAborted()
    if(!isConnectStatus(v))throw new Error('CONNECT_STATUS_INVALID')
    if(active.current)setStatus(v)
  },[])
  const report=useCallback((e:unknown)=>{
    if(!active.current)return
    const code=codeOf(e);setError(code)
    if(sessionError(code)){setStatus(null);setViewEpoch(x=>x+1);authRef.current=null;setAuth(null)}
    else if((isConnectDataDenial(code)&&code!=='CONNECT_POLICY_MISMATCH'&&code!=='CONNECT_CONSENT_REQUIRED')||code==='CONNECT_CACHE_UNAVAILABLE')setViewEpoch(x=>x+1)
  },[])
  const run=useCallback(async(work:(signal:AbortSignal)=>Promise<void>):Promise<boolean>=>{
    if(!active.current)return false
    if(operation.current){report(new Error('BUSY'));return false}
    const controller=new AbortController();operation.current=controller;revision.current++
    setBusy(true);setError(null);setMessage(null)
    try{await work(controller.signal);controller.signal.throwIfAborted();return true}
    catch(e){if(!controller.signal.aborted)report(e);return false}
    finally{if(operation.current===controller)operation.current=null;if(active.current)setBusy(false)}
  },[report])
  useEffect(()=>{
    active.current=true
    const id=window.setTimeout(()=>void run(refresh),0)
    return()=>{active.current=false;revision.current++;clearTimeout(id);operation.current?.abort();authRef.current=null}
  },[run,refresh])
  // Passive status only, never automatic business requests or password retries.
  useEffect(()=>{
    if(!status?.running)return
    let disposed=false
    const tick=async()=>{
      if(disposed||!active.current||operation.current||polling.current||document.hidden)return
      polling.current=true;const generation=revision.current
      try{const v=await connectInvoke<unknown>(M.STATUS,{});if(!disposed&&active.current&&generation===revision.current){if(!isConnectStatus(v))throw new Error('CONNECT_STATUS_INVALID');setStatus(v);setMessage(old=>v.pairOutcome&&old==='pending'?null:old==='revocationPending'&&v.pendingRevocations===0?'revocationComplete':old)}}
      catch(e){if(!disposed&&active.current&&generation===revision.current&&codeOf(e)!=='BUSY')report(e)}
      finally{polling.current=false}
    }
    const id=window.setInterval(()=>void tick(),3000),visible=()=>{if(!document.hidden)void tick()}
    document.addEventListener('visibilitychange',visible)
    return()=>{disposed=true;clearInterval(id);document.removeEventListener('visibilitychange',visible)}
  },[status?.running,report])
  const requestAuth=(label:string,work:AuthRequest['work'])=>{if(!active.current||operation.current||authRef.current)return;const next={label,work};authRef.current=next;setAuth(next)}
  const closeAuth=()=>{authRef.current=null;setAuth(null)}
  const submitAuth=(password:string)=>{const req=authRef.current;if(!req||!password)return;closeAuth();void req.work(password)}
  const action=async(method:string,payload:Record<string,unknown>,password?:string)=>{
    let accepted=false
    const ok=await run(async signal=>{
      try{
        const value=await connectInvoke<{state?:string;remotePending?:boolean;remoteConfirmed?:boolean}>(method,password===undefined?payload:{...payload,password})
        signal.throwIfAborted();accepted=value.state!=='denied'
        if(method===M.PROBE){setMessage(value.state==='trusted'?'reachable':'notReachable');if(value.state==='denied')setViewEpoch(x=>x+1)}
        if(method===M.PAIR||method===M.CONFIRM){if(value.state==='pending')setMessage('pending');if(value.state==='denied')setMessage('denied');if(value.state==='trusted')setMessage('connected')}
        if(method===M.INVITE)setMessage('copied')
        if(method===M.APPROVE)setMessage('approved')
        if(method===M.SHARE)setMessage('consentGranted')
        if(method===M.REVOKE)setMessage(value.remotePending?'revocationPending':value.remoteConfirmed?'revocationComplete':'revokedLocal')
        if(method===M.CANCEL_PAIR)setMessage(value.state==='trusted'?'connected':'requestCancelled')
      }catch(e){if(!signal.aborted&&!sessionError(codeOf(e)))await refresh(signal).catch(()=>undefined);throw e}
      await refresh(signal)
    })
    return ok&&accepted
  }
  const secureAction=(label:string,method:string,payload:Record<string,unknown>,onSuccess?:()=>void)=>requestAuth(label,async password=>{if(await action(method,payload,password))onSuccess?.()})
  const synchronize=async(peerId:string,onComplete:(signal:AbortSignal)=>Promise<void>)=>{
    await run(async signal=>{setProgress(null);try{await driveConnectSync(connectInvoke,peerId,signal,v=>{if(active.current)setProgress(v)});signal.throwIfAborted();await onComplete(signal);signal.throwIfAborted();setMessage('complete')}catch(e){
      if(active.current&&!sessionError(codeOf(e))){
        // Sync may have purged obsolete permissions; reload only the verified published cache.
        try{await onComplete(new AbortController().signal)}catch{if(active.current)setViewEpoch(x=>x+1)}
      }
      if(signal.aborted){if(active.current)setMessage('cancelled');return}throw e
    }finally{if(active.current)setProgress(null)}})
  }
  return {status,busy,error,viewEpoch,message,setMessage,progress,auth,requestAuth,closeAuth,submitAuth,secureAction,run,refresh,action,synchronize,cancel:()=>operation.current?.abort()}
}
export type ConnectController=ReturnType<typeof useConnect>
