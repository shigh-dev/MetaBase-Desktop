// src/renderer/src/features/tax/components/TaxRateManager.tsx
// Full TaxRate administration; a real TaxRule must exist before a rate is created.
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Plus, RefreshCw, Save, Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  TAX_RATE_STATUSES,
  isCreateTaxRateRequest, isUpdateTaxRateRequest
} from '../../../../../shared/contracts/tax'
import type {
  TaxRateDetailRecord, TaxRateStatus, TaxRateValues,
  TaxRateCalculation, TaxableBaseType, TaxRateRuleOption
} from '../../../../../shared/contracts/tax'
import { MONEY_ROUNDING_MODES } from '../../../../../shared/contracts/money'
import { taxApi, taxErrorKey, useTaxRates } from '../hooks/useTax'

const input = 'min-h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const label = 'mb-1 block text-xs font-semibold text-content-secondary'
type Editor = { kind: 'create' } | { kind: 'edit'; row: TaxRateDetailRecord } | null
const nullText = (text: string): string | null => text.trim() || null
function datetimeLocal(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? new Date(date.getTime() - date.getTimezoneOffset()*60_000).toISOString().slice(0, 16) : ''
}
function datetimeIso(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}
function blank(ruleId: string): TaxRateValues {
  return {
    taxRuleId: ruleId, rateKey: '', name: null, description: null,
    calculation: 'PERCENTAGE', taxableBase: 'NET_AMOUNT',
    rateNumerator: '0', rateDenominator: '100',
    fixedAmountMinor: null, fixedCurrencyCode: null, fixedQuantityScale: null,
    roundingMode: 'HALF_UP', roundPerLine: true,
    minimumTaxableBaseMinor: null, maximumTaxableBaseMinor: null,
    effectiveFrom: new Date().toISOString(), effectiveUntil: null,
    legalReference: null, sourceReference: null, sourceDocumentVersion: null
  }
}
function fromRecord(row: TaxRateDetailRecord): TaxRateValues {
  return {
    taxRuleId: row.taxRuleId, rateKey: row.rateKey, name: row.name,
    description: row.description, calculation: row.calculation, taxableBase: row.taxableBase,
    rateNumerator: row.rateNumerator, rateDenominator: row.rateDenominator,
    fixedAmountMinor: row.fixedAmountMinor, fixedCurrencyCode: row.fixedCurrencyCode,
    fixedQuantityScale: row.fixedQuantityScale, roundingMode: row.roundingMode,
    roundPerLine: row.roundPerLine,
    minimumTaxableBaseMinor: row.minimumTaxableBaseMinor,
    maximumTaxableBaseMinor: row.maximumTaxableBaseMinor,
    effectiveFrom: row.effectiveFrom, effectiveUntil: row.effectiveUntil,
    legalReference: row.legalReference, sourceReference: row.sourceReference,
    sourceDocumentVersion: row.sourceDocumentVersion
  }
}

