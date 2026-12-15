// src/renderer/src/features/connect/components/HubSetupDialog.tsx
import { useState } from 'react'
import { CONNECT_NETWORK_METHODS as N } from '../../../../../shared/contracts/connect/connect.network-control'
import { isHubPort,isPublicHubAddress,parseHubAddress } from '../../../../../shared/contracts/connect/connect.network'
import type { NetworkAdminView } from '../../../../../shared/contracts/connect/connect.network-control'
import type { ConnectController } from '../hooks/useConnect'
import type { ConnectText } from '../hooks/useConnectText'
import { inputClass,primaryClass } from '../connect.ui'
export default function HubSetupDialog({c,t,view,onSaved}:{c:ConnectController;t:ConnectText;view:NetworkAdminView;onSaved:()=>void}){
 const previous=view.mode==='host'?view.hubAddress?.split('/')??[]:[]
 const [mode,setMode]=useState<'lan'|'client'|'host'>(view.mode==='host'?'host':view.mode==='client'?'client':'lan'),[kind,setKind]=useState<'tcp'|'wss'>(previous[1]==='dns4'?'wss':'tcp'),[address,setAddress]=useState(view.mode==='client'?view.hubAddress??'':''),[host,setHost]=useState(previous[2]??''),[publicPort,setPublicPort]=useState(previous[4]??'47835'),[localPort,setLocalPort]=useState(String(view.hostPort??47835)),[invalid,setInvalid]=useState(false)
 const running=c.status?.running===true,publicAddress=kind==='wss'?`/dns4/${host.trim().toLowerCase()}/tcp/443/tls/ws`:`/ip4/${host.trim()}/tcp/${publicPort.trim()}`
 const submit=()=>{
  try{
   let payload:Record<string,unknown>={mode}
   if(mode==='client')payload={...payload,hubAddress:parseHubAddress(address.trim()).address}
   if(mode==='host'){const port=Number(localPort);if(!isPublicHubAddress(publicAddress)||!isHubPort(port))throw new Error('invalid');payload={...payload,publicAddress,listenPort:port}}
   setInvalid(false);c.secureAction(t.networkSave,N.CONFIGURE,payload,onSaved)
  }catch{setInvalid(true)}
 }
 return <form className="space-y-3" onSubmit={e=>{e.preventDefault();submit()}}>
  {running&&<p className="text-xs text-content-secondary">{t.networkStopFirst}</p>}
  <fieldset disabled={running||c.busy} className="space-y-2 disabled:opacity-60"><legend className="text-xs font-medium text-content-secondary">{t.networkMode}</legend>
   <select className={inputClass} value={mode} onChange={e=>{const next=e.target.value;if(next==='lan'||next==='client'||next==='host'){setMode(next);setInvalid(false)}}}><option value="lan">{t.networkLan}</option><option value="client">{t.networkClient}</option><option value="host">{t.networkHost}</option></select>
   {mode==='client'&&<><label className="block text-xs text-content-secondary">{t.networkHubAddress}<input className={`${inputClass} mt-1`} dir="ltr" spellCheck={false} autoComplete="off" value={address} maxLength={182} onChange={e=>setAddress(e.target.value)}/></label><p className="text-xs text-content-secondary">{t.networkPinHint}</p></>}
   {mode==='host'&&<><label className="block text-xs text-content-secondary">{t.networkTransport}<select className={`${inputClass} mt-1`} value={kind} onChange={e=>{const next=e.target.value;if(next==='tcp'||next==='wss'){setKind(next);setLocalPort(next==='wss'?'47836':'47835')}}}><option value="tcp">TCP / IPv4</option><option value="wss">WSS / TLS 443</option></select></label>
    <label className="block text-xs text-content-secondary">{kind==='tcp'?t.networkPublicIp:t.networkDomain}<input className={`${inputClass} mt-1`} dir="ltr" spellCheck={false} value={host} maxLength={90} onChange={e=>setHost(e.target.value)}/></label>
    {kind==='tcp'&&<label className="block text-xs text-content-secondary">{t.networkPublicPort}<input className={`${inputClass} mt-1`} dir="ltr" inputMode="numeric" value={publicPort} maxLength={5} onChange={e=>setPublicPort(e.target.value)}/></label>}
    <label className="block text-xs text-content-secondary">{t.networkLocalPort}<input className={`${inputClass} mt-1`} dir="ltr" inputMode="numeric" value={localPort} maxLength={5} onChange={e=>setLocalPort(e.target.value)}/></label>
    <p className="text-xs text-content-secondary">{kind==='wss'?t.networkWssHint:t.networkHostHint}</p></>}
   {invalid&&<p className="text-xs text-danger" role="alert">{t.networkInvalidInput}</p>}
   <button type="submit" className={`${primaryClass} w-full`} disabled={c.busy||running}>{t.networkSave}</button>
  </fieldset>
 </form>
}
