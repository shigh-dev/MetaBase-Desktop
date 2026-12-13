// src/renderer/src/features/backup/components/BackupInspectLink.tsx
import { useEffect,useRef,useState } from 'react'
import { Link } from 'react-router'
import { Database,ChevronDown,Download,Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import en from '../../../i18n/backup/en'
import fa from '../../../i18n/backup/fa'
import ps from '../../../i18n/backup/ps'
export function useBackupCopy(){const {i18n}=useTranslation();return i18n.language.startsWith('ps')?ps:i18n.language.startsWith('en')?en:fa}
export default function BackupInspectLink({entry='inspect'}:{entry?:'inspect'|'login'|'registration'}){
 const t=useBackupCopy(),[open,setOpen]=useState(false),root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null)
 const style='inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs font-medium text-content hover:bg-surface-secondary'
 useEffect(()=>{if(!open)return;const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false)};const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){setOpen(false);trigger.current?.focus()}};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)}},[open])
 if(entry==='inspect')return <Link to="/backup-inspect" className={style}><Database size={16} aria-hidden="true"/>{t.inspect}</Link>
 const item='flex min-h-10 items-center gap-2 rounded-md px-3 py-2 text-sm text-content hover:bg-surface-secondary'
 return <div ref={root} className="relative w-full sm:w-auto"><button ref={trigger} type="button" className={`${style} w-full justify-between`} aria-expanded={open} onClick={()=>setOpen(v=>!v)}><Database size={16} aria-hidden="true"/>{t.title}<ChevronDown size={16} aria-hidden="true" className={open?'rotate-180':''}/></button>{open&&<div className="mt-1 grid gap-1 rounded-lg border border-line bg-surface p-1 shadow-sm">
 {entry==='login'?<Link to="/backup-inspect?mode=export" className={item} onClick={()=>setOpen(false)}><Download size={16} aria-hidden="true"/>{t.exportLogin}</Link>:<span aria-disabled="true" className={`${item} opacity-50`}><Download size={16} aria-hidden="true"/>{t.exportLogin}</span>}
 <Link to={entry==='login'?'/backup-inspect?mode=local':'/backup-inspect?mode=new'} className={item} onClick={()=>setOpen(false)}><Upload size={16} aria-hidden="true"/>{t.importLogin}</Link></div>}</div>
}