function RateEditor({ editor, rules, onCancel, onSaved }: {
  editor: NonNullable<Editor>
  rules: readonly TaxRateRuleOption[]
  onCancel: () => void
  onSaved: () => void
}): React.JSX.Element {
  const { t } = useTranslation('tax')
  const original = editor.kind === 'edit' ? editor.row : null
  const [values, setValues] = useState<TaxRateValues>(() => original ? fromRecord(original) : blank(rules[0]?.id ?? ''))
  const [start, setStart] = useState(() => datetimeLocal(values.effectiveFrom))
  const [end, setEnd] = useState(() => datetimeLocal(values.effectiveUntil))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof TaxRateValues>(key: K, value: TaxRateValues[K]) =>
    setValues(old => ({ ...old, [key]: value }))
  const changeCalculation = (calculation: TaxRateCalculation) => {
    setValues(old => ({ ...old, calculation,
      taxableBase: calculation === 'FIXED_PER_UNIT' ? 'QUANTITY' : 'NET_AMOUNT',
      rateNumerator: calculation === 'PERCENTAGE' ? '0' : null,
      rateDenominator: calculation === 'PERCENTAGE' ? '100' : null,
      fixedAmountMinor: calculation === 'FIXED_PER_UNIT' ? '0' : null,
      fixedCurrencyCode: calculation === 'FIXED_PER_UNIT' ? '' : null,
      fixedQuantityScale: calculation === 'FIXED_PER_UNIT' ? 6 : null
    }))
  }
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (busy) return
    // Retain original precision if datetime-local has not been modified.
    const from = original && datetimeLocal(original.effectiveFrom) === start ? original.effectiveFrom : datetimeIso(start)
    const until = original && datetimeLocal(original.effectiveUntil) === end ? original.effectiveUntil : datetimeIso(end)
    const data: TaxRateValues = {
      ...values, rateKey: values.rateKey.trim().toUpperCase(),
      name: nullText(values.name ?? ''), description: nullText(values.description ?? ''),
      fixedCurrencyCode: values.fixedCurrencyCode === null ? null : values.fixedCurrencyCode.trim().toUpperCase(),
      legalReference: nullText(values.legalReference ?? ''),
      sourceReference: nullText(values.sourceReference ?? ''),
      sourceDocumentVersion: nullText(values.sourceDocumentVersion ?? ''),
      effectiveFrom: from ?? '', effectiveUntil: until
    }
    const request = original ? { ...data, rateId: original.id, version: original.version } : data
    if (original ? !isUpdateTaxRateRequest(request) : !isCreateTaxRateRequest(request)) {
      setError('errors.invalidRate'); return
    }
    setError(null); setBusy(true)
    try {
      if (original) await taxApi.rates.update({ ...data, rateId: original.id, version: original.version })
      else await taxApi.rates.create(data)
      onSaved()
    } catch (caught: unknown) { setError(taxErrorKey(caught)) }
    finally { setBusy(false) }
  }
  return <form onSubmit={e => void submit(e)} className="space-y-4 rounded-xl border border-line bg-surface p-5">
    <header className="flex items-center justify-between gap-3"><h3 className="font-bold">{t(original ? 'actions.edit' : 'actions.create')} — {t('sections.rates')}</h3>
      <button type="button" onClick={onCancel} aria-label={t('actions.close')} className="rounded-lg border border-line p-2"><X size={18}/></button></header>
    {error && <p role="alert" className="text-sm text-danger">{t(error)}</p>}
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <label><span className={label}>{t('fields.taxRule')}</span><select required disabled={busy || original !== null} className={input} value={values.taxRuleId} onChange={e => set('taxRuleId', e.target.value)}>
        {!rules.some(r => r.id === values.taxRuleId) && original && <option value={original.taxRuleId}>{original.taxRuleName}</option>}
        <option value="" disabled>—</option>{rules.map(r => <option key={r.id} value={r.id}>{r.code} — {r.name} ({t(`statuses.${r.status}`)})</option>)}</select></label>
      <label><span className={label}>{t('rateFields.rateKey')}</span><input required maxLength={40} disabled={busy} className={input} value={values.rateKey} onChange={e => set('rateKey', e.target.value.toUpperCase())}/></label>
      <label><span className={label}>{t('fields.name')}</span><input maxLength={160} disabled={busy} className={input} value={values.name ?? ''} onChange={e => set('name', nullText(e.target.value))}/></label>
      <label><span className={label}>{t('fields.rate')}</span>
        <select disabled={busy} className={input} value={values.calculation} onChange={e => changeCalculation(e.target.value as TaxRateCalculation)}>
          <option value="PERCENTAGE">{t('rateCalculations.PERCENTAGE')}</option><option value="FIXED_PER_UNIT">{t('rateCalculations.FIXED_PER_UNIT')}</option></select></label>
      <label><span className={label}>{t('fields.rate')}</span><select disabled={busy || values.calculation === 'FIXED_PER_UNIT'} className={input} value={values.taxableBase} onChange={e => set('taxableBase', e.target.value as TaxableBaseType)}>
        {(values.calculation === 'PERCENTAGE' ? ['NET_AMOUNT', 'GROSS_AMOUNT'] : ['QUANTITY']).map(v => <option key={v} value={v}>{t(`taxableBases.${v}`)}</option>)}</select></label>
      <label><span className={label}>{t('rateFields.rounding')}</span><select className={input} disabled={busy} value={values.roundingMode} onChange={e => set('roundingMode', e.target.value as TaxRateValues['roundingMode'])}>
        {MONEY_ROUNDING_MODES.map(mode => <option key={mode} value={mode}>{mode}</option>)}</select></label>
      {values.calculation === 'PERCENTAGE' ? <>
        <label><span className={label}>{t('rateFields.numerator')}</span><input dir="ltr" required pattern="[0-9]+" className={input} disabled={busy} value={values.rateNumerator ?? ''} onChange={e => set('rateNumerator', e.target.value)}/></label>
        <label><span className={label}>{t('rateFields.denominator')}</span><input dir="ltr" required pattern="[1-9][0-9]*" className={input} disabled={busy} value={values.rateDenominator ?? ''} onChange={e => set('rateDenominator', e.target.value)}/></label>
      </> : <>
        <label><span className={label}>{t('rateFields.fixedAmountMinor')}</span><input dir="ltr" required pattern="[0-9]+" className={input} disabled={busy} value={values.fixedAmountMinor ?? ''} onChange={e => set('fixedAmountMinor', e.target.value)}/></label>
        <label><span className={label}>{t('rateFields.currencyCode')}</span><input dir="ltr" required maxLength={3} pattern="[A-Z]{3}" className={input} disabled={busy} value={values.fixedCurrencyCode ?? ''} onChange={e => set('fixedCurrencyCode', e.target.value.toUpperCase())}/></label>
        <label><span className={label}>{t('rateFields.quantityScale')}</span><input type="number" min={0} max={12} step={1} className={input} disabled={busy} value={values.fixedQuantityScale ?? 6} onChange={e => set('fixedQuantityScale', Number(e.target.value))}/></label>
      </>}
      <label><span className={label}>{t('fields.effectiveFrom')}</span><input type="datetime-local" required className={input} value={start} onChange={e => setStart(e.target.value)} disabled={busy}/></label>
      <label><span className={label}>{t('fields.effectiveUntil')}</span><input type="datetime-local" className={input} value={end} onChange={e => setEnd(e.target.value)} disabled={busy}/></label>
      <label><span className={label}>{t('rateFields.minTaxableBase')}</span><input dir="ltr" pattern="[0-9]+" className={input} value={values.minimumTaxableBaseMinor ?? ''} onChange={e => set('minimumTaxableBaseMinor', nullText(e.target.value))} disabled={busy}/></label>
      <label><span className={label}>{t('rateFields.maxTaxableBase')}</span><input dir="ltr" pattern="[0-9]+" className={input} value={values.maximumTaxableBaseMinor ?? ''} onChange={e => set('maximumTaxableBaseMinor', nullText(e.target.value))} disabled={busy}/></label>
      <label className="flex items-end gap-2 pb-2"><input type="checkbox" disabled={busy} checked={values.roundPerLine} onChange={e => set('roundPerLine', e.target.checked)}/><span className="text-sm text-content">{t('rateFields.roundPerLine')}</span></label>
      <label><span className={label}>{t('fields.legalReference')}</span><input maxLength={1000} className={input} disabled={busy} value={values.legalReference ?? ''} onChange={e => set('legalReference', nullText(e.target.value))}/></label>
      <label><span className={label}>{t('rateFields.sourceReference')}</span><input maxLength={500} className={input} disabled={busy} value={values.sourceReference ?? ''} onChange={e => set('sourceReference', nullText(e.target.value))}/></label>
      <label><span className={label}>{t('rateFields.sourceDocumentVersion')}</span><input maxLength={160} className={input} disabled={busy} value={values.sourceDocumentVersion ?? ''} onChange={e => set('sourceDocumentVersion', nullText(e.target.value))}/></label>
    </div>
    <label className="block"><span className={label}>{t('fields.description')}</span><textarea className={input} rows={3} maxLength={4000} disabled={busy} value={values.description ?? ''} onChange={e => set('description', nullText(e.target.value))}/></label>
    <div className="flex justify-end gap-2"><button type="button" onClick={onCancel} className="rounded-lg border border-line px-4 py-2 text-sm">{t('actions.cancel')}</button>
      <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"><Save size={16}/>{t(busy ? 'actions.saving' : 'actions.save')}</button></div>
  </form>
}

