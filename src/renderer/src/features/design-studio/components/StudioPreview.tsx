import {useCallback,useEffect,useRef,useState} from 'react'
import type {PDFDocumentProxy,PDFDocumentLoadingTask,PDFWorker} from 'pdfjs-dist'
import type {StudioText} from '../../../i18n/design-studio/en'
import PdfViewer from '../../printing/components/PdfViewer'
import {Maximize2,Minimize2,X} from 'lucide-react'
import {PageControls,ZoomControls,clampZoom,type FitMode} from '../../printing/components/ViewportControls'
import '../../printing/printing-view.css'
export default function StudioPreview({bytes,close,t}:{bytes:Uint8Array;close:()=>void;t:StudioText}){
 const ref=useRef<HTMLDialogElement>(null),[doc,setDoc]=useState<PDFDocumentProxy|null>(null),[error,setError]=useState(false),[page,setPage]=useState(1),[zoom,setZoom]=useState(.75),[mode,setMode]=useState<FitMode>('page'),[fullscreen,setFullscreen]=useState(true)
 const onFailure=useCallback(()=>setError(true),[]),onReady=useCallback(()=>undefined,[]),fitScale=useCallback((z:number)=>setZoom(z),[])
 useEffect(()=>{const el=ref.current;el?.showModal();return()=>el?.close()},[])
 useEffect(()=>{let cancelled=false,worker:Worker|undefined,pdfWorker:PDFWorker|undefined,task:PDFDocumentLoadingTask|undefined;setDoc(null);setError(false);setPage(1)
  void(async()=>{try{const [pdf,module]=await Promise.all([import('pdfjs-dist'),import('pdfjs-dist/build/pdf.worker.min.mjs?worker')]);if(cancelled)return;worker=new module.default();pdfWorker=pdf.PDFWorker.create({port:worker});task=pdf.getDocument({data:Uint8Array.from(bytes),worker:pdfWorker,isEvalSupported:false,enableXfa:false,useSystemFonts:false,disableFontFace:true,useWasm:false,stopAtErrors:true,maxImageSize:12_000_000});const result=await task.promise;if(!cancelled)setDoc(result)}catch{if(!cancelled)setError(true)}})()
  return()=>{cancelled=true;if(task)void task.destroy().catch(()=>undefined).finally(()=>{pdfWorker?.destroy();worker?.terminate()});else{pdfWorker?.destroy();worker?.terminate()}}
 },[bytes])
 const FullIcon=fullscreen?Minimize2:Maximize2,fullLabel=fullscreen?t.exitFullscreen:t.fullscreen
 return <dialog ref={ref} className="pv-dialog bg-surface text-content border-line" data-fullscreen={fullscreen} onCancel={e=>{e.preventDefault();close()}} aria-label={t.preview}>
  <header className="pv-toolbar">
   <div className="pv-bar"><div className="pv-heading"><h2>{t.preview}</h2></div><div className="pv-actions"><button className="pv-icon" type="button" aria-label={fullLabel} title={fullLabel} aria-pressed={fullscreen} onClick={()=>setFullscreen(v=>!v)}><FullIcon size={18}/></button><button className="pv-icon" type="button" aria-label={t.close} title={t.close} onClick={close}><X size={20}/></button></div></div>
   <div className="pv-bar pv-viewbar"><PageControls page={page} pages={doc?.numPages??0} setPage={setPage} previous={t.previous} next={t.next} label={t.pageNumber}/><ZoomControls labels={t} zoom={zoom} mode={mode} onZoom={z=>{setMode('manual');setZoom(clampZoom(z))}} onFit={setMode} disabled={!doc||error}/></div>
  </header>
  <div className="pv-body">{error?<p role="alert" className="pv-center">{t.error}</p>:doc?<PdfViewer doc={doc} page={page} zoom={zoom} mode={mode} onFitZoom={fitScale} onFailure={onFailure} onReady={onReady}/>:<p role="status" className="pv-center"><span className="pv-spinner" aria-hidden="true"/>{t.loading}</p>}</div>
 </dialog>
}
