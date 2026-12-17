// src/renderer/src/features/products/components/ProductCategoryPicker.tsx

import { useEffect, useId, useState } from 'react'
import { ChevronDown, Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ProductReference } from '../../../../../shared/contracts/products'
import { isProductId } from '../../../../../shared/contracts/products'
import { catalogApi, catalogErrorKey } from '../../catalog/hooks/useCatalog'
import { ensureCatalogTranslations } from '../../catalog/routes'

ensureCatalogTranslations()

interface Props {
  identityKey: string
  value: ProductReference | null
  label: string
  emptyLabel: string
  disabled?: boolean
  onChange: (value: ProductReference | null) => void
}

const pageSize = 25

export default function ProductCategoryPicker({ identityKey, value, label, emptyLabel, disabled = false, onChange }: Props): React.JSX.Element {
  const { t } = useTranslation('products')
  const { t: catalogT } = useTranslation('catalog')
  const id = useId()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [snapshot, setSnapshot] = useState<{ key: string; items: ProductReference[]; total: number; error: string | null } | null>(null)
  const key = JSON.stringify([identityKey, search.trim(), page, revision])
  const current = snapshot?.key === key ? snapshot : null

  useEffect(() => {
    if (!open || disabled) return
    let active = true
    const timer = window.setTimeout(() => {
      void catalogApi.categories.list({ page, pageSize, search: search.trim(), status: 'ACTIVE' }).then(result => {
        if (!active) return
        if (!result || result.page !== page || result.pageSize !== pageSize || !Number.isSafeInteger(result.total) || result.total < 0 || !Array.isArray(result.items) || result.items.some(row => !isProductId(row.id) || row.tenantId !== identityKey.split(':')[0] || row.status !== 'ACTIVE' || typeof row.name !== 'string' || typeof row.code !== 'string')) {
          setSnapshot({ key, items: [], total: 0, error: 'products:errors.invalidResponse' })
          return
        }
        setSnapshot({ key, items: result.items.map(({ id, name, code }) => ({ id, name, code })), total: result.total, error: null })
      }).catch((error: unknown) => {
        if (active) setSnapshot({ key, items: [], total: 0, error: catalogErrorKey(error) })
      })
    }, search.trim() ? 250 : 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [open, disabled, key, page, search, identityKey])

  function close(): void {
    setOpen(false)
    setSearch('')
    setPage(1)
  }

  function choose(item: ProductReference | null): void {
    onChange(item)
    close()
  }

  return <div className="relative min-w-0" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close() }}
    onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); close() } }}>
    <label htmlFor={id} className="mb-2 block text-xs font-semibold text-content-secondary">{label}</label>
    <div className="flex items-center rounded-app-md border border-line bg-field focus-within:outline-2 focus-within:outline-brand">
      <Search size={16} className="ms-3 shrink-0 text-content-muted" aria-hidden="true" />
      <input id={id} type="search" autoComplete="off" maxLength={100} disabled={disabled} aria-expanded={open && !disabled} aria-controls={`${id}-options`}
        value={open ? search : value?.name ?? ''} placeholder={open ? t('simpleForm.categorySearch') : emptyLabel}
        onFocus={() => { setOpen(true); setRevision(v => v + 1) }} onClick={() => { if (!open) { setOpen(true); setRevision(v => v + 1) } }}
        onKeyDown={event => { if (open && event.key === 'Enter') event.preventDefault() }}
        onChange={event => { setSearch(event.target.value); setPage(1); setOpen(true) }}
        className="min-h-10 min-w-0 flex-1 bg-transparent px-2 text-sm text-content outline-none disabled:opacity-50" />
      {value && <button type="button" disabled={disabled} title={t('actions.clear')} aria-label={t('actions.clear')} className="p-2 text-content-muted hover:text-content" onClick={() => choose(null)}><X size={16}/></button>}
      <button type="button" disabled={disabled} aria-label={label} aria-expanded={open && !disabled} className="p-2 text-content-muted" onClick={() => { if (open) close(); else { setOpen(true); setRevision(v => v + 1); document.getElementById(id)?.focus() } }}><ChevronDown size={16}/></button>
    </div>
    {open && !disabled && <div id={`${id}-options`} className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-auto rounded-app-md border border-line bg-surface p-1 shadow-lg">
      <button type="button" className="w-full rounded-app-sm px-3 py-2 text-start text-sm text-content-secondary hover:bg-surface-hover" onClick={() => choose(null)}>{emptyLabel}</button>
      {!current ? <p role="status" className="px-3 py-2 text-xs text-content-muted">{t('table.loading')}</p> : current.error ?
        <div role="alert" className="space-y-2 p-3 text-xs text-danger"><p>{current.error === 'products:errors.invalidResponse' ? t('errors.invalidResponse') : catalogT(current.error)}</p><button type="button" onClick={() => setRevision(v => v + 1)} className="underline">{t('actions.retry')}</button></div> : <>
          {current.items.length === 0 && <p className="p-3 text-xs text-content-muted">{t('simpleForm.noCategories')}</p>}
          {current.items.map(item => <button key={item.id} type="button" aria-pressed={value?.id === item.id} onClick={() => choose(item)} className={`block w-full rounded-app-sm px-3 py-2 text-start text-sm hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-brand ${value?.id === item.id ? 'bg-brand-soft text-brand' : 'text-content'}`}>
            <span className="block break-words">{item.name}</span><bdi className="text-xs text-content-muted">{item.code}</bdi>
          </button>)}
          {(page > 1 || page * pageSize < current.total) && <div className="flex justify-between border-t border-line p-2 text-xs">
            <button type="button" disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="disabled:opacity-40">{t('table.previous')}</button>
            <button type="button" disabled={page * pageSize >= current.total} onClick={() => setPage(p => p + 1)} className="disabled:opacity-40">{t('table.next')}</button>
          </div>}
        </>}
    </div>}
  </div>
}
