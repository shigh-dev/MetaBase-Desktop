import { useEffect,useState } from 'react'
import type { PDFDocumentProxy, PDFDocumentLoadingTask } from 'pdfjs-dist'
import type { PrintArtifactRef } from '../../../../../shared/contracts/printing/printing-jobs'
export function usePdfDocument(artifact:PrintArtifactRef|null){
  const [result,setResult]=useState<{id:string;doc:PDFDocumentProxy}|null>(null),[error,setError]=useState(false)
  useEffect(()=>{
    setResult(null);setError(false);if(!artifact)return
    let cancelled=false,task:PDFDocumentLoadingTask|undefined,worker:Worker|undefined,pdfWorker:import('pdfjs-dist').PDFWorker|undefined
    void(async()=>{
      try{
        const bytes=await window.api.printing.read(artifact.artifactId)
        if(cancelled)return
        if(bytes.byteLength!==artifact.sizeBytes)throw new Error('PDF_SIZE_MISMATCH')
        const digest=await crypto.subtle.digest('SHA-256',Uint8Array.from(bytes))
        if(Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')!==artifact.sha256)throw new Error('PDF_HASH_MISMATCH')
        const [pdfjs,workerModule]=await Promise.all([import('pdfjs-dist'),import('pdfjs-dist/build/pdf.worker.min.mjs?worker')])
        if(cancelled)return
        worker=new workerModule.default()
        pdfWorker=pdfjs.PDFWorker.create({port:worker})
        task=pdfjs.getDocument({data:bytes,worker:pdfWorker,isEvalSupported:false,enableXfa:false,useSystemFonts:false,disableFontFace:true,useWasm:false,stopAtErrors:true,maxImageSize:12_000_000})
        const result=await task.promise
        if(!cancelled)setResult({id:artifact.artifactId,doc:result})
      }catch{if(!cancelled)setError(true)}
    })()
    return()=>{cancelled=true;if(task)void task.destroy().catch(()=>undefined).finally(()=>{pdfWorker?.destroy();worker?.terminate()});else{pdfWorker?.destroy();worker?.terminate()}}
  },[artifact])
  return {doc:result?.id===artifact?.artifactId?result?.doc??null:null,error}
}
