// src/renderer/src/features/backup/components/PreloginExport.tsx
import { useRef,useState } from 'react'
import { Link } from 'react-router'
import { Database } from 'lucide-react'
import { isAuthLoginRequest } from '../../../../../shared/contracts/auth'
import { BACKUP_PRELOGIN_EXPORT_METHOD } from '../../../../../shared/contracts/backup/backup-inspection'
import { useBackupCopy } from './BackupInspectLink'
export default function PreloginExport(){
 const t=useBackupCopy(),[username,setUsername]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[result,setResult]=useState<'CREATED'|'FAILED'|null>(null),lock=useRef(false)
 const submit=async()=>{const input={username,password};if(lock.current||!isAuthLoginRequest(input))return;lock.current=true;setBusy(true);setResult(null);try{const v=await window.api.rpc.invoke<{status:'CREATED'|'FAILED'}>(BACKUP_PRELOGIN_EXPORT_METHOD,input);setResult(v.status==='CREATED'?'CREATED':'FAILED')}catch{setResult('FAILED')}finally{setPassword('');lock.current=false;setBusy(false)}}
 const field='w-full rounded-lg border border-line bg-field p-3 text-sm text-content'
 return <main className="min-h-dvh bg-app px-4 py-10 text-content"><section className="mx-auto max-w-lg space-y-5 rounded-2xl border border-line bg-surface p-6"><h1 className="flex items-center gap-2 text-xl font-semibold"><Database size={22}/>{t.exportLogin}</h1><form onSubmit={e=>{e.preventDefault();void submit()}} className="space-y-4"><fieldset disabled={busy} className="space-y-4"><label className="block text-sm">{t.currentUsername}<input className={field} dir="ltr" autoComplete="username" maxLength={256} value={username} onChange={e=>setUsername(e.target.value)}/></label><label className="block text-sm">{t.password}<input className={field} dir="ltr" type="password" autoComplete="current-password" maxLength={512} value={password} onChange={e=>setPassword(e.target.value)}/></label><button type="submit" className="w-full rounded-lg bg-brand px-4 py-3 text-sm font-semibold text-on-brand disabled:opacity-50" disabled={busy||!isAuthLoginRequest({username,password})}>{t.start}</button></fieldset></form>{busy&&<p role="status">{t.working}</p>}{result&&<p role={result==='FAILED'?'alert':'status'} className={result==='FAILED'?'text-danger':'text-content'}>{result==='CREATED'?t.exportDone:t.exportFailed}</p>}{!busy&&<Link to="/startup" className="text-sm text-brand underline">{t.back}</Link>}</section></main>
}
