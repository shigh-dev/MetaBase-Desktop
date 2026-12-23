import { useEffect,useState,useRef,useCallback } from 'react'
import { isPartySecurityTopic,partiesErrorKey } from './useParties'
import { PARTY_OPENING_METHODS,isPartyOpeningListResult,type PartyOpeningList,type PartyOpeningListResult } from '../../../../../shared/contracts/party-opening'
import { PARTY_FINANCIAL_METHODS,isPartyStatementResult,isPartyDirectoryResult,type PartyStatementRequest,type PartyStatementResult,type PartyDirectoryRequest,type PartyDirectoryResult } from '../../../../../shared/contracts/party-financial-account'
import type { PartyFinancialAccountSummary } from '../../../../../shared/contracts/party-opening'
const financialTopics=new Set(['parties','accounting','payments','sales','purchasing','sales-returns','purchase-returns','refunds'])
// A request owns its snapshot. Identity changes and security events invalidate in-flight responses.
function useFinancialRead<Q,T>(method:string,input:Q|null,identity:string,validate:(value:unknown,q:Q)=>value is T){
 const [revision,setRevision]=useState(0)
 const key=JSON.stringify([identity,method,input,revision])
 const current=useRef(key);current.current=key
 const epoch=useRef(0)
 const [state,setState]=useState<{key:string;data:T|null;error:string|null;loading:boolean}|null>(null)
 const refresh=useCallback(()=>{epoch.current++;setRevision(v=>v+1)},[])
 useEffect(()=>{
  const off=window.api.businessEvents.subscribe(({topics})=>{
   if(topics.some(t=>isPartySecurityTopic(t)||financialTopics.has(t))){setState(null);refresh()}
  })
  return()=>{off();epoch.current++}
 },[identity,refresh])
 useEffect(()=>{
  if(!input)return
  let active=true;const generation=epoch.current
  const valid=()=>active&&generation===epoch.current&&current.current===key
  setState({key,data:null,error:null,loading:true})
  void window.api.rpc.invoke<unknown>(method,input).then(value=>{
   if(!valid())return
   if(!validate(value,input))throw new Error('INVALID_REQUEST')
   setState({key,data:value,error:null,loading:false})
  }).catch(e=>{if(valid())setState({key,data:null,error:partiesErrorKey(e),loading:false})})
  return()=>{active=false}
 // Inputs are value-keyed; callers can construct fresh request objects without repeated requests.
 },[key,method,validate])
 const visible=input&&state?.key===key?state:null
 return {data:visible?.data??null,error:visible?.error??null,loading:!!input&&(!visible||visible.loading),refresh}
}
const validOpening=(v:unknown,q:PartyOpeningList):v is PartyOpeningListResult=>isPartyOpeningListResult(v)&&v.page===q.page&&v.pageSize===q.pageSize
export function usePartyFinancialAccount(q:PartyOpeningList,identity:string){return useFinancialRead(PARTY_OPENING_METHODS.LIST,q,identity,validOpening)}
export function usePartyStatement(q:PartyStatementRequest|null,identity:string){return useFinancialRead<PartyStatementRequest,PartyStatementResult>(PARTY_FINANCIAL_METHODS.STATEMENT,q,identity,isPartyStatementResult)}
export function usePartyFinancialDirectory(q:PartyDirectoryRequest|null,identity:string){
 const read=useFinancialRead<PartyDirectoryRequest,PartyDirectoryResult>(PARTY_FINANCIAL_METHODS.DIRECTORY,q,identity,isPartyDirectoryResult)
 const accounts:Record<string,readonly PartyFinancialAccountSummary[]>|undefined=q&&read.data?Object.fromEntries(read.data.items.map(v=>[v.partyId,v.accounts])):undefined
 return {...read,accounts}
}
