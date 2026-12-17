// src/renderer/src/features/connect/components/BranchExportActions.tsx
import { useState } from 'react'
import type { ConnectCacheInfo,ConnectCachePage } from '../../../../../shared/contracts/connect/connect.sync'
import type { ConnectExportFormat,ConnectExportRequest,ConnectExportResult } from '../../../../../shared/contracts/connect/connect.export'
import { CONNECT_METHODS as M } from '../../../../../shared/contracts/connect/connect.control'
import { connectInvoke,type ConnectController } from '../hooks/useConnect'
import type { ConnectText } from '../hooks/useConnectText'
import { actionClass } from '../connect.ui'
export default function BranchExportActions({c,t,locale,peerId,info,page,index}:{c:ConnectController;t:ConnectText;locale:'fa'|'ps'|'en';peerId:string;info:ConnectCacheInfo;page:ConnectCachePage;index:number}){
 const [columns,setColumns]=useState<string[]>(()=>page.columns.slice(0,Math.min(page.columns.length,8)))
 const save=(format:ConnectExportFormat)=>void c.run(async signal=>{const q:ConnectExportRequest={peerId,dataset:page.dataset,index,capturedAt:info.capturedAt,receivedAt:info.receivedAt,format,locale,columns:page.columns.filter(col=>columns.includes(col))};const v=await connectInvoke<ConnectExportResult>(M.EXPORT,q);signal.throwIfAborted();if(v.status==='saved')c.setMessage('saved');else if(v.status!=='cancelled')throw new Error('CONNECT_EXPORT_INVALID')})
 return <details className="mb-panel rounded-app-md border border-line p-2.5"><summary className="cursor-pointer text-sm font-medium">{t.columns}</summary><div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">{page.columns.map(col=><label className="flex items-center gap-2 text-xs" key={col} dir="ltr"><input type="checkbox" checked={columns.includes(col)} disabled={c.busy||(!columns.includes(col)&&columns.length>=20)} onChange={e=>setColumns(old=>e.target.checked?[...old,col]:old.filter(x=>x!==col))}/>{col}</label>)}</div><p className="my-2 text-xs text-content-secondary">{t.exportHint}</p><div className="flex flex-wrap gap-2"><button type="button" className={actionClass} disabled={c.busy||!columns.length} onClick={()=>save('csv')}>{t.csv}</button><button type="button" className={actionClass} disabled={c.busy||!columns.length} onClick={()=>save('pdf')}>{t.pdf}</button></div></details>
}
