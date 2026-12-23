import { useCallback,useEffect,useRef,useState } from 'react'
import { PARTY_SETTLEMENT_METHODS as M,isPartySettlementAccount,isPartySettlementTarget,isPartySettlementReceipt,isPartySettlementOptions,isPartySettlementPage,type PartySettlementAccountQuery,type PartySettlementTargetQuery,type PartySettlementHistoryQuery,type PartySettlementOptionsRequest,type PartySettlementPost,type PartySettlementReverse,type PartySettlementReceipt,type PartySettlementAccounts,type PartySettlementTargets,type PartySettlementHistory,type PartySettlementOptions } from '../../../../../shared/contracts/payments/party-settlements'
const security=new Set(['*','auth','permissions','license'])
const topics=new Set(['party','parties','payments','accounting','sales','purchasing','sales-returns','purchase-returns','refunds'])
function useRead<Q,T>(method:string,q:Q|null,revision:number,validate:(v:unknown,q:Q)=>v is T){
 const [epoch,setEpoch]=useState(0),key=JSON.stringify([method,q,revision,epoch]),current=useRef(key);current.current=key
 const [state,setState]=useState<{key:string;data:T|null;error:string|null}|null>(null)
 useEffect(()=>{
  const off=window.api.businessEvents.subscribe(({topics:changed})=>{
   if(changed.some(x=>security.has(x)||topics.has(x))){setState(null);setEpoch(v=>v+1)}
  })
  return off
 },[])
 useEffect(()=>{
  if(!q)return
  let active=true
  void window.api.rpc.invoke<unknown>(method,q).then(v=>{
   if(!active||current.current!==key)return
   if(!validate(v,q))throw new Error('INVALID_RESPONSE')
   setState({key,data:v,error:null})
  }).catch(e=>{if(active&&current.current===key)setState({key,data:null,error:paymentError(e)})})
  return()=>{active=false}
 },[key,method,validate])
 const visible=q&&state?.key===key?state:null
 return {data:visible?.data??null,error:visible?.error??null,loading:!!q&&!visible,refresh:useCallback(()=>setEpoch(v=>v+1),[])}
}
export function paymentError(e:unknown):string{
 const str=typeof e==='object'&&e!==null&&'code'in e?String(e.code):e instanceof Error?e.message:String(e)
 const known=['ACCESS_DENIED','AUTH_REQUIRED','INVALID_PAYLOAD','INVALID_REQUEST','CONFLICT','BUSY','UNAVAILABLE','INVALID_RESPONSE']
 return known.find(x=>str.includes(x))??'UNKNOWN'
}
const a=(v:unknown,q:PartySettlementAccountQuery):v is PartySettlementAccounts=>isPartySettlementPage(v,q,isPartySettlementAccount)
const t=(v:unknown,q:PartySettlementTargetQuery):v is PartySettlementTargets=>isPartySettlementPage(v,q,isPartySettlementTarget)
const h=(v:unknown,q:PartySettlementHistoryQuery):v is PartySettlementHistory=>isPartySettlementPage(v,q,isPartySettlementReceipt)
const o=(v:unknown,q:PartySettlementOptionsRequest):v is PartySettlementOptions=>isPartySettlementOptions(v)&&v.account.id===q.accountId&&(q.targetId===null?v.target===null:v.target?.id===q.targetId)
export const useSettlementAccounts=(q:PartySettlementAccountQuery|null,revision:number)=>useRead(M.ACCOUNTS,q,revision,a)
export const useSettlementTargets=(q:PartySettlementTargetQuery|null,revision:number)=>useRead(M.TARGETS,q,revision,t)
export const useSettlementHistory=(q:PartySettlementHistoryQuery|null,revision:number)=>useRead(M.HISTORY,q,revision,h)
export const useSettlementOptions=(q:PartySettlementOptionsRequest|null,revision:number)=>useRead(M.OPTIONS,q,revision,o)
export async function postSettlement(q:PartySettlementPost):Promise<PartySettlementReceipt>{
 const v=await window.api.rpc.invoke<unknown>(M.POST,q)
 if(!isPartySettlementReceipt(v)||v.partyAccountId!==q.accountId||v.amountMinor!==q.amountMinor||v.targetId!==q.targetId||v.purpose!==q.operation)throw new Error('INVALID_RESPONSE')
 return v
}
export async function reverseSettlement(q:PartySettlementReverse):Promise<PartySettlementReceipt>{
 const v=await window.api.rpc.invoke<unknown>(M.REVERSE,q)
 if(!isPartySettlementReceipt(v)||v.reversesPaymentId!==q.paymentId||v.purpose!=='REVERSAL')throw new Error('INVALID_RESPONSE')
 return v
}
