import { useCallback,useEffect,useRef,useState } from 'react'
import { useDashboardRealtime } from './useDashboardRealtime'
import { DASHBOARD_LABOR_METHOD,isDashboardLaborRequest } from '../../../../../../shared/contracts/dashboard/dashboard-labor'
import { isInvoiceAnalyticsResult } from '../../../../../../shared/contracts/invoice-analytics'
import type { InvoiceAnalyticsQuery,InvoiceAnalyticsResult } from '../../../../../../shared/contracts/invoice-analytics'

/** Keyed snapshots are cleared immediately on scope/permission changes. */
export function useInvoiceAnalyticsResource<Q,T>(method:string,query:Q|null,identity:string,validate:(value:unknown,input:Q)=>value is T){
  const [revision,setRevision]=useState(0)
  const key=query?JSON.stringify([identity,method,query,revision]):null
  const current=useRef(key);current.current=key
  const generation=useRef(0)
  const [state,setState]=useState<{key:string;data:T|null;error:string|null}|null>(null)
  const refresh=useCallback(()=>{generation.current++;setState(null);setRevision(r=>r+1)},[])
  useDashboardRealtime(refresh,!!key)
  useEffect(()=>{
    if(!key||!query)return
    let active=true;const epoch=generation.current
    const valid=()=>active&&generation.current===epoch&&current.current===key
    void window.api.rpc.invoke<unknown>(method,query).then(value=>{
      if(!valid())return
      if(!validate(value,query))throw new Error('INVALID_RESPONSE')
      setState({key,data:value,error:null})
    }).catch(()=>{if(valid())setState({key,data:null,error:'UNAVAILABLE'})})
    return()=>{active=false}
  // All inputs are included in the value-key. Stable validators are module-level.
  },[key,method,validate])
  const visible=key&&state?.key===key?state:null
  return {data:visible?.data??null,error:visible?.error??null,loading:!!key&&!visible,refresh}
}
export function useDashboardLabor(query:InvoiceAnalyticsQuery|null,identity:string){
  return useInvoiceAnalyticsResource<InvoiceAnalyticsQuery,InvoiceAnalyticsResult>(DASHBOARD_LABOR_METHOD,query&&isDashboardLaborRequest(query)?query:null,identity,isInvoiceAnalyticsResult)
}
