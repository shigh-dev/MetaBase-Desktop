// src/renderer/src/features/tax/components/TaxCategoryManager.tsx
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Plus, RefreshCw, Save, Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  TAX_CATEGORY_STATUSES, isCreateTaxCategoryRequest,
  isUpdateTaxCategoryRequest
} from '../../../../../shared/contracts/tax'
import type {
  TaxCategoryRecord, TaxCategoryStatus, TaxCategoryValues
} from '../../../../../shared/contracts/tax'
import { taxApi, taxErrorKey, useTaxCategories } from '../hooks/useTax'

const input = 'min-h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const label = 'mb-1 block text-xs font-semibold text-content-secondary'
type Editor = { kind: 'create' } | { kind: 'edit'; row: TaxCategoryRecord } | null
const empty = (): TaxCategoryValues => ({ code: '', name: '', description: null,
  classificationCode: null, classificationSystem: null, isDefault: false, sortOrder: 0 })
const fromRow = (row: TaxCategoryRecord): TaxCategoryValues => ({
  code: row.code, name: row.name, description: row.description,
  classificationCode: row.classificationCode, classificationSystem: row.classificationSystem,
  isDefault: row.isDefault, sortOrder: row.sortOrder
})
const text = (value: string): string | null => value.trim() || null

function EditorForm({ editor, onClose, onSaved }: {
  editor: NonNullable<Editor>
  onClose: () => void
  onSaved: () => void
}): React.JSX.Element {
  const { t } = useTranslation('tax')
  const initial = editor.kind === 'edit' ? editor.row : null
  const [values, setValues] = useState<TaxCategoryValues>(() => initial ? fromRow(initial) : empty())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof TaxCategoryValues>(field: K, value: TaxCategoryValues[K]): void =>
    setValues(old => ({ ...old, [field]: value }))
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (saving) return
    const payload: TaxCategoryValues = {
      ...values, code: values.code.trim().toUpperCase(), name: values.name.trim(),
      description: text(values.description ?? ''),
      classificationCode: text(values.classificationCode ?? ''),
      classificationSystem: text(values.classificationSystem ?? '')
    }
    const valid = initial === null ? isCreateTaxCategoryRequest(payload) :
      isUpdateTaxCategoryRequest({ ...payload, categoryId: initial.id, version: initial.version })
    if (!valid) { setError('errors.invalidPayload'); return }
    setSaving(true); setError(null)
    try {
      if (initial) await taxApi.categories.update({ ...payload, categoryId: initial.id, version: initial.version })
      else await taxApi.categories.create(payload)
      onSaved()
    } catch (caught: unknown) { setError(taxErrorKey(caught)) }
    finally { setSaving(false) }
  }
  return <form onSubmit={(event) => void submit(event)} className="space-y-4 rounded-xl border border-line bg-surface p-5">
    <header className="flex items-center justify-between gap-3">
      <h3 className="font-bold text-content">{t(initial ? 'actions.edit' : 'actions.newCategory')}</h3>
      <button type="button" onClick={onClose} className="rounded-lg border border-line p-2" aria-label={t('actions.close')}><X size={18}/></button>
    </header>
    {error && <p role="alert" className="text-sm text-danger">{t(error)}</p>}
    <div className="grid gap-3 md:grid-cols-2">
      <label><span className={label}>{t('fields.code')}</span><input required maxLength={40} className={input} value={values.code} onChange={e => set('code', e.target.value.toUpperCase())} disabled={saving}/></label>
      <label><span className={label}>{t('fields.name')}</span><input required maxLength={160} className={input} value={values.name} onChange={e => set('name', e.target.value)} disabled={saving}/></label>
      <label><span className={label}>{t('fields.classificationSystem')}</span><input maxLength={120} className={input} value={values.classificationSystem ?? ''} onChange={e => set('classificationSystem', text(e.target.value))} disabled={saving}/></label>
      <label><span className={label}>{t('fields.classificationCode')}</span><input maxLength={120} className={input} value={values.classificationCode ?? ''} onChange={e => set('classificationCode', text(e.target.value))} disabled={saving}/></label>
      <label><span className={label}>{t('fields.sortOrder')}</span><input type="number" min={-100000} max={100000} step={1} className={input} value={values.sortOrder} onChange={e => set('sortOrder', Number(e.target.value))} disabled={saving}/></label>
      <label className="flex items-end gap-2 pb-2"><input type="checkbox" checked={values.isDefault} onChange={e => set('isDefault', e.target.checked)} disabled={saving}/><span className="text-sm text-content">{t('fields.isDefault')}</span></label>
    </div>
    <label className="block"><span className={label}>{t('fields.description')}</span><textarea rows={3} maxLength={4000} className={input} value={values.description ?? ''} onChange={e => set('description', text(e.target.value))} disabled={saving}/></label>
    <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm">{t('actions.cancel')}</button>
      <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><Save size={16}/>{t(saving ? 'actions.saving' : 'actions.save')}</button></div>
  </form>
}

