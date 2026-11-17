export const FILE_PATH = 'src/renderer/src/features/tax/components/TaxRuleManager.tsx' as const

import { useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Plus, RefreshCw, Save, Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  TAX_RULE_STATUSES, TAX_MECHANISMS, TAX_TREATMENTS,
  TAX_TRANSACTION_TYPES, TAX_INCLUSION_MODES,
  isCreateTaxRuleRequest, isUpdateTaxRuleRequest
} from '../../../../../shared/contracts/tax'
import type {
  TaxRuleValues, TaxRuleDetailRecord, TaxRuleStatus,
  TaxCategoryRecord
} from '../../../../../shared/contracts/tax'
import { useTaxRules, taxApi, taxOperations, taxErrorKey } from '../hooks/useTax'

const field = 'min-h-10 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const title = 'mb-1 block text-xs font-semibold text-content-secondary'
const initial: TaxRuleValues = {
  legalEntityId: null, taxCategoryId: '', productId: null, code: '', name: '',
  description: null, transactionType: 'BOTH', mechanism: 'VAT',
  treatment: 'TAXABLE', inclusionMode: 'INHERIT_PRICE', countryCode: '',
  regionCode: null, cityCode: null, jurisdictionCode: null,
  taxAuthorityCode: null, taxAuthorityName: null, legalReference: null,
  legalReferenceUrl: null, regulationVersion: null,
  isCompound: false, compoundSequence: 0, isDefaultForCategory: false,
  requiresTaxIdentification: false, requiresExemptionCertificate: false,
  appliesToDomestic: true, appliesToImport: false, appliesToExport: false,
  priority: 0, effectiveFrom: new Date().toISOString(),
  effectiveUntil: null, internalNotes: null
}
function copyRow(row: TaxRuleDetailRecord | null): TaxRuleValues {
  if (!row) return { ...initial, effectiveFrom: new Date().toISOString() }
  const keys = Object.keys(initial) as (keyof TaxRuleValues)[]
  return Object.fromEntries(keys.map(k => [k, row[k]])) as unknown as TaxRuleValues
}
function toLocal(iso: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0,16)
}
function fromLocal(text: string): string | null {
  if (!text) return null
  const date = new Date(text)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}
