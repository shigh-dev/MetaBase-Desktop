// src/renderer/src/features/connect/BranchWorkspace.tsx
import { useCallback,useEffect,useState } from 'react'
import { Database,RefreshCw,X,ArrowUpRight } from 'lucide-react'
import { CONNECT_METHODS as M } from '../../../../shared/contracts/connect/connect.control'
import type { ConnectCacheInfo,ConnectCachePage } from '../../../../shared/contracts/connect/connect.sync'
import { isConnectCacheInfo,isConnectCachePage } from '../../../../shared/contracts/connect/connect.views'
import { isConnectDataset,type ConnectDataset } from '../../../../shared/contracts/connect/connect.datasets'
import type { TrustedPeerView } from '../../../../shared/contracts/connect/connect.transport'
import { connectInvoke,type ConnectController } from './hooks/useConnect'
import type { ConnectText } from './hooks/useConnectText'
import RecordsView from './components/RecordsView'
import BranchExportActions from './components/BranchExportActions'
import { actionClass,inputClass,panelClass,primaryClass } from './connect.ui'
function formatTransfer(bytes:number,locale:string):string{
 const units=['B','KiB','MiB','GiB','TiB'];let value=bytes,unit=0
 while(value>=1024&&unit<units.length-1){value/=1024;unit++}
 return new Intl.NumberFormat(locale,{maximumFractionDigits:unit?2:0}).format(value)+' '+units[unit]
}
export default function BranchWorkspace({peer,c,t,locale}:{peer:TrustedPeerView;c:ConnectController;t:ConnectText;locale:'fa'|'ps'|'en'}){
  const [info,setInfo]=useState<ConnectCacheInfo|null>(null),[page,setPage]=useState<ConnectCachePage|null>(null),[index,setIndex]=useState(0),[loaded,setLoaded]=useState(false),[advanced,setAdvanced]=useState(false)
  useEffect(()=>{if(!info)return;const timer=window.setTimeout(()=>{setInfo(null);setPage(null)},Math.max(0,Math.min(info.expiresAt-Date.now(),2147483647)));return()=>clearTimeout(timer)},[info])
  const readPage=useCallback(async(meta:ConnectCacheInfo,dataset:ConnectDataset,n:number,signal:AbortSignal)=>{
    const v=await connectInvoke<unknown>(M.CACHE_PAGE,{peerId:peer.peerId,dataset,index:n});signal.throwIfAborted()
    if(!isConnectCachePage(v)||v.dataset!==dataset||v.capturedAt!==meta.capturedAt||Date.now()>=meta.expiresAt||(v.nextIndex!==null&&v.nextIndex!==n+1))throw new Error('CONNECT_CACHE_INVALID')
    return v
  },[peer.peerId])
  const loadPage=async(meta:ConnectCacheInfo,dataset:ConnectDataset,n:number,signal:AbortSignal)=>{const v=await readPage(meta,dataset,n,signal);setPage(v);setIndex(n)}
  const load=useCallback(async(signal:AbortSignal)=>{
    const v=await connectInvoke<{info:unknown}>(M.CACHE_INFO,{peerId:peer.peerId});signal.throwIfAborted();setLoaded(true)
    if(v.info===null){setInfo(null);setPage(null);return}
    if(!isConnectCacheInfo(v.info)||Date.now()>=v.info.expiresAt)throw new Error('CONNECT_CACHE_INVALID')
    signal.throwIfAborted();setInfo(v.info);setPage(null);setIndex(0);setAdvanced(false)
  },[peer.peerId])
  const run=c.run
  useEffect(()=>{const id=window.setTimeout(()=>void run(load),0);return()=>clearTimeout(id)},[load,run])
  const sync=()=>{void c.synchronize(peer.peerId,load)}
  return <div className="min-w-0 space-y-3"><section className={`${panelClass} mb-panel mb-connect-panel`}><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex min-w-0 items-center gap-2 break-words text-lg font-semibold"><Database className="size-5 shrink-0"/>{peer.label}</h2><div className="flex flex-wrap gap-2"><button type="button" className={primaryClass} disabled={c.busy||!info} onClick={()=>void c.run(async signal=>{await connectInvoke(M.OPEN_WORKSPACE,{peerId:peer.peerId});signal.throwIfAborted()})}><ArrowUpRight className="size-4"/>{t.openWorkspace}</button><button type="button" className={actionClass} disabled={c.busy} onClick={()=>void c.run(load)} title={t.cache}><Database className="size-4"/>{t.cache}</button><button type="button" className={primaryClass} disabled={c.busy||!c.status?.running} onClick={sync}><RefreshCw className="size-4"/>{t.sync}</button>{c.progress?.peerId===peer.peerId&&<button type="button" className={actionClass} onClick={c.cancel} title={t.cancel} aria-label={t.cancel}><X className="size-4"/></button>}</div></div>
  {c.progress?.peerId===peer.peerId&&<div role="status" className="text-sm">{c.progress.dataset??'—'} · {t.page}: {c.progress.pages} · {t.bytes}: <bdi>{formatTransfer(c.progress.transferredBytes,locale)}</bdi></div>}
  {loaded&&!info&&<p className="text-sm text-content-secondary">{t.noCache}</p>}
  {info&&<details className="space-y-3" open={advanced} onToggle={e=>{const open=e.currentTarget.open;setAdvanced(open);if(!open){setPage(null);setIndex(0)}}}><summary className="cursor-pointer text-sm font-medium">{t.advancedRecords}</summary><div className="flex flex-wrap items-center gap-2 text-xs text-content-secondary"><span>{t.cached} · {t.captured}: <bdi>{new Date(info.capturedAt).toLocaleString()}</bdi></span><details><summary className="cursor-pointer">{t.details}</summary><div>{t.received}: <bdi>{new Date(info.receivedAt).toLocaleString()}</bdi></div><div>{t.expires}: <bdi>{new Date(info.expiresAt).toLocaleString()}</bdi></div></details></div>{advanced&&<><label className="block text-sm">{t.dataset}<select dir="ltr" className={inputClass} value={page?.dataset??''} disabled={c.busy} onChange={e=>{const d=e.target.value;if(isConnectDataset(d)&&info.datasets.includes(d))void c.run(signal=>loadPage(info,d,0,signal))}}><option value="" disabled>—</option>{info.datasets.map(d=><option key={d} value={d}>{d}</option>)}</select></label>{page&&<><RecordsView page={page} index={index} busy={c.busy} t={t} onPage={n=>void c.run(signal=>loadPage(info,page.dataset,n,signal))}/><BranchExportActions key={`${page.dataset}:${index}:${info.receivedAt}`} c={c} t={t} locale={locale} peerId={peer.peerId} info={info} page={page} index={index}/></>}</>}</details>}
  </section></div>
}