export default function TaxCategoryManager({ identityKey, canManage }: {
  identityKey: string; canManage: boolean
}): React.JSX.Element {
  const { t } = useTranslation('tax')
  const list = useTaxCategories(identityKey)
  const [search, setSearch] = useState('')
  const [editor, setEditor] = useState<Editor>(null)
  const [workingId, setWorkingId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  useEffect(() => {
    const timeout = window.setTimeout(() => list.setQuery(old => old.search === search.trim() ? old :
      { ...old, page: 1, search: search.trim() }), 300)
    return () => window.clearTimeout(timeout)
  }, [search, list.setQuery])
  const status = async (row: TaxCategoryRecord, value: TaxCategoryStatus): Promise<void> => {
    if (!canManage || workingId || !window.confirm(t('messages.confirmation'))) return
    setWorkingId(row.id); setActionError(null); setNotice(null)
    try {
      await taxApi.categories.changeStatus({ categoryId: row.id, version: row.version, status: value })
      list.refresh(); setNotice('messages.statusChanged')
    } catch (caught: unknown) { setActionError(taxErrorKey(caught)) }
    finally { setWorkingId(null) }
  }
  const pages = Math.max(1, Math.ceil(list.total / list.query.pageSize))
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">{t('sections.categories')}</h2>
      {canManage && <button type="button" onClick={() => { setEditor({ kind: 'create' }); setActionError(null) }} className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white"><Plus size={17}/>{t('actions.newCategory')}</button>}</div>
    {editor && <EditorForm key={editor.kind === 'edit' ? `${editor.row.id}:${editor.row.version}` : 'new'} editor={editor}
      onClose={() => setEditor(null)} onSaved={() => { setEditor(null); list.refresh(); setNotice('messages.saved') }}/>} 
    {notice && <p role="status" className="text-sm text-content">{t(notice)}</p>}
    {actionError && <p role="alert" className="text-sm text-danger">{t(actionError)}</p>}
    <div className="flex flex-wrap items-end gap-3">
      <label className="max-w-sm flex-1"><span className={label}>{t('actions.search')}</span><div className="relative"><Search className="absolute start-3 top-3 text-content-muted" size={17}/><input type="search" maxLength={120} className={`${input} ps-10`} value={search} onChange={e => setSearch(e.target.value)}/></div></label>
      <label className="w-44"><span className={label}>{t('fields.status')}</span><select className={input} value={list.query.status ?? 'ALL'} onChange={e => list.setQuery(old => ({ ...old, page: 1, status: e.target.value as TaxCategoryStatus | 'ALL' }))}><option value="ALL">{t('statuses.ALL')}</option>{TAX_CATEGORY_STATUSES.map(s => <option key={s} value={s}>{t(`statuses.${s}`)}</option>)}</select></label>
      <button type="button" onClick={list.refresh} aria-label={t('actions.refresh')} className="rounded-lg border border-line p-3"><RefreshCw size={18}/></button>
    </div>
    <section className="overflow-x-auto rounded-xl border border-line bg-surface" aria-busy={list.loading}>
      {list.loading ? <p className="p-6 text-sm text-content-secondary">{t('table.loading')}</p> : list.error ?
        <p role="alert" className="p-6 text-sm text-danger">{t(list.error)}</p> : list.items.length === 0 ?
        <p className="p-6 text-sm text-content-secondary">{t('table.empty')}</p> :
        <table className="w-full min-w-[750px] text-sm"><thead className="border-b border-line bg-surface-secondary text-content-secondary"><tr>
          <th className="p-3 text-start">{t('fields.code')}</th><th className="p-3 text-start">{t('fields.name')}</th>
          <th className="p-3 text-start">{t('fields.status')}</th><th className="p-3 text-start">{t('fields.isDefault')}</th>
          <th className="p-3 text-start">{t('fields.productCount')}</th><th className="p-3 text-start">{t('table.actions')}</th>
        </tr></thead><tbody className="divide-y divide-line">{list.items.map(row => <tr key={row.id}>
          <td className="p-3"><code>{row.code}</code></td><td className="p-3">{row.name}</td>
          <td className="p-3">{t(`statuses.${row.status}`)}</td><td className="p-3">{row.isDefault ? '✓' : '—'}</td>
          <td className="p-3 tabular-nums">{row.productCount}</td><td className="p-3"><div className="flex flex-wrap gap-2">
          {canManage && !row.isSystemProtected && row.status !== 'ARCHIVED' && <button type="button" onClick={() => setEditor({ kind: 'edit', row })} className="rounded border border-line px-2 py-1 text-xs">{t('actions.edit')}</button>}
          {canManage && !row.isSystemProtected && row.status === 'ACTIVE' && <button type="button" disabled={workingId !== null} onClick={() => void status(row, 'INACTIVE')} className="rounded border border-line px-2 py-1 text-xs">{t('actions.deactivate')}</button>}
          {canManage && !row.isSystemProtected && row.status === 'INACTIVE' && <button type="button" disabled={workingId !== null} onClick={() => void status(row, 'ACTIVE')} className="rounded border border-line px-2 py-1 text-xs">{t('actions.activate')}</button>}
          {canManage && !row.isSystemProtected && row.status === 'INACTIVE' && <button type="button" disabled={workingId !== null} onClick={() => void status(row, 'ARCHIVED')} className="rounded border border-line px-2 py-1 text-xs">{t('actions.archive')}</button>}
          </div></td>
        </tr>)}</tbody></table>}
      <footer className="flex items-center justify-between gap-3 border-t border-line p-3 text-xs text-content-secondary"><span>{t('table.showing', { from: list.total ? (list.query.page - 1)*list.query.pageSize+1 : 0, to: Math.min(list.total, list.query.page*list.query.pageSize), total: list.total })}</span>
        <div className="flex gap-2"><button type="button" disabled={list.query.page<=1 || list.loading} onClick={() => list.setQuery(o=>({...o,page:o.page-1}))} className="rounded border border-line px-3 py-1 disabled:opacity-40">{t('table.previous')}</button>
        <span>{t('table.pageOf',{page:list.query.page,pages})}</span><button type="button" disabled={list.query.page>=pages || list.loading} onClick={() => list.setQuery(o=>({...o,page:o.page+1}))} className="rounded border border-line px-3 py-1 disabled:opacity-40">{t('table.next')}</button></div></footer>
    </section>
  </div>
}
