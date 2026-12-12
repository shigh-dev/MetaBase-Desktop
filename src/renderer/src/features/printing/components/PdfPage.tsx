import { useEffect,useRef,useState } from 'react'
import type { PDFDocumentProxy,PDFPageProxy,RenderTask } from 'pdfjs-dist'
export default function PdfPage({doc,page,zoom,onFailure,onReady}:{doc:PDFDocumentProxy;page:number;zoom:number;onFailure:()=>void;onReady:()=>void}){
  const canvas=useRef<HTMLCanvasElement>(null),[failed,setFailed]=useState(false)
  useEffect(()=>{
    let cancelled=false,render:RenderTask|undefined,p:PDFPageProxy|undefined
    const c=canvas.current;if(!c)return
    setFailed(false)
    void(async()=>{
      try{
        p=await doc.getPage(page);if(cancelled)return
        const view=p.getViewport({scale:zoom*96/72}),dpr=Math.min(window.devicePixelRatio||1,2,Math.sqrt(12_000_000/(view.width*view.height)))
        c.width=Math.max(1,Math.floor(view.width*dpr));c.height=Math.max(1,Math.floor(view.height*dpr));c.style.width=`${view.width}px`;c.style.height=`${view.height}px`
        const ctx=c.getContext('2d',{alpha:false});if(!ctx)throw new Error('CANVAS_UNAVAILABLE')
        render=p.render({canvas:c,canvasContext:ctx,viewport:view,transform:[dpr,0,0,dpr,0,0]});await render.promise
        if(!cancelled)onReady()
      }catch{if(!cancelled){setFailed(true);onFailure()}}
    })()
    return()=>{cancelled=true;render?.cancel();if(render)void render.promise.catch(()=>undefined).finally(()=>p?.cleanup());else p?.cleanup()}
  },[doc,page,zoom,onFailure,onReady])
  return <canvas ref={canvas} className={`block shrink-0 bg-white shadow-md ${failed?'invisible':''}`} aria-label={`PDF ${page}`}/>
}
