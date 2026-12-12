import { useEffect,useRef,useState } from 'react'
import { PRINTING_METHODS as M } from '../../../../../shared/contracts/printing/printing'
import type { PrintArtifactRef } from '../../../../../shared/contracts/printing/printing-jobs'
import type { PrintSettings } from '../../../../../shared/contracts/printing/printing-template'
import type { PreviewSelection } from '../printing.store'
const release=(a:PrintArtifactRef)=>window.api.rpc.invoke(M.RELEASE,{artifactId:a.artifactId}).catch(()=>undefined)
// serialize generation across dialog revisions, including React StrictMode remounts
let chain:Promise<unknown>=Promise.resolve()
export function usePrintPreview(selection:PreviewSelection,settings:PrintSettings,retry:number){
  const [artifact,setArtifact]=useState<PrintArtifactRef|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false)
  const generation=useRef(0)
  useEffect(()=>{
    const serial=++generation.current;let local:PrintArtifactRef|undefined;let cancelled=false
    const alive=()=>!cancelled&&serial===generation.current
    setLoading(true);setError(false);setArtifact(null)
    const run=async()=>{
      if(!alive())return
      try{
        const a=await window.api.rpc.invoke<PrintArtifactRef>(M.PREVIEW,{source:selection.source,settings})
        if(!a||!/^([a-f0-9]{64})$/.test(a.artifactId)||!/^([a-f0-9]{64})$/.test(a.sha256)||!Number.isSafeInteger(a.sizeBytes)||a.sizeBytes<5||a.sizeBytes>24*1024*1024||!Number.isFinite(Date.parse(a.expiresAt)))throw new Error('INVALID_ARTIFACT')
        local=a;if(!alive()){await release(a);return}setArtifact(a)
      }catch{if(alive())setError(true)}finally{if(alive())setLoading(false)}
    }
    chain=chain.then(run,run)
    return()=>{cancelled=true;if(local)void release(local)}
  },[selection,settings,retry])
  return {artifact,loading,error}
}