function nullText(value: string): string | null { return value.trim() || null }
function Field({ name, children }: { name: string; children: ReactNode }): React.JSX.Element {
  return <label className="block min-w-0"><span className={title}>{name}</span>{children}</label>
}
function transitions(status: TaxRuleStatus): readonly TaxRuleStatus[] {
  const allowed: Record<TaxRuleStatus, readonly TaxRuleStatus[]> = {
    DRAFT: ['ACTIVE','ARCHIVED'], ACTIVE: ['SUSPENDED','EXPIRED','SUPERSEDED'],
    SUSPENDED: ['ACTIVE','EXPIRED','ARCHIVED'], EXPIRED: ['ARCHIVED'],
    SUPERSEDED: ['ARCHIVED'], ARCHIVED: []
  }
  return allowed[status]
}
function RuleForm({ row, categories, onClose, onSaved }: {
  row: TaxRuleDetailRecord | null
  categories: readonly TaxCategoryRecord[]
  onClose: () => void
  onSaved: () => void
}): React.JSX.Element {
  const { t } = useTranslation('tax')
  const [v, setValues] = useState<TaxRuleValues>(() => copyRow(row))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof TaxRuleValues>(key: K, value: TaxRuleValues[K]) =>
    setValues(prev => ({ ...prev, [key]: value }))
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    const payload = row ? { ...v, ruleId: row.id, version: row.version } : v
    if (row ? !isUpdateTaxRuleRequest(payload) : !isCreateTaxRuleRequest(payload)) {
      setError('errors.invalidPayload'); return
    }
    setSaving(true); setError(null)
    try {
      if (row) await taxOperations.rules.update({ ...v, ruleId: row.id, version: row.version })
      else await taxOperations.rules.create(v)
      onSaved()
    } catch (cause: unknown) { setError(taxErrorKey(cause)) }
    finally { setSaving(false) }
  }
  const txt = (name: keyof TaxRuleValues, caption: string, limit = 160) =>
    <Field name={caption}><input className={field} maxLength={limit} disabled={saving}
      value={String(v[name] ?? '')}
      onChange={e => setValues(prev => ({ ...prev, [name]: nullText(e.target.value) }))}/></Field>
  return <form onSubmit={event => void submit(event)} className="space-y-4 rounded-xl border border-line bg-surface p-5">
    <header className="flex items-center justify-between gap-2"><h3 className="font-bold text-content">{t(row ? 'actions.edit' : 'actions.create')} — {t('sections.rules')}</h3>
      <button type="button" onClick={onClose} className="rounded-lg border border-line p-2" aria-label={t('actions.close')}><X size={17}/></button></header>
    {error && <p role="alert" className="text-sm text-danger">{t(error)}</p>}
    <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
      <Field name={t('fields.code')}><input required className={field} maxLength={40} disabled={saving} value={v.code} onChange={e=>set('code',e.target.value.toUpperCase())}/></Field>
      <Field name={t('fields.name')}><input required className={field} maxLength={160} disabled={saving} value={v.name} onChange={e=>set('name',e.target.value)}/></Field>
      <Field name={t('fields.taxCategory')}><select required className={field} disabled={saving} value={v.taxCategoryId} onChange={e=>set('taxCategoryId',e.target.value)}><option value="">—</option>{categories.filter(c => c.status === 'ACTIVE' || c.id === v.taxCategoryId).map(c=><option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}</select></Field>
      <Field name={t('fields.countryCode')}><input required className={field} maxLength={2} placeholder="ISO 3166-1 (AF, US, ...)" value={v.countryCode} disabled={saving} onChange={e=>set('countryCode',e.target.value.toUpperCase())}/></Field>
      <Field name={t('fields.transactionType')}><select className={field} disabled={saving} value={v.transactionType} onChange={e=>set('transactionType',e.target.value as TaxRuleValues['transactionType'])}>{TAX_TRANSACTION_TYPES.map(x=><option key={x} value={x}>{t(`transactionTypes.${x}`)}</option>)}</select></Field>
      <Field name={t('fields.mechanism')}><select className={field} disabled={saving} value={v.mechanism} onChange={e=>set('mechanism',e.target.value as TaxRuleValues['mechanism'])}>{TAX_MECHANISMS.map(x=><option key={x} value={x}>{t(`mechanisms.${x}`)}</option>)}</select></Field>
      <Field name={t('fields.treatment')}><select className={field} disabled={saving} value={v.treatment} onChange={e=>set('treatment',e.target.value as TaxRuleValues['treatment'])}>{TAX_TREATMENTS.map(x=><option key={x} value={x}>{t(`treatments.${x}`)}</option>)}</select></Field>
      <Field name={t('fields.inclusionMode')}><select className={field} disabled={saving} value={v.inclusionMode} onChange={e=>set('inclusionMode',e.target.value as TaxRuleValues['inclusionMode'])}>{TAX_INCLUSION_MODES.map(x=><option key={x} value={x}>{t(`inclusionModes.${x}`)}</option>)}</select></Field>
      <Field name={t('fields.priority')}><input type="number" className={field} min={-100000} max={100000} step={1} disabled={saving} value={v.priority} onChange={e=>set('priority',Number(e.target.value))}/></Field>
      <Field name={t('fields.effectiveFrom')}><input required type="datetime-local" className={field} disabled={saving} value={toLocal(v.effectiveFrom)} onChange={e=>{ const date=fromLocal(e.target.value); if(date) set('effectiveFrom',date) }}/></Field>
      <Field name={t('fields.effectiveUntil')}><input type="datetime-local" className={field} disabled={saving} value={toLocal(v.effectiveUntil)} onChange={e=>set('effectiveUntil',fromLocal(e.target.value))}/></Field>
    </div>
    <fieldset className="grid gap-3 md:grid-cols-3"><legend className={`${title} mb-2`}>{t('h.appliesTo')}</legend>
      {(['appliesToDomestic','appliesToImport','appliesToExport'] as const).map(k=><label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={saving} checked={v[k]} onChange={e=>set(k,e.target.checked)}/>{t(`h.${k}`)}</label>)}
      {(['isCompound','isDefaultForCategory','requiresTaxIdentification','requiresExemptionCertificate'] as const).map(k=><label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={saving} checked={v[k]} onChange={e=>set(k,e.target.checked)}/>{t(`h.${k}`)}</label>)}
    </fieldset>
    <details className="rounded-lg border border-line p-3"><summary className="cursor-pointer font-semibold text-sm">{t('h.advanced')}</summary>
      <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        <Field name={t('h.compoundSequence')}><input type="number" className={field} min={0} max={10000} disabled={saving} value={v.compoundSequence} onChange={e=>set('compoundSequence',Number(e.target.value))}/></Field>
        <Field name={t('h.legalEntityId')}><input className={field} placeholder="UUID" value={v.legalEntityId ?? ''} disabled={saving} onChange={e=>set('legalEntityId',nullText(e.target.value))}/></Field>
        <Field name={t('h.productId')}><input className={field} placeholder="UUID" value={v.productId ?? ''} disabled={saving} onChange={e=>set('productId',nullText(e.target.value))}/></Field>
        {txt('regionCode',t('fields.regionCode'),40)}
        {txt('cityCode',t('h.cityCode'),40)}
        {txt('jurisdictionCode',t('fields.jurisdictionCode'),40)}
        {txt('taxAuthorityCode',t('h.taxAuthorityCode'),120)}
        {txt('taxAuthorityName',t('h.taxAuthorityName'),200)}
        {txt('legalReference',t('fields.legalReference'),1000)}
        {txt('legalReferenceUrl',t('h.legalReferenceUrl'),1000)}
        {txt('regulationVersion',t('h.regulationVersion'),120)}
      </div>
      <Field name={t('fields.description')}><textarea rows={2} className={field} maxLength={4000} value={v.description??''} disabled={saving} onChange={e=>set('description',nullText(e.target.value))}/></Field>
      <Field name={t('h.internalNotes')}><textarea rows={2} className={field} maxLength={4000} value={v.internalNotes??''} disabled={saving} onChange={e=>set('internalNotes',nullText(e.target.value))}/></Field>
    </details>
    <div className="flex justify-end gap-2"><button type="button" className="rounded-lg border border-line px-4 py-2 text-sm" onClick={onClose}>{t('actions.cancel')}</button>
      <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><Save size={16}/>{t(saving ? 'actions.saving':'actions.save')}</button></div>
  </form>
}

