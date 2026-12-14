// src/renderer/src/features/connect/components/ShareEditor.tsx
import { useState } from 'react'
import { ShieldCheck,Save } from 'lucide-react'
import { CONNECT_DATASETS,isConnectDatasetList,type ConnectDataset } from '../../../../../shared/contracts/connect/connect.datasets'
import { CONNECT_METHODS as M } from '../../../../../shared/contracts/connect/connect.control'
import { connectInvoke,type ConnectController } from '../hooks/useConnect'
import type { ConnectText } from '../hooks/useConnectText'
import { actionClass,panelClass,primaryClass } from '../connect.ui'
export default function ShareEditor({c,t,peerId}:{c:ConnectController;t:ConnectText;peerId:string}){
  const [datasets,setDatasets]=useState<ConnectDataset[]|null>(null)
  const load=()=>void c.run(async signal=>{const v=await connectInvoke<{datasets:unknown}>(M.SHARES,{peerId});signal.throwIfAborted();if(!isConnectDatasetList(v.datasets))throw new Error('CONNECT_GRANTS_INVALID');setDatasets(v.datasets)})
  const save=()=>{if(!datasets)return;const selected=[...datasets];c.requestAuth(t.saveGrants,async password=>{await c.run(async signal=>{const v=await connectInvoke<{datasets:unknown}>(M.SHARE,{peerId,password,datasets:selected});signal.throwIfAborted();if(!isConnectDatasetList(v.datasets))throw new Error('CONNECT_GRANTS_INVALID');setDatasets(v.datasets);c.setMessage('saved')})})}
  return <section className={panelClass}><h2 className="font-medium"><ShieldCheck className="inline size-4 me-2"/>{t.share}</h2><p className="text-xs text-content-secondary">{t.shareHint}</p><button type="button" className={actionClass} disabled={c.busy||!c.status?.running} onClick={load}>{t.loadGrants}</button>{datasets&&<><div className="flex gap-2"><button type="button" className={actionClass} disabled={c.busy} onClick={()=>setDatasets([...CONNECT_DATASETS])}>{t.all}</button><button type="button" className={actionClass} disabled={c.busy} onClick={()=>setDatasets([])}>{t.none}</button></div><div className="grid max-h-64 gap-1 overflow-auto sm:grid-cols-2">{CONNECT_DATASETS.map(d=><label key={d} className="flex items-center gap-2 text-xs" dir="ltr"><input type="checkbox" checked={datasets.includes(d)} disabled={c.busy} onChange={e=>setDatasets(old=>old===null?null:e.target.checked?[...old,d]:old.filter(x=>x!==d))}/>{d}</label>)}</div><button type="button" className={primaryClass} disabled={c.busy||!c.status?.running} onClick={save}><Save className="size-4"/>{t.saveGrants}</button></>}</section>
}
