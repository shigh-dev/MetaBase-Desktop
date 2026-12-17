import { useCallback,useEffect,useRef,useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PRINTING_METHODS as M } from '../../../../shared/contracts/printing/printing'
import type { PrintPrinter,PrintSubmission } from '../../../../shared/contracts/printing/printing-jobs'
import type { PrintSettings as Settings } from '../../../../shared/contracts/printing/printing-template'
import { closePrintPreview,usePrintSelection,type PreviewSelection } from './printing.store'
import { usePrintPreview } from './hooks/usePrintPreview'
import { usePdfDocument } from './hooks/usePdfDocument'
import PrintToolbar from './components/PrintToolbar'
import PrintSettings from './components/PrintSettings'
import PdfViewer from './components/PdfViewer'
import en from '../../i18n/printing/en'
import fa from '../../i18n/printing/fa'
import ps from '../../i18n/printing/ps'
function Dialog({selection}:{selection:PreviewSelection}){
 const {i18n}=useTranslation(),t=i18n.language.startsWith('fa')?fa:i18n.language.startsWith('ps')?ps:en
 const [settings,setSettings]=useState<Settings>(selection.settings),[retry,setRetry]=useState(0),[page,setPage]=useState(1),[zoom,setZoom]=useState(.75),[showSettings,setShowSettings]=useState(true),[printers,setPrinters]=useState<PrintPrinter[]>([]),[printer,setPrinter]=useState(''),[copies,setCopies]=useState(1),[working,setWorking]=useState(false),[message,setMessage]=useState(''),[rendered,setRendered]=useState(false),[failed,setFailed]=useState(false),[expired,setExpired]=useState(false)
 const dialog=useRef<HTMLDialogElement>(null),lock=useRef(false),alive=useRef(true)
 const {artifact,loading,error}=usePrintPreview(selection,settings,retry),pdf=usePdfDocument(artifact)
 const onFailure=useCallback(()=>{setFailed(true);setRendered(false)},[]),onReady=useCallback(()=>setRendered(true),[])
 useEffect(()=>{alive.current=true;const el=dialog.current;const previous=document.activeElement;el?.showModal();let cancelled=false;void window.api.rpc.invoke<PrintPrinter[]>(M.PRINTERS,{}).then(list=>{if(!cancelled&&Array.isArray(list)){setPrinters(list);setPrinter(list.find(p=>p.isDefault)?.deviceName??list[0]?.deviceName??'')}}).catch(()=>undefined);return()=>{alive.current=false;cancelled=true;el?.close();if(previous instanceof HTMLElement)previous.focus()}},[])
 useEffect(()=>{setPage(1);setRendered(false);setFailed(false);setExpired(false);if(!artifact)return;const timer=window.setTimeout(()=>setExpired(true),Math.max(0,Date.parse(artifact.expiresAt)-Date.now()));return()=>window.clearTimeout(timer)},[artifact])
 const change=(s:Settings)=>{setRendered(false);setFailed(false);setMessage('');setSettings(s)}
 const selectPage=(p:number)=>{setRendered(false);setFailed(false);setPage(p)}
 const setScale=(z:number)=>{if(z===zoom)return;setRendered(false);setFailed(false);setZoom(z)}
 const ready=!!artifact&&!!pdf.doc&&!loading&&!error&&!pdf.error&&!expired&&!failed&&rendered
 const act=async(kind:'print'|'save')=>{
   if(!artifact||!ready||lock.current)return;lock.current=true;setWorking(true);setMessage('')
   try{if(kind==='print'){const r=await window.api.rpc.invoke<PrintSubmission>(M.SUBMIT,{artifactId:artifact.artifactId,deviceName:printer,copies});if(alive.current)setMessage(r.status==='SUBMITTED'?t.submitted:r.status==='CANCELLED'?t.cancelled:t.unknown)}else{const r=await window.api.rpc.invoke<{status:string}>(M.EXPORT,{artifactId:artifact.artifactId});if(alive.current)setMessage(r.status==='SAVED'?t.saved:r.status==='SAVED_UNRECORDED'?t.savedUnrecorded:t.cancelled)}}catch{if(alive.current)setMessage(t.actionError)}finally{lock.current=false;if(alive.current)setWorking(false)}
 }
 return <dialog ref={dialog} className="fixed inset-0 m-auto h-[95dvh] max-h-none w-[97vw] max-w-none overflow-hidden rounded-app-md border border-line bg-surface p-0 text-content shadow-2xl backdrop:bg-black/50" aria-label={t.preview} onCancel={e=>{e.preventDefault();if(!lock.current)closePrintPreview()}}><div className="flex h-full min-h-0 flex-col">
 <PrintToolbar t={t} page={page} pages={pdf.doc?.numPages??0} setPage={selectPage} zoom={zoom} setZoom={setScale} toggleSettings={()=>setShowSettings(x=>!x)} close={closePrintPreview} print={()=>void act('print')} save={()=>void act('save')} disabled={!ready||working} canPrint={!!printer} working={working}/>
 {showSettings&&<PrintSettings settings={settings} change={change} printers={printers} printer={printer} setPrinter={setPrinter} copies={copies} setCopies={setCopies} disabled={working} t={t}/>}
 {message&&<div role="status" className="shrink-0 border-b border-line px-3 py-2 text-sm">{message}</div>}
 {!printers.length&&<p className="shrink-0 px-3 py-1 text-xs text-content-muted">{t.noPrinter}</p>}
 {(settings.paper==='80mm'||settings.paper==='58mm')&&<p className="shrink-0 px-3 py-1 text-xs text-content-muted">{t.thermal}</p>}
 {expired||error||pdf.error||failed?<div role="alert" className="flex flex-1 flex-wrap items-center justify-center gap-3 p-4 text-center"><p>{expired?t.expired:t.error}</p><button className="rounded-app-sm border border-line px-3 py-2" onClick={()=>{setRendered(false);setFailed(false);setRetry(x=>x+1)}}>{t.retry}</button></div>:pdf.doc?<PdfViewer doc={pdf.doc} page={Math.min(page,pdf.doc.numPages)} zoom={zoom} onFailure={onFailure} onReady={onReady}/>:<div role="status" className="grid flex-1 place-items-center">{t.loading}</div>}
 </div></dialog>
}
export default function PrintPreview(){const selection=usePrintSelection();return selection?<Dialog key={selection.id} selection={selection}/>:null}
