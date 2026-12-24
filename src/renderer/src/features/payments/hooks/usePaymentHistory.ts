import { useCallback,useEffect,useRef,useState } from 'react'
import { PAYMENT_HISTORY_METHODS as M,isPaymentHistoryResult,isPaymentHistoryParties,type PaymentHistoryQuery,type PaymentHistoryResult,type PaymentHistoryPartyQuery,type PaymentHistoryParties } from '../../../../../shared/contracts/payments/payment-history'
import { paymentError } from './usePartySettlements'

const affected=new Set(['*','auth','permissions','license','party','parties','payments','accounting','sales','purchasing','sales-returns','purchase-returns','refunds','workspace'])
function useHistoryRead<Q,T>(method:string,q:Q|null,revision:number,validate:(value:unknown,input:Q)=>value is T){
 const [epoch,setEpoch]=useState(0)
 const generation=useRef(0)
 const key=JSON.stringify([method,q,revision,epoch])
 const current=useRef(key);current.current=key
 const [state,setState]=useState<{key:string;data:T|null;error:string|null}|null>(null)
 const refresh=useCallback(()=>{
  generation.current++
  setState(null)
  setEpoch(v=>v+1)
 },[])
 useEffect(()=>{
  const off=window.api.businessEvents.subscribe(({topics})=>{if(topics.some(t=>affected.has(t)))refresh()})
  return()=>{off();generation.current++}
 },[refresh])
 useEffect(()=>{
  if(q===null)return
  let active=true
  const requestGeneration=generation.current
  const valid=()=>active&&current.current===key&&requestGeneration===generation.current
  void window.api.rpc.invoke<unknown>(method,q).then(value=>{
   if(!valid())return
   if(!validate(value,q))throw new Error('INVALID_RESPONSE')
   setState({key,data:value,error:null})
  }).catch(e=>{if(valid())setState({key,data:null,error:paymentError(e)})})
  return()=>{active=false}
  // q is value-keyed; a fresh object with the same filters does not re-fetch.
 },[key,method,validate])
 const visible=q!==null&&state?.key===key?state:null
 return {data:visible?.data??null,error:visible?.error??null,loading:q!==null&&!visible,refresh}
}
export const usePaymentHistory=(q:PaymentHistoryQuery|null,revision:number)=>useHistoryRead<PaymentHistoryQuery,PaymentHistoryResult>(M.LIST,q,revision,isPaymentHistoryResult)
export const usePaymentHistoryParties=(q:PaymentHistoryPartyQuery|null,revision:number)=>useHistoryRead<PaymentHistoryPartyQuery,PaymentHistoryParties>(M.PARTIES,q,revision,isPaymentHistoryParties)
