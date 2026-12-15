// src/renderer/src/features/connect/components/HubDevicesPanel.tsx
import { useCallback,useEffect,useState } from 'react'
import { CONNECT_NETWORK_METHODS as N,isHubDevicesView,type HubDevicesView,type HubDevice } from '../../../../../shared/contracts/connect/connect.network-control'
import { formatConnectDeviceId } from '../../../../../shared/contracts/connect/connect.device-id'
import { connectInvoke,type ConnectController } from '../hooks/useConnect'
import type { ConnectText } from '../hooks/useConnectText'
import { actionClass } from '../connect.ui'
export default function HubDevicesPanel({c,t}:{c:ConnectController;t:ConnectText}){
 const [page,setPage]=useState<HubDevicesView|null>(null),[offset,setOffset]=useState(0),[verified,setVerified]=useState<string|null>(null),[error,setError]=useState(false),[revision,setRevision]=useState(0)
 const reload=useCallback(()=>setRevision(v=>v+1),[])
 useEffect(()=>{let alive=true;const load=async()=>{try{const value=await connectInvoke<unknown>(N.DEVICES,{offset});if(!isHubDevicesView(value))throw new Error('invalid');if(alive){setPage(value);setError(false)}}catch{if(alive)setError(true)}};void load();const timer=window.setInterval(()=>void load(),5000);return()=>{alive=false;clearInterval(timer)}},[offset,revision])
 const decide=(item:HubDevice)=>{if(item.fixed||verified!==item.peerId)return;c.secureAction(item.state==='pending'?t.approve:t.revoke,N.DECIDE,{peerId:item.peerId,decision:item.state==='pending'?'approve':'revoke',verified:true},()=>{setVerified(null);reload()})}
 return <section className="space-y-2 rounded-lg border border-line p-3">
  <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-medium">{t.networkDevices}</h3><button className={actionClass} type="button" disabled={c.busy} onClick={reload}>{t.refresh}</button></div>
  <p className="text-xs text-content-secondary">{t.networkVerifyHint}</p>
  {error&&<p className="text-xs text-danger" role="alert">{t.failed}</p>}
  {page?.items.length===0&&<p className="text-xs text-content-secondary">{t.networkNoDevices}</p>}
  {page?.items.map(item=><div className="space-y-1 border-t border-line pt-2" key={item.peerId}><div className="flex flex-wrap justify-between gap-1"><bdi className="font-medium text-sm">{formatConnectDeviceId(item.deviceId)}</bdi><span className="text-xs text-content-secondary">{item.fixed?t.networkHost:item.state==='pending'?t.pending:t.approved}</span></div><bdi dir="ltr" className="block break-all font-mono text-xs text-content-secondary select-all">{item.peerId}</bdi>{!item.fixed&&<><label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={verified===item.peerId} onChange={e=>setVerified(e.target.checked?item.peerId:null)}/>{t.networkVerified}</label><button type="button" className={actionClass} disabled={c.busy||verified!==item.peerId} onClick={()=>decide(item)}>{item.state==='pending'?t.approve:t.revoke}</button></>}</div>)}
  {!!page&&page.total>25&&<div className="flex items-center justify-between gap-2"><button type="button" className={actionClass} disabled={offset===0||c.busy} onClick={()=>{setVerified(null);setOffset(Math.max(0,offset-25))}}>‹</button><bdi className="text-xs">{Math.min(offset+1,page.total)}–{Math.min(offset+25,page.total)} / {page.total}</bdi><button type="button" className={actionClass} disabled={offset+25>=page.total||c.busy} onClick={()=>{setVerified(null);setOffset(offset+25)}}>›</button></div>}
 </section>
}
