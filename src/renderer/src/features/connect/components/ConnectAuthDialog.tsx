// src/renderer/src/features/connect/components/ConnectAuthDialog.tsx
import { useEffect,useRef,useState } from 'react'
import { LockKeyhole,X } from 'lucide-react'
import type { ConnectText } from '../hooks/useConnectText'
import { actionClass,inputClass,primaryClass } from '../connect.ui'
export default function ConnectAuthDialog({label,t,onCancel,onSubmit}:{label:string;t:ConnectText;onCancel:()=>void;onSubmit:(password:string)=>void}){
  const ref=useRef<HTMLDialogElement|null>(null),[password,setPassword]=useState('')
  useEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();return()=>{if(dialog?.open)dialog.close()}},[])
  const cancel=()=>{setPassword('');onCancel()}
  const submit=()=>{if(!password)return;const value=password;setPassword('');onSubmit(value)}
  return <dialog ref={ref} aria-labelledby="connect-auth-title" onCancel={cancel} className="mb-panel m-auto w-[min(92vw,24rem)] rounded-app-lg border border-line bg-surface p-4 text-content shadow-xl backdrop:bg-black/45">
    <div className="mb-4 flex items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-2"><LockKeyhole className="size-5 shrink-0"/><h2 id="connect-auth-title" className="font-semibold">{label}</h2></div><button type="button" className={actionClass} title={t.cancel} aria-label={t.cancel} onClick={cancel}><X className="size-4"/></button></div>
    <form onSubmit={e=>{e.preventDefault();submit()}} className="space-y-3"><label className="block text-sm">{t.password}<input autoFocus className={`${inputClass} mt-1`} type="password" autoComplete="current-password" maxLength={1024} value={password} onChange={e=>setPassword(e.target.value)}/></label><div className="flex justify-end gap-2"><button type="button" className={actionClass} onClick={cancel}>{t.cancel}</button><button type="submit" className={primaryClass} disabled={!password}>{t.confirmAction}</button></div></form>
  </dialog>
}
