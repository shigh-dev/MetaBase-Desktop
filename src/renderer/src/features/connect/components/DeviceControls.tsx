// src/renderer/src/features/connect/components/DeviceControls.tsx
import { Copy,Power,Monitor,RefreshCw } from 'lucide-react'
import { CONNECT_METHODS as M } from '../../../../../shared/contracts/connect/connect.control'
import { formatConnectDeviceId } from '../../../../../shared/contracts/connect/connect.device-id'
import type { ConnectController } from '../hooks/useConnect'
import type { ConnectText } from '../hooks/useConnectText'
import { UiStatusBadge } from '@renderer/components/ui/UiStatusBadge'
import { actionClass,panelClass,primaryClass } from '../connect.ui'
export { actionClass,inputClass,panelClass,primaryClass } from '../connect.ui'
export default function DeviceControls({c,t}:{c:ConnectController;t:ConnectText}){
 const running=c.status?.running===true,id=c.status?.shortId,ready=running&&c.status?.network?.mode==='ready'
 return <section className={`${panelClass} mb-panel mb-connect-panel`}>
  <div className="flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-semibold"><Monitor className="size-5 shrink-0 text-content-secondary"/>{t.thisDevice}</h2><button type="button" className={actionClass} title={t.refresh} aria-label={t.refresh} disabled={c.busy} onClick={()=>void c.run(c.refresh)}><RefreshCw className="size-4"/></button></div>
  <div className="flex items-center gap-2 text-xs text-content-secondary" role="status"><UiStatusBadge tone={ready?"success":"neutral"}>{c.status===null?t.unknown:running?(ready?t.running:t.cloudReconnecting):t.stopped}</UiStatusBadge></div>
  <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs text-content-secondary">{t.deviceId}</p><bdi className="font-mono text-xl font-semibold tabular-nums">{id?formatConnectDeviceId(id):'—'}</bdi></div>{id&&<button type="button" className={actionClass} title={t.copyId} aria-label={t.copyId} disabled={c.busy} onClick={()=>void c.action(M.INVITE,{})}><Copy className="size-4"/></button>}</div>
  <button type="button" className={`${running?actionClass:primaryClass} w-full`} disabled={c.busy||c.status===null} onClick={()=>c.secureAction(running?t.stop:t.start,running?M.STOP:M.START,{})}><Power className="size-4"/>{running?t.stop:t.start}</button>
  {running&&c.status?.network?.error&&<p role="alert" className="text-xs text-danger">{t[c.status.network.error]} <bdi>({c.status.network.error})</bdi></p>}
 </section>
}
