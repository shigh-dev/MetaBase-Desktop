// src/renderer/src/features/connect/components/PairingPanel.tsx
import { useState } from 'react'
import { Send,Check,X,RefreshCw,ArrowDownLeft,ArrowUpRight } from 'lucide-react'
import { CONNECT_CONSENT_POLICY } from '../../../../../shared/contracts/connect/connect.consent'
import { CONNECT_METHODS as M } from '../../../../../shared/contracts/connect/connect.control'
import { formatConnectDeviceId,isConnectDeviceId } from '../../../../../shared/contracts/connect/connect.device-id'
import type { ConnectController } from '../hooks/useConnect'
import type { ConnectText } from '../hooks/useConnectText'
import { actionClass,inputClass,panelClass,primaryClass } from '../connect.ui'
export default function PairingPanel({c,t}:{c:ConnectController;t:ConnectText}){
 const [id,setId]=useState(''),[invalid,setInvalid]=useState(false)
 const running=c.status?.running===true,valid=isConnectDeviceId(id),self=id===c.status?.shortId,waiting=(c.status?.outgoing.length??0)>0
 const submit=async()=>{if(!valid||self){setInvalid(true);return}if(await c.action(M.PAIR,{deviceId:id}))setId('')}
 const groups=[{name:t.incoming,peers:c.status?.pending??[],incoming:true},{name:t.outgoing,peers:c.status?.outgoing??[],incoming:false}]
 return <section className={panelClass}><h2 className="font-semibold">{t.pair}</h2>
 <form className="space-y-2" onSubmit={e=>{e.preventDefault();void submit()}}>
 <label className="block text-xs text-content-secondary" htmlFor="connect-target-id">{t.targetId}</label>
 <input id="connect-target-id" aria-invalid={invalid||self} placeholder="000 000 000 000" dir="ltr" inputMode="numeric" autoComplete="off" spellCheck={false} className={`${inputClass} font-mono tracking-widest`} value={id.replace(/(\d{3})(?=\d)/g,'$1 ')} disabled={!running||c.busy||waiting} onChange={e=>{setInvalid(false);setId(e.target.value.replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-0x06f0)).replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-0x0660)).replace(/\s/g,'').slice(0,32))}}/>
 {(invalid||self)&&<p role="alert" className="text-xs text-danger">{self?t.errSelf:t.errId}</p>}
 <button type="submit" className={`${primaryClass} w-full`} disabled={!running||c.busy||waiting||!valid||self}><Send className="size-4"/>{t.connect}</button>
 {running&&<p className="text-xs text-content-secondary">{t.reconnectHint}</p>}
 {!running&&<p className="text-xs text-content-secondary">{t.enableFirst}</p>}
 </form>
 {groups.filter(g=>g.peers.length).map(g=><div key={g.name} className="space-y-2 border-t border-line pt-3"><h3 className="flex items-center gap-1 text-xs font-medium text-content-secondary">{g.incoming?<ArrowDownLeft className="size-4"/>:<ArrowUpRight className="size-4"/>}{g.name}</h3>{g.peers.map(p=><div key={p.peerId} className="space-y-2 rounded-lg border border-line p-3"><p className="truncate font-medium" title={p.label}>{p.label}</p><bdi className="text-xs text-content-secondary">{formatConnectDeviceId(p.shortId??'')}</bdi>{g.incoming?<p className="text-xs text-content-secondary">{t.approveConsent}</p>:<p className="text-xs text-content-secondary">{t.pending}</p>}<div className="flex flex-wrap gap-2"><button type="button" className={g.incoming?primaryClass:actionClass} disabled={c.busy||!p.requestId} onClick={()=>g.incoming?c.secureAction(t.approveConsent,M.APPROVE,{peerId:p.peerId,requestId:p.requestId,consentPolicy:CONNECT_CONSENT_POLICY}):void c.action(M.CONFIRM,{peerId:p.peerId})}>{g.incoming?<Check className="size-4"/>:<RefreshCw className="size-4"/>}{g.incoming?t.approve:t.confirm}</button><button type="button" className={actionClass} disabled={c.busy||!p.requestId} onClick={()=>void c.action(M.CANCEL_PAIR,{peerId:p.peerId,requestId:p.requestId})}><X className="size-4"/>{g.incoming?t.reject:t.cancel}</button></div></div>)}</div>)}
 </section>
}
