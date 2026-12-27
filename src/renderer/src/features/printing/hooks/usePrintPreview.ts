import { useEffect,useRef,useState } from 'react'
import { PRINTING_METHODS as M } from '../../../../../shared/contracts/printing/printing'
import type { PrintArtifactRef } from '../../../../../shared/contracts/printing/printing-jobs'
import type { PrintSettings,PrintTemplateChoice } from '../../../../../shared/contracts/printing/printing-template'
import type { PreviewSelection } from '../printing.store'
const release=(a:PrintArtifactRef)=>window.api.rpc.invoke(M.RELEASE,{artifactId:a.artifactId}).catch(()=>undefined)
// serialize generation across dialog revisions, including React StrictMode remounts
let chain:Promise<unknown>=Promise.resolve()
export function usePrintPreview(selection:PreviewSelection,settings:PrintSettings,retry:number,template?:PrintTemplateChoice){
  const key=JSON.stringify([selection.id,settings,retry,template??null])
  const [result,setResult]=useState<{key:string;artifact:PrintArtifactRef|null;error:boolean}|null>(null)
  const generation=useRef(0)
  useEffect(()=>{
    const serial=++generation.current;let local:PrintArtifactRef|undefined;let cancelled=false
    const alive=()=>!cancelled&&serial===generation.current

    const run=async()=>{
      if(!alive())return
      try{
        const a=await window.api.rpc.invoke<PrintArtifactRef>(M.PREVIEW,{source:selection.source,settings,...(template?{template}:{})})
        if(!a||!/^([a-f0-9]{64})$/.test(a.artifactId)||!/^([a-f0-9]{64})$/.test(a.sha256)||!Number.isSafeInteger(a.sizeBytes)||a.sizeBytes<5||a.sizeBytes>24*1024*1024||!Number.isFinite(Date.parse(a.expiresAt)))throw new Error('INVALID_ARTIFACT')
        if(!alive()){await release(a);return}local=a;setResult({key,artifact:a,error:false})
      }catch{if(alive())setResult({key,artifact:null,error:true})}
    }
    chain=chain.then(run,run)
    return()=>{cancelled=true;if(local)void release(local)}
  },[selection,settings,retry,template,key])
  return {artifact:result?.key===key?result.artifact:null,loading:result?.key!==key,error:result?.key===key&&result.error}
}
