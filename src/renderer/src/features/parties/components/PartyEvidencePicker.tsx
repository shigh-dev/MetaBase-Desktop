import {useEffect,useRef,useState} from 'react'
import {Paperclip,Eye,Upload,X} from 'lucide-react'
import {useTranslation} from 'react-i18next'
import {EVIDENCE_METHODS as M,EVIDENCE_MAX_BYTES,type EvidenceKind,type EvidenceRecord,type EvidenceAdd} from '../../../../../shared/contracts/party-evidence'
import type {PaymentBranchScope} from '../../../../../shared/contracts/payments/payment-common'
export default function PartyEvidencePicker({scope,kind,documentId,canWrite=false,disabled=false}:{scope:PaymentBranchScope;kind:EvidenceKind;documentId:string;canWrite?:boolean;disabled?:boolean}){
 const {i18n}=useTranslation(),lang=i18n.language.startsWith('fa')?'fa':i18n.language.startsWith('ps')?'ps':'en'
 const t={en:['Evidence','Upload','Read failed / invalid image','Retry','Close'],fa:['اسناد','افزودن سند','خطا در سند یا تصویر نامعتبر','تلاش مجدد','بستن'],ps:['اسناد','سند زیاتول','د سند یا انځور تېروتنه','بیا هڅه','تړل']}[lang]
 const [open,setOpen]=useState(false),[rows,setRows]=useState<EvidenceRecord[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(false),[preview,setPreview]=useState<string|null>(null),[rev,setRev]=useState(0)
 const pending=useRef<EvidenceAdd|null>(null),lock=useRef(false),key=JSON.stringify([scope.legalEntityId,scope.branchId,kind,documentId]),identity=useRef(key)
 identity.current=key
 const q={...scope,kind,documentId}
 useEffect(()=>{setOpen(false);setRows([]);setPreview(null);pending.current=null;setError(false)},[key])
 useEffect(()=>{if(!open)return;let active=true;setError(false);void window.api.rpc.invoke<EvidenceRecord[]>(M.LIST,q).then(v=>{if(active)setRows(v)}).catch(()=>{if(active)setError(true)});return()=>{active=false}},[open,key,rev])
 async function upload(file?:File){
  if(lock.current||!canWrite)return;lock.current=true;setBusy(true);setError(false)
  try{
   if(file){if(!['image/jpeg','image/png'].includes(file.type)||file.size<1||file.size>EVIDENCE_MAX_BYTES||file.name.length>120)throw Error()
    const bytes=new Uint8Array(await file.arrayBuffer());let s='';for(const b of bytes)s+=String.fromCharCode(b)
    pending.current={...q,base64:btoa(s),mime:file.type as EvidenceAdd['mime'],name:file.name,operationId:crypto.randomUUID()}
   }
   if(pending.current){if(key!==identity.current) return;await window.api.rpc.invoke(M.ADD,pending.current);pending.current=null;if(key===identity.current)setRev(x=>x+1)}
  }catch{if(key===identity.current)setError(true)}finally{lock.current=false;setBusy(false)}
 }
 async function view(id:string){if(lock.current)return;lock.current=true;setBusy(true);setError(false);try{const v=await window.api.rpc.invoke<EvidenceRecord&{previewBase64:string}>(M.READ,{...q,evidenceId:id});if(key===identity.current)setPreview(v.previewBase64)}catch{if(key===identity.current)setError(true)}finally{lock.current=false;setBusy(false)}}
 const btn='inline-flex min-h-8 items-center gap-1 rounded-app-sm border border-line p-1.5 disabled:opacity-40'
 return <div className="inline-block"><button type="button" className={btn} title={t[0]} aria-label={t[0]} aria-expanded={open} disabled={disabled||busy} onClick={()=>setOpen(v=>!v)}><Paperclip size={16}/></button>
 {open&&<section className="mt-1 min-w-44 space-y-2 rounded-app-md border border-line bg-surface p-2 text-xs"><div className="flex justify-between"><strong>{t[0]}</strong><button type="button" className={btn} aria-label={t[4]} disabled={busy} onClick={()=>setOpen(false)}><X size={14}/></button></div>
 {canWrite&&<label className={btn}><Upload size={14}/>{t[1]}<input type="file" className="max-w-32" accept="image/png,image/jpeg" disabled={busy||disabled||!!pending.current} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void upload(f)}}/></label>}
 {error&&<p role="alert" className="text-danger">{t[2]} <button className={btn} type="button" disabled={busy} onClick={()=>pending.current?void upload():setRev(x=>x+1)}>{t[3]}</button></p>}
 {rows.map(r=><div key={r.id} className="flex items-center justify-between gap-1"><span title={r.sha256} className="max-w-40 break-all">{r.name} · {r.createdAt.slice(0,10)}</span><button type="button" className={btn} disabled={busy} aria-label={r.name} onClick={()=>void view(r.id)}><Eye size={14}/></button></div>)}
 {preview&&<><button className={btn} type="button" onClick={()=>setPreview(null)}><X size={14}/></button><img className="max-h-64 max-w-full object-contain" alt={t[0]} src={'data:image/jpeg;base64,'+preview}/></>}
 </section>}</div>
}