export default function TaxRuleManager({ identityKey, canManage }: {
  identityKey: string; canManage: boolean
}): React.JSX.Element {
  const { t } = useTranslation('tax')
  const list = useTaxRules(identityKey)
  const [categories,setCategories] = useState<readonly TaxCategoryRecord[]>([])
  const [refError,setRefError] = useState<string|null>(null)
  const [editor,setEditor] = useState<TaxRuleDetailRecord | 'create' | null>(null)
  const [search,setSearch] = useState('')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState<string|null>(null)
  const [notice,setNotice] = useState<string|null>(null)
  const [refRevision,setRefRevision] = useState(0)
  useEffect(() => {
    let cancelled=false
    void (async()=>{
      try {
        const result: TaxCategoryRecord[]=[]
        for (let page=1;page<=10;page++) {
          const response=await taxApi.categories.list({ page, pageSize:100, status:'ALL' })
          result.push(...response.items)
          if (result.length>=response.total || !response.items.length) break
        }
        if (!cancelled) { setCategories(result); setRefError(null) }
      } catch (cause:unknown) { if (!cancelled) setRefError(taxErrorKey(cause)) }
    })()
    return ()=>{cancelled=true}
  },[identityKey,refRevision])
  useEffect(()=>{const timer=window.setTimeout(()=>list.setQuery(q=>q.search===search.trim()?q:{...q,page:1,search:search.trim()}),300);return ()=>window.clearTimeout(timer)},[search,list.setQuery])
  const change=async(row:TaxRuleDetailRecord,status:TaxRuleStatus)=>{
    if (busy || !canManage || !window.confirm(t('messages.confirmation'))) return
    setBusy(true);setError(null);setNotice(null)
    try { await taxOperations.rules.changeStatus({ ruleId:row.id,version:row.version,status,approvalReference:null }); list.refresh();setNotice('messages.statusChanged') }
    catch(cause:unknown){setError(taxErrorKey(cause))}finally{setBusy(false)}
  }
  const pages=Math.max(1,Math.ceil(list.total/list.query.pageSize))
  const categoryNames=useMemo(()=>new Map(categories.map(c=>[c.id,c.name])),[categories])
  return <section className="space-y-4">
    <div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-bold">{t('sections.rules')}</h2><p className="text-sm text-content-secondary">{t('h.ruleHint')}</p></div>
      {canManage && <button type="button" onClick={()=>setEditor('create')} disabled={categories.every(c=>c.status!=='ACTIVE')} className="inline-flex items-center gap-2 rounded-lg bg-brand px-3 py-2 text-sm text-white disabled:opacity-50"><Plus size={16}/>{t('actions.create')}</button>}</div>
    {refError && <p role="alert" className="text-sm text-danger">{t(refError)}</p>}
    {editor && <RuleForm key={editor==='create'?'create':`${editor.id}:${editor.version}`} row={editor==='create'?null:editor} categories={categories} onClose={()=>setEditor(null)} onSaved={()=>{setEditor(null);list.refresh();setRefRevision(v=>v+1);setNotice('messages.saved')}}/>}
    {error && <p role="alert" className="text-sm text-danger">{t(error)}</p>}{notice && <p role="status" className="text-sm">{t(notice)}</p>}
    <div className="flex flex-wrap gap-3 items-end"><Field name={t('actions.search')}><span className="relative block"><Search size={16} className="absolute start-3 top-3 text-content-secondary"/><input type="search" className={`${field} ps-9`} maxLength={120} value={search} onChange={e=>setSearch(e.target.value)}/></span></Field>
      <Field name={t('fields.status')}><select className={field} value={list.query.status??'ALL'} onChange={e=>list.setQuery(q=>({...q,page:1,status:e.target.value as TaxRuleStatus|'ALL'}))}><option value="ALL">{t('statuses.ALL')}</option>{TAX_RULE_STATUSES.map(s=><option key={s} value={s}>{t(`statuses.${s}`)}</option>)}</select></Field>
      <Field name={t('fields.taxCategory')}><select className={field} value={list.query.taxCategoryId??''} onChange={e=>list.setQuery(q=>({...q,page:1,taxCategoryId:e.target.value||undefined}))}><option value="">{t('statuses.ALL')}</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <button type="button" onClick={()=>{list.refresh();setRefRevision(v=>v+1)}} aria-label={t('actions.refresh')} className="rounded-lg border border-line p-3"><RefreshCw size={16}/></button></div>
    <div className="overflow-x-auto rounded-xl border border-line bg-surface" aria-busy={list.loading}>
      {list.loading?<p className="p-5 text-sm">{t('table.loading')}</p>:list.error?<p role="alert" className="p-5 text-sm text-danger">{t(list.error)}</p>:!list.items.length?<p className="p-5 text-sm">{t('table.empty')}</p>:
        <table className="w-full min-w-[900px] text-sm"><thead className="border-b border-line bg-surface-secondary"><tr><th className="p-3 text-start">{t('fields.code')}</th><th className="p-3 text-start">{t('fields.name')}</th><th className="p-3 text-start">{t('fields.taxCategory')}</th><th className="p-3 text-start">{t('fields.mechanism')}</th><th className="p-3 text-start">{t('fields.status')}</th><th className="p-3 text-start">{t('table.actions')}</th></tr></thead>
          <tbody className="divide-y divide-line">{list.items.map(row=><tr key={row.id}><td className="p-3"><code>{row.code}</code></td><td className="p-3">{row.name}</td><td className="p-3">{categoryNames.get(row.taxCategoryId)??row.taxCategoryName}</td><td className="p-3">{t(`mechanisms.${row.mechanism}`)}</td><td className="p-3">{t(`statuses.${row.status}`)}</td><td className="p-3"><div className="flex flex-wrap gap-1">{canManage && row.status==='DRAFT' && <button type="button" className="rounded border border-line px-2 py-1 text-xs" onClick={()=>setEditor(row)}>{t('actions.edit')}</button>}{canManage && transitions(row.status).map(status=><button key={status} type="button" disabled={busy} onClick={()=>void change(row,status)} className="rounded border border-line px-2 py-1 text-xs disabled:opacity-40">{t(`statuses.${status}`)}</button>)}</div></td></tr>)}</tbody></table>}
      <footer className="flex flex-wrap justify-between gap-3 border-t border-line p-3 text-xs text-content-secondary"><span>{t('table.showing',{from:list.total?(list.query.page-1)*list.query.pageSize+1:0,to:Math.min(list.total,list.query.page*list.query.pageSize),total:list.total})}</span><div className="flex gap-2"><button type="button" className="rounded border border-line px-3 py-1 disabled:opacity-40" disabled={list.loading||list.query.page<=1} onClick={()=>list.setQuery(q=>({...q,page:q.page-1}))}>{t('table.previous')}</button><span>{t('table.pageOf',{page:list.query.page,pages})}</span><button type="button" className="rounded border border-line px-3 py-1 disabled:opacity-40" disabled={list.loading||list.query.page>=pages} onClick={()=>list.setQuery(q=>({...q,page:q.page+1}))}>{t('table.next')}</button></div></footer>
    </div>
  </section>
}
