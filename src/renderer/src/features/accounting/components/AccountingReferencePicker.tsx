// src/renderer/src/features/accounting/components/AccountingReferencePicker.tsx
import { useEffect, useId, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ACCOUNTING_ACCOUNT_METHODS } from '../../../../../shared/contracts/accounting/ledger-accounts'
import type { LedgerAccountListResult } from '../../../../../shared/contracts/accounting/ledger-accounts'
import { ACCOUNTING_PERIOD_METHODS } from '../../../../../shared/contracts/accounting/accounting-periods'
import type { AccountingPeriodListResult } from '../../../../../shared/contracts/accounting/accounting-periods'

interface ReferenceItem {
  readonly id: string
  readonly label: string
  readonly detail: string
}

export interface AccountingReferencePickerProps {
  readonly legalEntityId: string
  readonly kind: 'account' | 'period'
  readonly label: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly canBrowse: boolean
  readonly disabled?: boolean
}

const inputClass = 'w-full min-w-0 rounded-app-md border border-line bg-surface px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand'
const itemClass = 'w-full rounded-md px-3 py-2 text-start text-sm hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand'
const PAGE_SIZE = 40

/** Browse only the requested page. Searching is local to that page; no unbounded ledger fetch. */
export default function AccountingReferencePicker({
  legalEntityId, kind, label, value, onChange, canBrowse, disabled = false
}: AccountingReferencePickerProps): React.JSX.Element {
  const { t } = useTranslation('accounting')
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(1)
  const [items, setItems] = useState<readonly ReferenceItem[]>([])
  const [total, setTotal] = useState(0)
  const [query, setQuery] = useState('')
  const [selectedLabel, setSelectedLabel] = useState('')
  const [highlight, setHighlight] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    setOpen(false)
    setPage(1)
    setItems([])
    setTotal(0)
    setQuery('')
    setSelectedLabel('')
  }, [kind, legalEntityId])

  useEffect(() => {
    if (!open || !canBrowse || disabled) return
    let active = true
    setBusy(true)
    setError(false)
    setItems([])
    const request = kind === 'account'
      ? window.api.rpc.invoke<LedgerAccountListResult>(ACCOUNTING_ACCOUNT_METHODS.LIST,
          { legalEntityId, page, pageSize: PAGE_SIZE, status: 'ACTIVE' })
          .then(result => ({
            items: result.items.filter(item => item.isPostable).map(item => ({
              id: item.id, label: `${item.code} · ${item.name}`,
              detail: item.type
            })),
            total: result.total
          }))
      : window.api.rpc.invoke<AccountingPeriodListResult>(ACCOUNTING_PERIOD_METHODS.LIST,
          { legalEntityId, page, pageSize: PAGE_SIZE })
          .then(result => ({
            items: result.items.map(item => ({
              id: item.id, label: `${item.periodCode} · ${item.name}`,
              detail: item.status
            })),
            total: result.total
          }))
    void request.then(result => {
      if (!active) return
      setItems(result.items)
      setTotal(result.total)
      setHighlight(0)
    }).catch(() => {
      if (active) setError(true)
    }).finally(() => {
      if (active) setBusy(false)
    })
    return () => { active = false }
  }, [open, canBrowse, disabled, legalEntityId, kind, page])

  if (!canBrowse) {
    return <label className="block text-sm">{label}
      <input className={inputClass} required disabled={disabled} value={value}
        onChange={event => onChange(event.target.value.trim())}
        placeholder={t('referenceManualId')} autoComplete="off" />
      <span className="mt-1 block text-xs text-content-secondary">{t('referenceBrowseUnavailable')}</span>
    </label>
  }

  const matches = items.filter(item =>
    `${item.label} ${item.detail}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
  const select = (item: ReferenceItem): void => {
    onChange(item.id)
    setSelectedLabel(item.label)
    setQuery('')
    setOpen(false)
  }
  const keyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') { setOpen(false); return }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      setHighlight(i => Math.min(i + 1, Math.max(0, matches.length - 1)))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlight(i => Math.max(0, i - 1))
    } else if (event.key === 'Enter' && open && matches[highlight]) {
      event.preventDefault()
      select(matches[highlight])
    }
  }
  return <div className="relative space-y-1 text-sm" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false)
  }}>
    <label htmlFor={listId} className="block">{label}</label>
    <div className="flex items-center gap-1">
      <Search size={16} className="shrink-0 text-content-secondary" aria-hidden="true" />
      <input id={listId} className={inputClass} required disabled={disabled}
        role="combobox" aria-autocomplete="list" aria-expanded={open}
        aria-controls={`${listId}-results`} autoComplete="off"
        placeholder={t('referenceSearch')}
        value={open ? query : selectedLabel || value}
        onFocus={() => setOpen(true)}
        onChange={event => { setQuery(event.target.value); setHighlight(0); onChange(''); setSelectedLabel(''); setOpen(true) }}
        onKeyDown={keyDown} />
      <button type="button" disabled={disabled} aria-label={t('referenceSelect')}
        className="rounded-app-sm border border-line p-2 disabled:opacity-50"
        onClick={() => setOpen(current => !current)}><ChevronDown size={16} aria-hidden="true" /></button>
    </div>
    {open && <div id={`${listId}-results`} className="relative z-10 max-h-64 overflow-auto rounded-app-md border border-line bg-surface p-2 shadow-md">
      {busy && <p role="status" className="p-2 text-content-secondary">{t('loadingLedger')}</p>}
      {error && <p role="alert" className="p-2 text-danger">{t('referenceLoadFailed')}</p>}
      {!busy && !error && <>
        <div role="listbox" aria-label={label} className="space-y-1">
          {matches.map((item, index) => <button key={item.id} type="button"
            role="option" aria-selected={highlight === index}
            className={`${itemClass} ${highlight === index ? 'bg-surface-secondary' : ''}`}
            onMouseDown={event => event.preventDefault()}
            onClick={() => select(item)}>
            <span className="block font-medium">{item.label}</span>
            <span className="block text-xs text-content-secondary">{item.detail}</span>
          </button>)}
        </div>
        {matches.length === 0 && <p className="p-2 text-content-secondary">{t('empty')}</p>}
        {total > PAGE_SIZE && <nav className="flex items-center justify-between gap-2 border-t border-line pt-2" aria-label={t('pagination')}>
          <button type="button" className="rounded-md p-2 disabled:opacity-40"
            disabled={page === 1} onClick={() => { setPage(n => Math.max(1, n - 1)); setQuery('') }}
            aria-label={t('previous')}><ChevronRight size={15} aria-hidden="true" /></button>
          <span>{t('page')} {page} / {Math.ceil(total / PAGE_SIZE)}</span>
          <button type="button" className="rounded-md p-2 disabled:opacity-40"
            disabled={page * PAGE_SIZE >= total} onClick={() => { setPage(n => n + 1); setQuery('') }}
            aria-label={t('next')}><ChevronLeft size={15} aria-hidden="true" /></button>
        </nav>}
        <p className="mt-1 text-xs text-content-secondary">{t('referenceSearchPageOnly')}</p>
      </>}
    </div>}
  </div>
}
