// src/renderer/src/features/connect/components/BranchBusinessExport.tsx
import {useRef,useState} from 'react'
import {BRANCH_WORKSPACE_METHODS as M} from '../../../../../shared/contracts/connect/connect.workspace'
import type {BranchBusinessQuery,BranchBusinessExportRequest} from '../../../../../shared/contracts/connect/connect.business'
import {useConnectText,connectErrorText} from '../hooks/useConnectText'
import {actionClass} from '../connect.ui'
export default function BranchBusinessExport({query}:{query:BranchBusinessQuery}):React.JSX.Element{
 const {t,locale}=useConnectText(),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),lock=useRef(false)
 const save=async(format:BranchBusinessExportRequest['format'])=>{
  if(lock.current)return;lock.current=true;setBusy(true);setMessage('')
  try{const v=await window.api.rpc.invoke<{status:string}>(M.EXPORT,{query,format,locale} satisfies BranchBusinessExportRequest);if(v.status==='saved')setMessage(t.saved);else if(v.status!=='cancelled')throw new Error('CONNECT_EXPORT_INVALID')}
  catch(e){setMessage(connectErrorText(t,e instanceof Error?e.message:'UNAVAILABLE'))}finally{lock.current=false;setBusy(false)}
 }
 return <div className="space-y-2 rounded-app-md border border-line p-3"><p className="text-xs text-content-secondary">{t.businessExportHint}</p><div className="flex flex-wrap gap-2"><button type="button" className={actionClass} disabled={busy} onClick={()=>void save('csv')}>{t.csv}</button><button type="button" className={actionClass} disabled={busy} onClick={()=>void save('pdf')}>{t.pdf}</button></div>{message&&<p role="status" className="text-xs">{message}</p>}</div>
}
