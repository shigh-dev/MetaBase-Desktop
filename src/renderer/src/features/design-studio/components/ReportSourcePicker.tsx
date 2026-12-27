import {useEffect,useMemo,useState} from 'react'
import type {StudioScope} from '../../../../../shared/contracts/design-studio/design-studio'
import type {StudioSourceDescriptor} from '../../../../../shared/contracts/design-studio/design-catalog'
import {isPrintSource,type PrintSource} from '../../../../../shared/contracts/printing/printing'
import type {StudioText} from '../../../i18n/design-studio/en'
const day=86400000
const now=(offset=0)=>new Date(Date.now()+offset*day).toISOString().slice(0,10)
const uuid=(s:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
const date=(s:string)=>{if(!/^\d{4}-\d\d-\d\d$/.test(s))return NaN;const n=Date.parse(s+'T00:00:00.000Z');return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s?n:NaN}
export default function ReportSourcePicker({scope,descriptor,t,disabled,change,sampleAllowed=true}:{scope:StudioScope;descriptor:StudioSourceDescriptor;t:StudioText;disabled:boolean;change:(source:PrintSource|null,valid:boolean)=>void;sampleAllowed?:boolean}){
 const [sample,setSample]=useState(sampleAllowed),[doc,setDoc]=useState(''),[party,setParty]=useState(''),[account,setAccount]=useState(''),[saleList,setSaleList]=useState(''),[purchaseList,setPurchaseList]=useState(''),[search,setSearch]=useState(''),[kind,setKind]=useState('ALL'),[page,setPage]=useState('1'),[from,setFrom]=useState(()=>now(-30)),[to,setTo]=useState(()=>now())
 const mode=descriptor.mode,type=descriptor.type,branchPeriod=type==='dashboard.labor'||type==='parties.analytics',isPeriod=mode==='period'||mode==='party'||mode==='payment-history'
 const result=useMemo(()=>{
  if(sample)return {source:null,valid:true}
  const base={legalEntityId:scope.legalEntityId,branchId:scope.branchId,documentType:type},a=date(from),b=date(to),period=Number.isFinite(a)&&Number.isFinite(b)&&b>=a&&b-a<366*day
  const pageOk=/^[1-9]\d{0,3}$/.test(page)
  let source:PrintSource|null=null
  if(mode==='document'&&uuid(doc.trim()))source={...base,documentId:doc.trim()}
  if(mode==='statement'&&uuid(party.trim())&&uuid(account.trim())&&pageOk)source={...base,filters:{partyId:party.trim(),accountId:account.trim(),page}}
  if(mode==='pricing'&&uuid(saleList.trim())&&(!purchaseList.trim()||uuid(purchaseList.trim())))source={...base,filters:{saleListId:saleList.trim(),purchaseListId:purchaseList.trim()||null,search:search.trim(),category:''}}
  if(branchPeriod&&period&&pageOk&&(mode!=='party'||uuid(party.trim())))source={...base,filters:{periodKind:'CUSTOM',fromDate:from,toDate:to,kind,page,pageSize:'10',search:search.trim(),...(mode==='party'?{partyId:party.trim()}:{})}}
  if(mode==='period'&&!branchPeriod&&period)source={...base,filters:{fromInclusive:new Date(a).toISOString(),toExclusive:new Date(b+day).toISOString()}}
  if(mode==='payment-history'&&period&&(!party.trim()||uuid(party.trim())))source={...base,filters:{fromUtc:new Date(a).toISOString(),toUtcExclusive:new Date(b+day).toISOString(),partyId:party.trim()||null,search:search.trim(),currencyCode:null,direction:'ALL',kind:'ALL',sort:'DATE_DESC'}}
  return {source,valid:!!source&&isPrintSource(source)}
 },[sample,scope.legalEntityId,scope.branchId,type,mode,doc,party,account,saleList,purchaseList,search,kind,page,from,to,branchPeriod])
 useEffect(()=>change(result.source,result.valid),[result,change])
 const idInput=(label:string,value:string,set:(s:string)=>void)=><label>{label}<input dir="ltr" maxLength={36} value={value} placeholder="UUID" onChange={e=>set(e.target.value)}/></label>
 return <fieldset className="ds-panel" disabled={disabled}><h3>{t.real}</h3>{sampleAllowed&&<label className="ds-check"><input type="checkbox" checked={sample} onChange={e=>setSample(e.target.checked)}/>{t.sample}</label>}{!sample&&<>{mode==='document'&&idInput(t.documentId,doc,setDoc)}{(mode==='party'||mode==='statement'||mode==='payment-history')&&idInput(t.partyId,party,setParty)}{mode==='statement'&&idInput(t.accountId,account,setAccount)}{mode==='pricing'&&<>{idInput(t.saleListId,saleList,setSaleList)}{idInput(t.purchaseListId,purchaseList,setPurchaseList)}</>}{isPeriod&&<><div className="ds-form-grid"><label>{t.from}<input type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)}/></label><label>{t.to}<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label></div><p className="ds-muted">{branchPeriod?t.periodBranch:t.periodUtc}</p></>}{branchPeriod&&<label>{t.kind}<select value={kind} onChange={e=>setKind(e.target.value)}><option value="ALL">{t.all}</option><option value="SALE">{t.sale}</option><option value="PURCHASE">{t.purchase}</option></select></label>}{(branchPeriod||mode==='statement')&&<label>{t.pageNumber}<input type="number" min={1} max={9999} value={page} onChange={e=>setPage(e.target.value)}/></label>}{(branchPeriod||mode==='pricing'||mode==='payment-history')&&<label>{t.search}<input value={search} maxLength={100} onChange={e=>setSearch(e.target.value)}/></label>}{mode!=='period'&&<p className="ds-muted">{t.sourceHelp}</p>}{!result.valid&&<p className="ds-muted">{t.invalid}</p>}</>}</fieldset>
}
