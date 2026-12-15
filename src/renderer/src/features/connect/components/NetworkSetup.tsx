// src/renderer/src/features/connect/components/NetworkSetup.tsx
import { useCallback,useEffect,useState } from 'react'
import { CONNECT_NETWORK_METHODS as N,isNetworkAdminView,type NetworkAdminView } from '../../../../../shared/contracts/connect/connect.network-control'
import { connectInvoke,type ConnectController } from '../hooks/useConnect'
import type { ConnectText } from '../hooks/useConnectText'
import { actionClass } from '../connect.ui'
import HubSetupDialog from './HubSetupDialog'
import HubDevicesPanel from './HubDevicesPanel'
import type { ConnectStatus } from '../../../../../shared/contracts/connect/connect.transport'
function ConnectionDiagnostics({status,view,t}:{status:ConnectStatus;view:NetworkAdminView;t:ConnectText}){
 const n=status.network
 return <div className="space-y-2 rounded-lg border border-line p-3 text-xs" role="status">
  <p className="font-medium text-content">{t.networkDiagnostics}</p>
  <div className="flex items-center justify-between gap-2"><span>{t.networkLan}</span><span className="text-content-secondary">{status.running?(n?.lan?t.lanReady:t.lanUnavailable):t.stopped}</span></div>
  {view.mode==='host'&&<div className="flex items-center justify-between gap-2"><span>{t.networkHost}</span><span className={view.hostError?'text-danger':'text-content-secondary'}>{view.hostError?t.networkHostFailed:view.hostRunning?t.running:t.stopped}</span></div>}
  <div className="flex items-center justify-between gap-2"><span>{t.networkInternet}</span><span className="text-content-secondary">{!status.running?t.stopped:n?.mode==='hub-ready'?t.hubReady:n?.provisioning==='pending'?t.hubApprovalPending:n?.provisioning==='denied'?t.hubApprovalDenied:n?.mode==='invalid'?t.hubInvalid:n?.mode==='lan'?t.hubNotConfigured:t.hubWaiting}</span></div>
  {view.mode!=='lan'&&<p className="text-content-secondary">{t.networkExternalTest}</p>}
 </div>
}

export default function NetworkSetup({c,t}:{c:ConnectController;t:ConnectText}){
 const status=c.status,[open,setOpen]=useState(false),[view,setView]=useState<NetworkAdminView|null>(null),[error,setError]=useState(false),[revision,setRevision]=useState(0)
 const reload=useCallback(()=>setRevision(v=>v+1),[])
 useEffect(()=>{if(!open)return;let alive=true;const load=async()=>{try{const value=await connectInvoke<unknown>(N.STATUS,{});if(!isNetworkAdminView(value))throw new Error('invalid');if(alive){setView(value);setError(false)}}catch{if(alive)setError(true)}};void load();const timer=window.setInterval(()=>void load(),5000);return()=>{alive=false;clearInterval(timer)}},[open,revision,status?.running])
 if(!status)return null
 const network=status.network,state=network?.mode==='hub-ready'?t.hubReady:network?.provisioning==='pending'?t.hubApprovalPending:network?.provisioning==='denied'?t.hubApprovalDenied:network?.mode==='invalid'?t.hubInvalid:network?.mode==='lan'?t.hubNotConfigured:t.hubWaiting
 return <div className="space-y-2 border-t border-line pt-3">
  {status.running&&network&&<p className="text-xs text-content-secondary" role="status">{state} · {network.lan?t.lanReady:t.lanUnavailable}</p>}
  <button type="button" aria-expanded={open} className={`${actionClass} w-full`} disabled={c.busy} onClick={()=>setOpen(v=>!v)}>{t.networkSettings}</button>
  {open&&<div className="space-y-3">{error&&<p role="alert" className="text-xs text-danger">{t.failed}</p>}{view&&<>
   <ConnectionDiagnostics status={status} view={view} t={t}/>
   <HubSetupDialog key={`${view.mode}:${view.hubAddress??''}:${view.hostPort??''}`} c={c} t={t} view={view} onSaved={reload}/>
   {view.hubAddress&&<button type="button" className={`${actionClass} w-full`} disabled={c.busy} onClick={()=>void c.action(N.COPY,{value:'hub'}).then(ok=>{if(ok)c.setMessage('copied')})}>{t.networkCopyHub}</button>}
   {view.localPeerId&&<button type="button" className={`${actionClass} w-full`} disabled={c.busy} onClick={()=>void c.action(N.COPY,{value:'identity'}).then(ok=>{if(ok)c.setMessage('copied')})}>{t.networkCopyIdentity}</button>}
   {view.mode==='host'&&<HubDevicesPanel c={c} t={t}/>}
  </>}</div>}
 </div>
}
