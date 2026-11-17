export const FILE_PATH = 'src/renderer/src/features/tax/components/TaxExemptionManager.tsx' as const

import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Plus, Save, RefreshCw, X, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  TAX_EXEMPTION_STATUSES, TAX_EXEMPTION_TARGETS,
  TAX_EXEMPTION_TYPES, isCreateTaxExemptionRequest, isUpdateTaxExemptionRequest
} from '../../../../../shared/contracts/tax'
import type {
  TaxExemptionValues, TaxExemptionDetailRecord, TaxExemptionStatus,
  TaxRuleDetailRecord, TaxCategoryRecord, TaxExemptionTarget
} from '../../../../../shared/contracts/tax'
import { useTaxExemptions, taxApi, taxOperations, taxErrorKey } from '../hooks/useTax'

const input = 'min-h-10 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const label = 'mb-1 block text-xs font-semibold text-content-secondary'
function Field({ name,children }: {name:string;children:ReactNode}):React.JSX.Element {
  return <label className="block min-w-0"><span className={label}>{name}</span>{children}</label>
}
function maybe(s:string):string|null {return s.trim()||null}
function toLocal(iso:string|null):string {
  if(!iso)return ''
  const d=new Date(iso)
  return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)
}
function fromLocal(v:string):string|null {if(!v)return null;const d=new Date(v);return Number.isFinite(d.getTime())?d.toISOString():null}
const defaults:TaxExemptionValues={
  legalEntityId:null,taxRuleId:null,taxCategoryId:null,partyId:null,productId:null,
  code:'',name:'',description:null,targetType:'CATEGORY',exemptionType:'FULL',
  exemptPercentageBasisPoints:null,countryCode:null,regionCode:null,jurisdictionCode:null,
  certificateNumber:null,certificateIssuer:null,certificateReference:null,
  legalReference:null,legalReferenceUrl:null,reasonCode:null,reasonDetail:null,
  requiresCertificate:false,priority:0,effectiveFrom:new Date().toISOString(),
  effectiveUntil:null,certificateIssuedAt:null,certificateExpiresAt:null
}
function copyRow(row:TaxExemptionDetailRecord|null):TaxExemptionValues {
  if(!row)return {...defaults,effectiveFrom:new Date().toISOString()}
  return Object.fromEntries((Object.keys(defaults) as (keyof TaxExemptionValues)[]).map(k=>[k,row[k]])) as unknown as TaxExemptionValues
}
function transitions(status:TaxExemptionStatus):readonly TaxExemptionStatus[]{
  const m:Record<TaxExemptionStatus,readonly TaxExemptionStatus[]>={
    DRAFT:['PENDING_APPROVAL','ARCHIVED'],PENDING_APPROVAL:['ACTIVE','REVOKED'],
    ACTIVE:['SUSPENDED','EXPIRED','REVOKED'],SUSPENDED:['ACTIVE','EXPIRED','REVOKED'],
    EXPIRED:['ARCHIVED'],REVOKED:['ARCHIVED'],ARCHIVED:[]
  }
  return m[status]
}
function ExemptionForm({row,categories,rules,onClose,onSaved}: {
  row:TaxExemptionDetailRecord|null;categories:readonly TaxCategoryRecord[];
  rules:readonly TaxRuleDetailRecord[];onClose:()=>void;onSaved:()=>void
}):React.JSX.Element {
  const {t}=useTranslation('tax')
  const [v,setV]=useState<TaxExemptionValues>(()=>copyRow(row))
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState<string|null>(null)
  const set=<K extends keyof TaxExemptionValues>(key:K,value:TaxExemptionValues[K])=>setV(o=>({...o,[key]:value}))
  const target=(targetType:TaxExemptionTarget)=>setV(o=>({...o,
    targetType,partyId:null,productId:null,taxCategoryId:null
  }))
  const submit=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();if(busy)return
    const payload=row?{...v,exemptionId:row.id,version:row.version}:v
    if(row?!isUpdateTaxExemptionRequest(payload):!isCreateTaxExemptionRequest(payload)){
      setError('errors.invalidPayload');return
    }
    setBusy(true);setError(null)
    try{
      if(row)await taxOperations.exemptions.update({...v,exemptionId:row.id,version:row.version})
      else await taxOperations.exemptions.create(v)
      onSaved()
    }catch(cause:unknown){setError(taxErrorKey(cause))}finally{setBusy(false)}
  }
  const text=(key:keyof TaxExemptionValues,name:string,max=160)=>
    <Field name={name}><input className={input} maxLength={max} disabled={busy} value={String(v[key]??'')}
      onChange={e=>setV(o=>({...o,[key]:maybe(e.target.value)}))}/></Field>
  const dt=(key:'effectiveFrom'|'effectiveUntil'|'certificateIssuedAt'|'certificateExpiresAt',name:string,required=false)=>
    <Field name={name}><input className={input} type="datetime-local" required={required} disabled={busy} value={toLocal(v[key])}
      onChange={e=>{const value=fromLocal(e.target.value);if(value||!required)set(key,value as string)}}/></Field>
  const partyNeeded=v.targetType==='PARTY'||v.targetType==='PARTY_PRODUCT'||v.targetType==='PARTY_CATEGORY'
  const productNeeded=v.targetType==='PRODUCT'||v.targetType==='PARTY_PRODUCT'
  const categoryNeeded=v.targetType==='CATEGORY'||v.targetType==='PARTY_CATEGORY'
  return <form onSubmit={e=>void submit(e)} className="space-y-4 rounded-xl border border-line bg-surface p-5">
    <header className="flex justify-between items-center gap-2"><h3 className="font-semibold">{t(row?'actions.edit':'actions.create')} — {t('sections.exemptions')}</h3>
      <button type="button" className="rounded-lg border border-line p-2" onClick={onClose} aria-label={t('actions.close')}><X size={17}/></button></header>
    {error&&<p role="alert" className="text-sm text-danger">{t(error)}</p>}
    <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
      <Field name={t('fields.code')}><input required className={input} maxLength={40} value={v.code} disabled={busy} onChange={e=>set('code',e.target.value.toUpperCase())}/></Field>
      <Field name={t('fields.name')}><input required className={input} maxLength={160} value={v.name} disabled={busy} onChange={e=>set('name',e.target.value)}/></Field>
      <Field name={t('h.targetType')}><select className={input} value={v.targetType} disabled={busy} onChange={e=>target(e.target.value as TaxExemptionTarget)}>{TAX_EXEMPTION_TARGETS.map(x=><option key={x} value={x}>{t(`h.targets.${x}`)}</option>)}</select></Field>
      <Field name={t('h.exemptionType')}><select className={input} value={v.exemptionType} disabled={busy} onChange={e=>setV(o=>({...o,exemptionType:e.target.value as TaxExemptionValues['exemptionType'],exemptPercentageBasisPoints:null}))}>{TAX_EXEMPTION_TYPES.map(x=><option key={x} value={x}>{t(`exemptionTypes.${x}`)}</option>)}</select></Field>
      {v.exemptionType==='PARTIAL'&&<Field name={t('h.basisPoints')}><input required className={input} type="number" min={1} max={9999} step={1} disabled={busy} value={v.exemptPercentageBasisPoints??''} onChange={e=>set('exemptPercentageBasisPoints',e.target.value?Number(e.target.value):null)}/></Field>}
      <Field name={t('fields.taxRule')}><select className={input} value={v.taxRuleId??''} disabled={busy} onChange={e=>set('taxRuleId',e.target.value||null)}><option value="">{t('h.anyRule')}</option>{rules.filter(r=>r.status==='ACTIVE'||r.status==='DRAFT'||r.id===v.taxRuleId).map(r=><option key={r.id} value={r.id}>{r.code} — {r.name}</option>)}</select></Field>
      {categoryNeeded&&<Field name={t('fields.taxCategory')}><select required className={input} value={v.taxCategoryId??''} disabled={busy} onChange={e=>set('taxCategoryId',e.target.value||null)}><option value="">—</option>{categories.filter(c=>c.status==='ACTIVE'||c.id===v.taxCategoryId).map(c=><option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}</select></Field>}
      {partyNeeded&&<Field name={t('h.partyId')}><input required className={input} placeholder="UUID" value={v.partyId??''} disabled={busy} onChange={e=>set('partyId',maybe(e.target.value))}/></Field>}
      {productNeeded&&<Field name={t('h.productId')}><input required className={input} placeholder="UUID" value={v.productId??''} disabled={busy} onChange={e=>set('productId',maybe(e.target.value))}/></Field>}
      {dt('effectiveFrom',t('fields.effectiveFrom'),true)}
      {dt('effectiveUntil',t('fields.effectiveUntil'))}
      <Field name={t('fields.priority')}><input type="number" className={input} min={-100000} max={100000} step={1} disabled={busy} value={v.priority} onChange={e=>set('priority',Number(e.target.value))}/></Field>
      <Field name={t('fields.certificateNumber')}><input className={input} maxLength={160} disabled={busy} value={v.certificateNumber??''} onChange={e=>set('certificateNumber',maybe(e.target.value))}/></Field>
      {dt('certificateIssuedAt',t('h.certificateIssuedAt'))}
      {dt('certificateExpiresAt',t('h.certificateExpiresAt'))}
      <label className="flex gap-2 items-center self-end pb-2 text-sm"><input type="checkbox" checked={v.requiresCertificate} disabled={busy} onChange={e=>set('requiresCertificate',e.target.checked)}/>{t('h.requiresCertificate')}</label>
    </div>
    <details className="rounded-lg border border-line p-3"><summary className="cursor-pointer font-semibold text-sm">{t('h.advanced')}</summary>
      <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {text('legalEntityId',t('h.legalEntityId'),36)}
        <Field name={t('fields.countryCode')}><input className={input} maxLength={2} value={v.countryCode??''} disabled={busy} onChange={e=>set('countryCode',maybe(e.target.value.toUpperCase()))}/></Field>
        {text('regionCode',t('fields.regionCode'),40)}
        {text('jurisdictionCode',t('fields.jurisdictionCode'),40)}
        {text('certificateIssuer',t('h.certificateIssuer'),200)}
        {text('certificateReference',t('h.certificateReference'),300)}
        {text('legalReference',t('fields.legalReference'),1000)}
        {text('legalReferenceUrl',t('h.legalReferenceUrl'),1000)}
        {text('reasonCode',t('h.reasonCode'),120)}
      </div>
      <Field name={t('fields.description')}><textarea className={input} rows={2} maxLength={4000} value={v.description??''} disabled={busy} onChange={e=>set('description',maybe(e.target.value))}/></Field>
      <Field name={t('h.reasonDetail')}><textarea className={input} rows={2} maxLength={4000} value={v.reasonDetail??''} disabled={busy} onChange={e=>set('reasonDetail',maybe(e.target.value))}/></Field>
    </details>
    <p className="text-xs text-content-secondary">{t('h.partyHint')}</p>
    <div className="flex justify-end gap-2"><button type="button" className="rounded-lg border border-line px-4 py-2 text-sm" onClick={onClose}>{t('actions.cancel')}</button>
      <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><Save size={16}/>{t(busy?'actions.saving':'actions.save')}</button></div>
  </form>
}
export default function TaxExemptionManager({identityKey,canManage}: {identityKey:string;canManage:boolean}):React.JSX.Element {
  const {t}=useTranslation('tax')
  const list=useTaxExemptions(identityKey)
  const [refs,setRefs]=useState<{categories:TaxCategoryRecord[];rules:TaxRuleDetailRecord[]}>({categories:[],rules:[]})
  const [refError,setRefError]=useState<string|null>(null)
  const [revision,setRevision]=useState(0)
  const [search,setSearch]=useState('')
  const [editor,setEditor]=useState<TaxExemptionDetailRecord|'create'|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState<string|null>(null)
  const [notice,setNotice]=useState<string|null>(null)
  useEffect(()=>{
    let cancelled=false
    void (async()=>{
      try {
        const categories:TaxCategoryRecord[]=[],rules:TaxRuleDetailRecord[]=[]
        for(let page=1;page<=10;page++){
          const res=await taxApi.categories.list({page,pageSize:100,status:'ALL'})
          categories.push(...res.items);if(!res.items.length||categories.length>=res.total)break
        }
        for(let page=1;page<=10;page++){
          const res=await taxOperations.rules.list({page,pageSize:100,status:'ALL'})
          rules.push(...res.items);if(!res.items.length||rules.length>=res.total)break
        }
        if(!cancelled){setRefs({categories,rules});setRefError(null)}
      }catch(cause:unknown){if(!cancelled)setRefError(taxErrorKey(cause))}
    })()
    return()=>{cancelled=true}
  },[identityKey,revision])
  useEffect(()=>{const timer=window.setTimeout(()=>list.setQuery(q=>q.search===search.trim()?q:{...q,page:1,search:search.trim()}),300);return()=>window.clearTimeout(timer)},[search,list.setQuery])
  const status=async(row:TaxExemptionDetailRecord,next:TaxExemptionStatus)=>{
    if(!canManage||busy||!window.confirm(t('messages.confirmation')))return
    setBusy(true);setError(null);setNotice(null)
    try{await taxOperations.exemptions.changeStatus({exemptionId:row.id,version:row.version,status:next,approvalReference:null});list.refresh();setNotice('messages.statusChanged')}
    catch(cause:unknown){setError(taxErrorKey(cause))}finally{setBusy(false)}
  }
  const pages=Math.max(1,Math.ceil(list.total/list.query.pageSize))
  return <section className="space-y-4">
    <div className="flex justify-between items-start gap-3"><div><h2 className="text-lg font-bold">{t('sections.exemptions')}</h2><p className="text-sm text-content-secondary">{t('h.exemptionHint')}</p></div>
      {canManage&&<button type="button" disabled={!refs.categories.some(c=>c.status==='ACTIVE')} onClick={()=>setEditor('create')} className="inline-flex items-center gap-2 rounded-lg bg-brand px-3 py-2 text-sm text-white disabled:opacity-50"><Plus size={17}/>{t('actions.create')}</button>}</div>
    {refError&&<p role="alert" className="text-sm text-danger">{t(refError)}</p>}
    {editor&&<ExemptionForm key={editor==='create'?'create':`${editor.id}:${editor.version}`} row={editor==='create'?null:editor} categories={refs.categories} rules={refs.rules} onClose={()=>setEditor(null)} onSaved={()=>{setEditor(null);list.refresh();setRevision(x=>x+1);setNotice('messages.saved')}}/>}
    {error&&<p role="alert" className="text-sm text-danger">{t(error)}</p>}{notice&&<p role="status" className="text-sm">{t(notice)}</p>}
    <div className="flex flex-wrap items-end gap-3"><Field name={t('actions.search')}><div className="relative"><Search size={16} className="absolute start-3 top-3 text-content-secondary"/><input type="search" className={`${input} ps-9`} maxLength={120} value={search} onChange={e=>setSearch(e.target.value)}/></div></Field>
      <Field name={t('fields.status')}><select className={input} value={list.query.status??'ALL'} onChange={e=>list.setQuery(q=>({...q,page:1,status:e.target.value as TaxExemptionStatus|'ALL'}))}><option value="ALL">{t('statuses.ALL')}</option>{TAX_EXEMPTION_STATUSES.map(s=><option key={s} value={s}>{t(`statuses.${s}`)}</option>)}</select></Field>
      <button type="button" aria-label={t('actions.refresh')} onClick={()=>{list.refresh();setRevision(x=>x+1)}} className="rounded-lg border border-line p-3"><RefreshCw size={16}/></button></div>
    <div className="overflow-x-auto rounded-xl border border-line bg-surface" aria-busy={list.loading}>
      {list.loading?<p className="p-5 text-sm">{t('table.loading')}</p>:list.error?<p role="alert" className="p-5 text-sm text-danger">{t(list.error)}</p>:!list.items.length?<p className="p-5 text-sm">{t('table.empty')}</p>:
        <table className="w-full min-w-[900px] text-sm"><thead className="border-b border-line bg-surface-secondary"><tr><th className="p-3 text-start">{t('fields.code')}</th><th className="p-3 text-start">{t('fields.name')}</th><th className="p-3 text-start">{t('h.targetType')}</th><th className="p-3 text-start">{t('h.exemptionType')}</th><th className="p-3 text-start">{t('fields.status')}</th><th className="p-3 text-start">{t('table.actions')}</th></tr></thead><tbody className="divide-y divide-line">{list.items.map(row=><tr key={row.id}><td className="p-3"><code>{row.code}</code></td><td className="p-3">{row.name}</td><td className="p-3">{t(`h.targets.${row.targetType}`)}</td><td className="p-3">{t(`exemptionTypes.${row.exemptionType}`)}</td><td className="p-3">{t(`statuses.${row.status}`)}</td><td className="p-3"><div className="flex flex-wrap gap-1">{canManage&&!row.isSystemProtected&&row.status==='DRAFT'&&<button type="button" onClick={()=>setEditor(row)} className="rounded border border-line px-2 py-1 text-xs">{t('actions.edit')}</button>}{canManage&&!row.isSystemProtected&&transitions(row.status).map(s=><button key={s} type="button" disabled={busy} onClick={()=>void status(row,s)} className="rounded border border-line px-2 py-1 text-xs disabled:opacity-50">{t(`statuses.${s}`)}</button>)}</div></td></tr>)}</tbody></table>}
      <footer className="flex flex-wrap justify-between gap-3 border-t border-line p-3 text-xs text-content-secondary"><span>{t('table.showing',{from:list.total?(list.query.page-1)*list.query.pageSize+1:0,to:Math.min(list.total,list.query.page*list.query.pageSize),total:list.total})}</span><div className="flex gap-2"><button type="button" className="rounded border border-line px-3 py-1 disabled:opacity-40" disabled={list.loading||list.query.page<=1} onClick={()=>list.setQuery(q=>({...q,page:q.page-1}))}>{t('table.previous')}</button><span>{t('table.pageOf',{page:list.query.page,pages})}</span><button type="button" className="rounded border border-line px-3 py-1 disabled:opacity-40" disabled={list.loading||list.query.page>=pages} onClick={()=>list.setQuery(q=>({...q,page:q.page+1}))}>{t('table.next')}</button></div></footer>
    </div>
  </section>
}