function nextStatuses(status: TaxRateStatus): readonly TaxRateStatus[] {
  const transitions: Record<TaxRateStatus, readonly TaxRateStatus[]> = {
    DRAFT: ['APPROVED'], APPROVED: ['ACTIVE', 'REVOKED'],
    ACTIVE: ['SUSPENDED', 'EXPIRED', 'SUPERSEDED', 'REVOKED'],
    SUSPENDED: ['ACTIVE', 'EXPIRED', 'REVOKED'],
    EXPIRED: [], SUPERSEDED: [], REVOKED: []
  }
  return transitions[status]
}

export default function TaxRateManager({ identityKey, canManage }: {
  identityKey: string; canManage: boolean
}): React.JSX.Element {
  const { t } = useTranslation('tax')
  const list = useTaxRates(identityKey)
  const [ruleOptions, setRuleOptions] = useState<readonly TaxRateRuleOption[]>([])
  const [ruleSearch, setRuleSearch] = useState('')
  const [ruleLoading, setRuleLoading] = useState(true)
  const [ruleError, setRuleError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [editor, setEditor] = useState<Editor>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    const timeout = window.setTimeout(() => {
      setRuleLoading(true)
      void taxApi.rates.ruleOptions({ page: 1, pageSize: 100, search: ruleSearch }).then(result => {
        if (!cancelled) { setRuleOptions(result.items); setRuleError(null) }
      }).catch((caught: unknown) => {
        if (!cancelled) { setRuleOptions([]); setRuleError(taxErrorKey(caught)) }
      }).finally(() => { if (!cancelled) setRuleLoading(false) })
    }, 250)
    return () => { cancelled = true; window.clearTimeout(timeout) }
  }, [identityKey, ruleSearch])
  useEffect(() => {
    const timeout = window.setTimeout(() => list.setQuery(o => o.search === search.trim() ? o :
      { ...o, page: 1, search: search.trim() }), 300)
    return () => window.clearTimeout(timeout)
  }, [search, list.setQuery])
  const changeStatus = async (row: TaxRateDetailRecord, status: TaxRateStatus) => {
    if (busy || !canManage || !window.confirm(t('messages.confirmation'))) return
    setBusy(true); setActionError(null); setNotice(null)
    try {
      await taxApi.rates.changeStatus({ rateId: row.id, version: row.version, status, approvalReference: null })
      setNotice('messages.statusChanged'); list.refresh()
    } catch (caught: unknown) { setActionError(taxErrorKey(caught)) }
    finally { setBusy(false) }
  }
  const pages = Math.max(1, Math.ceil(list.total / list.query.pageSize))
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">{t('sections.rates')}</h2>
      {canManage && <button type="button" disabled={ruleOptions.length === 0 || ruleLoading} onClick={() => setEditor({ kind:'create' })} className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"><Plus size={17}/>{t('actions.create')}</button>}</div>
    <p className="text-sm text-content-secondary">{t('messages.taxRatesConfigurable')}</p>
    {ruleOptions.length === 0 && !ruleLoading && !ruleError && <p role="status" className="rounded-lg border border-line p-3 text-sm text-content-secondary">{t('messages.noRulesYet')}</p>}
    {ruleError && <p role="alert" className="text-sm text-danger">{t(ruleError)}</p>}
    {editor && <RateEditor key={editor.kind === 'edit' ? `${editor.row.id}:${editor.row.version}` : `create:${ruleOptions[0]?.id}`} editor={editor} rules={ruleOptions} onCancel={() => setEditor(null)} onSaved={() => { setEditor(null); list.refresh(); setNotice('messages.saved') }}/>} 
    {actionError && <p role="alert" className="text-sm text-danger">{t(actionError)}</p>}
    {notice && <p role="status" className="text-sm">{t(notice)}</p>}
    <div className="flex flex-wrap items-end gap-3">
      <label className="flex-1"><span className={label}>{t('actions.search')}</span><div className="relative"><Search size={16} className="absolute start-3 top-3 text-content-muted"/><input type="search" maxLength={120} className={`${input} ps-10`} value={search} onChange={e => setSearch(e.target.value)}/></div></label>
      <label className="w-40"><span className={label}>{t('fields.status')}</span><select value={list.query.status ?? 'ALL'} className={input} onChange={e => list.setQuery(o=>({...o,page:1,status:e.target.value as TaxRateStatus|'ALL'}))}><option value="ALL">{t('statuses.ALL')}</option>{TAX_RATE_STATUSES.map(s=><option key={s} value={s}>{t(`statuses.${s}`)}</option>)}</select></label>
      <label className="w-52"><span className={label}>{t('fields.taxRule')}</span><input type="search" placeholder={t('actions.search')} className={input} maxLength={120} value={ruleSearch} onChange={e=>setRuleSearch(e.target.value)}/></label>
      <label className="w-52"><span className={label}>{t('rateFields.ruleFilter')}</span><select className={input} value={list.query.taxRuleId ?? ''} onChange={e=>list.setQuery(o=>({...o,page:1,taxRuleId:e.target.value || undefined}))}><option value="">— {t('statuses.ALL')} —</option>{ruleOptions.map(r=><option key={r.id} value={r.id}>{r.code} — {r.name}</option>)}</select></label>
      <button type="button" aria-label={t('actions.refresh')} onClick={list.refresh} className="rounded-lg border border-line p-3"><RefreshCw size={18}/></button>
    </div>
    <section className="overflow-x-auto rounded-xl border border-line bg-surface" aria-busy={list.loading}>
      {list.loading ? <p className="p-6 text-sm text-content-secondary">{t('table.loading')}</p> : list.error ?
        <p role="alert" className="p-6 text-sm text-danger">{t(list.error)}</p> : list.items.length === 0 ?
        <p className="p-6 text-sm text-content-secondary">{t('table.empty')}</p> :
        <table className="w-full min-w-[900px] text-sm"><thead className="border-b border-line bg-surface-secondary text-content-secondary"><tr>
          <th className="p-3 text-start">{t('rateFields.rateKey')}</th><th className="p-3 text-start">{t('fields.taxRule')}</th><th className="p-3 text-start">{t('fields.rate')}</th><th className="p-3 text-start">{t('fields.status')}</th><th className="p-3 text-start">{t('fields.effectiveFrom')}</th><th className="p-3 text-start">{t('table.actions')}</th>
        </tr></thead><tbody className="divide-y divide-line">{list.items.map(row => <tr key={row.id}>
          <td className="p-3"><code>{row.rateKey}</code>{row.name && <div className="text-xs text-content-secondary">{row.name}</div>}</td>
          <td className="p-3">{row.taxRuleCode} — {row.taxRuleName}</td>
          <td className="p-3" dir="ltr">{row.calculation === 'PERCENTAGE' ? `${row.rateNumerator}/${row.rateDenominator}` : `${row.fixedAmountMinor} ${row.fixedCurrencyCode} / 10^${row.fixedQuantityScale}`}</td>
          <td className="p-3">{t(`statuses.${row.status}`)}</td><td className="p-3 text-xs">{new Date(row.effectiveFrom).toLocaleDateString()}</td>
          <td className="p-3"><div className="flex flex-wrap gap-2">
            {canManage && row.status === 'DRAFT' && <button type="button" onClick={() => setEditor({kind:'edit',row})} className="rounded border border-line px-2 py-1 text-xs">{t('actions.edit')}</button>}
            {canManage && nextStatuses(row.status).map(s => <button type="button" key={s} disabled={busy} onClick={() => void changeStatus(row,s)} className="rounded border border-line px-2 py-1 text-xs disabled:opacity-40">{t(`statuses.${s}`)}</button>)}
          </div></td>
        </tr>)}</tbody></table>}
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-3 text-xs text-content-secondary"><span>{t('table.showing',{from:list.total?(list.query.page-1)*list.query.pageSize+1:0,to:Math.min(list.total,list.query.page*list.query.pageSize),total:list.total})}</span>
        <div className="flex items-center gap-2"><button type="button" disabled={list.query.page<=1||list.loading} onClick={()=>list.setQuery(o=>({...o,page:o.page-1}))} className="rounded border border-line px-3 py-1 disabled:opacity-40">{t('table.previous')}</button><span>{t('table.pageOf',{page:list.query.page,pages})}</span><button type="button" disabled={list.query.page>=pages||list.loading} onClick={()=>list.setQuery(o=>({...o,page:o.page+1}))} className="rounded border border-line px-3 py-1 disabled:opacity-40">{t('table.next')}</button></div></footer>
    </section>
  </div>
}
