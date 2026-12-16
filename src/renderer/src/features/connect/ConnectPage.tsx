// src/renderer/src/features/connect/ConnectPage.tsx
import { useState } from 'react'
import { CONNECT_METHODS as M } from '../../../../shared/contracts/connect/connect.control'
import { connectInvoke } from './hooks/useConnect'
import { Network,AlertCircle,CheckCircle2,LoaderCircle,ArrowLeft } from 'lucide-react'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
import { useConnect } from './hooks/useConnect'
import { useConnectText,connectErrorText,pairDenialText } from './hooks/useConnectText'
import { actionClass } from './connect.ui'
import DeviceControls from './components/DeviceControls'
import PairingPanel from './components/PairingPanel'
import TrustedDevices from './components/TrustedDevices'
import ConnectAuthDialog from './components/ConnectAuthDialog'
import BranchWorkspace from './BranchWorkspace'
import ShareEditor from './components/ShareEditor'
function Content(){
  const {t,locale}=useConnectText(),c=useConnect(),[selected,setSelected]=useState<string|null>(null)
  const peer=c.status?.peers.find(p=>p.peerId===selected)
  const remoteDenied=c.status?.health?.some(h=>h.peerId===selected&&h.state==='denied')===true
  return <div className="space-y-4 text-content"><header className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><Network className="size-6"/><h1 className="text-xl font-semibold">{t.title}</h1></div>{c.busy&&<span role="status" className="flex items-center gap-1.5 text-xs text-content-secondary"><LoaderCircle className="size-4 animate-spin motion-reduce:animate-none"/>{t.busy}</span>}</header>
  {c.error&&<p role="alert" className="flex items-center gap-2 rounded-lg border border-line p-3 text-sm text-danger"><AlertCircle className="size-4 shrink-0"/><span>{connectErrorText(t,c.error)}{c.error.startsWith('CONNECT_')&&<> <bdi className="font-mono text-xs">({c.error})</bdi></>}</span></p>}
  {!c.message&&!c.error&&c.status?.pairOutcome&&<p role="status" className="text-sm text-content-secondary">{c.status.pairOutcome==='trusted'?t.connected:c.status.pairOutcome==='expired'?t.errExpired:pairDenialText(t,c.status.pairReason)}</p>}
  {c.message&&<p role="status" className="flex items-center gap-2 text-sm">{c.message==='denied'||c.message==='notReachable'?<AlertCircle className="size-4 shrink-0 text-danger"/>:<CheckCircle2 className="size-4 shrink-0"/>}{c.message==='denied'?pairDenialText(t,c.status?.pairReason):t[c.message]}</p>}
  {peer?.role?<><button type="button" className={actionClass} disabled={c.busy} onClick={()=>setSelected(null)}><ArrowLeft className="size-4 rtl:rotate-180"/>{t.trusted}</button>{peer.role==='owner'?<BranchWorkspace key={peer.peerId+':'+peer.pairedAt+':'+c.viewEpoch+':'+remoteDenied} peer={peer} c={c} t={t} locale={locale}/>:<section className="space-y-3"><h2 className="font-semibold">{peer.label} · {t.ownerRole}</h2><ShareEditor key={peer.peerId} c={c} t={t} peerId={peer.peerId}/></section>}</>:<><div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2"><DeviceControls c={c} t={t}/><PairingPanel c={c} t={t}/></div><TrustedDevices c={c} t={t} selected={selected} onSelect={p=>{if(p.role==='owner'){void c.run(async signal=>{await connectInvoke(M.OPEN_WORKSPACE,{peerId:p.peerId});signal.throwIfAborted()}).then(ok=>{if(ok)setSelected(p.peerId)})}else setSelected(p.peerId)}}/></>}
  {c.auth&&<ConnectAuthDialog key={c.auth.label} label={c.auth.label} t={t} onCancel={c.closeAuth} onSubmit={c.submitAuth}/>}
  </div>
}
export default function ConnectPage(){return <WorkspaceLayout requiredPermission={{code:'organization.manage',scope:'TENANT'}}>{()=> <Content/>}</WorkspaceLayout>}
