import { useCallback,useEffect,useRef,useState } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PRINTING_METHODS as M } from '../../../../shared/contracts/printing/printing'
import type { PrintPrinter,PrintSubmission } from '../../../../shared/contracts/printing/printing-jobs'
import type { PrintSettings as Settings,PrintTemplateChoice } from '../../../../shared/contracts/printing/printing-template'
import { studioSource } from '../../../../shared/contracts/design-studio/design-catalog'
import type { StudioTemplateSummary } from '../../../../shared/contracts/design-studio/design-studio'
import { studioApi } from '../design-studio/design-studio.api'
import { closePrintPreview,usePrintSelection,type PreviewSelection } from './printing.store'
import { usePrintPreview } from './hooks/usePrintPreview'
import { usePdfDocument } from './hooks/usePdfDocument'
import PrintToolbar from './components/PrintToolbar'
import PrintSettings from './components/PrintSettings'
import PdfViewer from './components/PdfViewer'
import {clampZoom,type FitMode} from './components/ViewportControls'
import './printing-view.css'
import en from '../../i18n/printing/en'
import fa from '../../i18n/printing/fa'
import ps from '../../i18n/printing/ps'
function Dialog({selection}:{selection:PreviewSelection}){
 const {i18n}=useTranslation(),t=i18n.language.startsWith('fa')?fa:i18n.language.startsWith('ps')?ps:en
 const [settings,setSettings]=useState<Settings>(selection.settings),[retry,setRetry]=useState(0),[page,setPage]=useState(1),[zoom,setZoom]=useState(.75),[showSettings,setShowSettings]=useState(()=>window.innerWidth>=1050),[fullscreen,setFullscreen]=useState(true),[mode,setMode]=useState<FitMode>('page'),[printers,setPrinters]=useState<PrintPrinter[]>([]),[printer,setPrinter]=useState(''),[copies,setCopies]=useState(1),[working,setWorking]=useState(false),[message,setMessage]=useState(''),[rendered,setRendered]=useState<string|null>(null),[failed,setFailed]=useState(false),[expired,setExpired]=useState(false)
 const [templates,setTemplates]=useState<StudioTemplateSummary[]>([]),[template,setTemplate]=useState<PrintTemplateChoice|undefined>(selection.template)
 const dialog=useRef<HTMLDialogElement>(null),lock=useRef(false),alive=useRef(true)
 const {artifact,loading,error}=usePrintPreview(selection,settings,retry,template),pdf=usePdfDocument(artifact)
 const renderKey=JSON.stringify([artifact?.artifactId??'',page,zoom])
 const onFailure=useCallback(()=>{setFailed(true);setRendered(null)},[]),onReady=useCallback(()=>setRendered(renderKey),[renderKey])
 const fitScale=useCallback((z:number)=>setZoom(z),[])
 useEffect(()=>{alive.current=true;const el=dialog.current;const previous=document.activeElement;el?.showModal();let cancelled=false;void window.api.rpc.invoke<PrintPrinter[]>(M.PRINTERS,{}).then(list=>{if(!cancelled&&Array.isArray(list)){setPrinters(list);setPrinter(list.find(p=>p.isDefault)?.deviceName??list[0]?.deviceName??'')}}).catch(()=>undefined);return()=>{alive.current=false;cancelled=true;el?.close();if(previous instanceof HTMLElement)previous.focus()}},[])
 useEffect(()=>{let alive=true;const {legalEntityId,branchId,documentType}=selection.source;const source=studioSource(documentType);if(source)void studioApi.list({legalEntityId,branchId,documentType:source.type}).then(rows=>{if(alive)setTemplates(rows.filter(x=>x.status==='ACTIVE'))}).catch(()=>undefined);return()=>{alive=false}},[selection])
 useEffect(()=>{setPage(1);setRendered(null);setFailed(false);setExpired(false);if(!artifact)return;const timer=window.setTimeout(()=>setExpired(true),Math.max(0,Date.parse(artifact.expiresAt)-Date.now()));return()=>window.clearTimeout(timer)},[artifact])
 const change=(s:Settings)=>{setRendered(null);setFailed(false);setMessage('');if(template&&template.id!=='professional-report'&&(['paper','orientation'] as const).some(k=>s[k]!==settings[k]))setTemplate(undefined);setSettings(s)}
 const chooseTemplate=(id:string)=>{setRendered(null);setFailed(false);setMessage('');if(id==='auto'){setTemplate(undefined);return}if(id==='professional-report'){setTemplate({id,revision:1});return}const row=templates.find(x=>x.id===id);if(row){setTemplate({id:row.id,revision:row.revision});setSettings(current=>({...row.settings,locale:current.locale,direction:current.direction}))}}
 const selectPage=(p:number)=>{if(p!==page){setRendered(null);setFailed(false);setPage(p)}}
 const setScale=(z:number)=>{setMode('manual');if(clampZoom(z)!==zoom){setFailed(false);setZoom(clampZoom(z))}}
 const setFit=(m:'page'|'width')=>{setMode(m)}
 const ready=!!artifact&&!!pdf.doc&&!loading&&!error&&!pdf.error&&!expired&&!failed&&rendered===renderKey
 const act=async(kind:'print'|'save')=>{
   if(!artifact||!ready||lock.current)return;lock.current=true;setWorking(true);setMessage('')
   try{if(kind==='print'){const r=await window.api.rpc.invoke<PrintSubmission>(M.SUBMIT,{artifactId:artifact.artifactId,deviceName:printer,copies});if(alive.current)setMessage(r.status==='SUBMITTED'?t.submitted:r.status==='CANCELLED'?t.cancelled:t.unknown)}else{const r=await window.api.rpc.invoke<{status:string}>(M.EXPORT,{artifactId:artifact.artifactId});if(alive.current)setMessage(r.status==='SAVED'?t.saved:r.status==='SAVED_UNRECORDED'?t.savedUnrecorded:t.cancelled)}}catch{if(alive.current)setMessage(t.actionError)}finally{lock.current=false;if(alive.current)setWorking(false)}
 }
 return <dialog ref={dialog} className="pv-dialog bg-surface text-content border-line" data-fullscreen={fullscreen} dir={t===en?'ltr':'rtl'} aria-label={t.preview} onCancel={e=>{e.preventDefault();if(!lock.current)closePrintPreview()}}>
 <PrintToolbar t={t} page={page} pages={pdf.doc?.numPages??0} setPage={selectPage} zoom={zoom} mode={mode} setZoom={setScale} setFit={setFit} showSettings={showSettings} toggleSettings={()=>setShowSettings(x=>!x)} fullscreen={fullscreen} toggleFullscreen={()=>setFullscreen(x=>!x)} close={()=>{if(!lock.current)closePrintPreview()}} print={()=>void act('print')} save={()=>void act('save')} disabled={!ready||working} canPrint={!!printer} working={working}/>
 {artifact?.template&&<p className="pv-meta">{t.appliedTemplate}: {artifact.template.name} · {t.revision} {artifact.template.revision}</p>}
 {message&&<div role="status" className="pv-message">{message}</div>}
 <div className="pv-body">
  {expired||error||pdf.error||failed?<div role="alert" className="pv-center"><p>{expired?t.expired:t.error}</p><button className="pv-button" onClick={()=>{setRendered(null);setFailed(false);setRetry(x=>x+1)}}>{t.retry}</button></div>:artifact&&pdf.doc?<PdfViewer doc={pdf.doc} page={Math.min(page,pdf.doc.numPages)} zoom={zoom} mode={mode} onFitZoom={fitScale} onFailure={onFailure} onReady={onReady}/>:<div role="status" className="pv-center"><span className="pv-spinner" aria-hidden="true"/>{t.loading}</div>}
  {showSettings&&<aside className="pv-settings" aria-label={t.settings}>
   <div className="pv-panel-heading"><strong>{t.settings}</strong><button className="pv-icon" type="button" title={t.close} aria-label={t.close} onClick={()=>setShowSettings(false)}><X size={17}/></button></div>
   <div className="pv-settings-body">
    <PrintSettings settings={settings} change={change} printers={printers} printer={printer} setPrinter={setPrinter} copies={copies} setCopies={setCopies} disabled={working} t={t} templates={templates} templateId={template?.id??'auto'} setTemplateId={chooseTemplate}/>
    {!printers.length&&<p className="pv-hint">{t.noPrinter}</p>}
    {(settings.paper==='80mm'||settings.paper==='58mm')&&<p className="pv-hint">{t.thermal}</p>}
   </div>
  </aside>}
 </div>
 {!showSettings&&!printers.length&&<p className="pv-meta">{t.noPrinter}</p>}
 </dialog>
}
export default function PrintPreview(){const selection=usePrintSelection();return selection?<Dialog key={selection.id} selection={selection}/>:null}
