// src/renderer/src/features/connect/hooks/syncDriver.ts
import { CONNECT_METHODS as M } from '../../../../../shared/contracts/connect/connect.control'
import { isConnectSyncStatus } from '../../../../../shared/contracts/connect/connect.views'
import type { ConnectSyncStatus } from '../../../../../shared/contracts/connect/connect.sync'
export type ConnectInvoke=<T>(method:string,payload:unknown)=>Promise<T>
export function waitForStep(ms:number,signal:AbortSignal):Promise<void>{
 return new Promise((resolve,reject)=>{if(signal.aborted){reject(signal.reason);return}const stop=()=>{clearTimeout(timer);signal.removeEventListener('abort',stop);reject(signal.reason)};const timer=window.setTimeout(()=>{signal.removeEventListener('abort',stop);resolve()},ms);signal.addEventListener('abort',stop,{once:true});if(signal.aborted)stop()})
}
// No overlapping RPCs. Cancel after any in-flight call settles; never loop after failure or unmount.
export async function driveConnectSync(invoke:ConnectInvoke,peerId:string,signal:AbortSignal,progress:(status:ConnectSyncStatus)=>void):Promise<void>{
 let started=false,complete=false;const deadline=performance.now()+55*60*1000
 try{
  signal.throwIfAborted();const first=await invoke<unknown>(M.SYNC_BEGIN,{peerId});started=true
  if(!isConnectSyncStatus(first)||first.peerId!==peerId||first.state!=='syncing')throw new Error('CONNECT_SYNC_INVALID')
  signal.throwIfAborted();progress(first)
  while(performance.now()<deadline){
   await waitForStep(650,signal);const next=await invoke<unknown>(M.SYNC_STEP,{peerId});signal.throwIfAborted()
   if(!isConnectSyncStatus(next)||next.peerId!==peerId||next.state==='idle')throw new Error('CONNECT_SYNC_INVALID')
   progress(next);if(next.state==='complete'){complete=true;return}
  }
  throw new Error('CONNECT_SYNC_DEADLINE')
 }finally{if(started&&!complete)await invoke(M.SYNC_CANCEL,{}).catch(()=>undefined)}
}
