import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import type {PDFDocumentProxy} from 'pdfjs-dist'
import PdfPage from './PdfPage'
import {fitZoom,type FitMode} from './ViewportControls'

interface Props{
 doc:PDFDocumentProxy;page:number;zoom:number;mode:FitMode;onFitZoom:(z:number)=>void;onFailure:()=>void;onReady:()=>void
}
export default function PdfViewer({doc,page,zoom,mode,onFitZoom,onFailure,onReady}:Props){
 const viewport=useRef<HTMLDivElement>(null)
 const [measure,setMeasure]=useState<{doc:PDFDocumentProxy;page:number;width:number;height:number}|null>(null)
 useEffect(()=>{
  let live=true
  void doc.getPage(page).then(p=>{if(live){const {width,height}=p.getViewport({scale:96/72});setMeasure({doc,page,width,height})}}).catch(()=>{if(live)onFailure()})
  return()=>{live=false}
 },[doc,page,onFailure])
 useLayoutEffect(()=>{const el=viewport.current;if(el){el.scrollTop=0;el.scrollLeft=0}},[doc,page])
 useLayoutEffect(()=>{
  const el=viewport.current;if(!el||mode==='manual'||measure?.doc!==doc||measure.page!==page)return
  let frame=0
  const fit=()=>{const next=fitZoom(mode,el.clientWidth-32,el.clientHeight-32,measure.width,measure.height);if(next!==null)onFitZoom(next)}
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(fit)}
  fit();const observer=new ResizeObserver(schedule);observer.observe(el)
  return()=>{observer.disconnect();cancelAnimationFrame(frame)}
 },[doc,page,measure,mode,onFitZoom])
 const actual=mode==='manual'||(measure?.doc===doc&&measure.page===page)
 return <div className="pv-viewport" ref={viewport} dir="ltr" tabIndex={0}>
  <div className="pv-document-stage">
   {actual&&<PdfPage key={page+':'+zoom} doc={doc} page={page} zoom={zoom} onFailure={onFailure} onReady={onReady}/>}
  </div>
 </div>
}
