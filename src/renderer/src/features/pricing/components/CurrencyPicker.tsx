// src/renderer/src/features/pricing/components/CurrencyPicker.tsx
// Controlled, searchable currency picker. Only currency codes cross the API.

import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Check, ChevronDown, ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { CurrencyRecord } from '../../../../../shared/contracts/pricing'
import { pricingApi, useCurrencies, pricingErrorKey } from '../hooks/usePricing'

export interface CurrencyPickerProps {
  value: string | null
  onChange: (currencyCode: string | null) => void
  identityKey: string
  label?: string
  placeholder?: string
  disabled?: boolean
  required?: boolean
  clearable?: boolean
  onlyActive?: boolean
  pageSize?: number
  className?: string
}

export default function CurrencyPicker({
  value,
  onChange,
  identityKey,
  label,
  placeholder,
  disabled = false,
  required = false,
  clearable = true,
  onlyActive = true,
  pageSize = 10,
  className = ''
}: CurrencyPickerProps): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [selected, setSelected] = useState<CurrencyRecord | null>(null)
  const [selectedError, setSelectedError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const labelId = useId()
  const listId = useId()
  const rtl = !i18n.language.startsWith('en')
  const PreviousIcon = rtl ? ChevronRight : ChevronLeft
  const NextIcon = rtl ? ChevronLeft : ChevronRight
  const effectivePageSize = Number.isFinite(pageSize)
    ? Math.max(1, Math.min(100, Math.trunc(pageSize)))
    : 10
  const status = onlyActive ? 'ACTIVE' : 'ALL'

  const list = useCurrencies(
    identityKey,
    { page: 1, pageSize: effectivePageSize, search: '', status },
    open && !disabled
  )

  // Resolve selected values independently of the current search page.
  // Historical/inactive values remain displayable in old documents.
  useEffect(() => {
    let cancelled = false
    setSelected(null)
    setSelectedError(null)
    if (value === null) return () => { cancelled = true }

    void pricingApi.currencies.get({ currencyCode: value }).then((item) => {
      if (!cancelled) setSelected(item)
    }).catch((error: unknown) => {
      if (!cancelled) setSelectedError(pricingErrorKey(error))
    })

    return () => { cancelled = true }
  }, [value, identityKey])

  useEffect(() => {
    list.setQuery((current) => {
      if (current.status === status && current.pageSize === effectivePageSize) {
        return current
      }
      return { ...current, status, pageSize: effectivePageSize, page: 1 }
    })
  }, [status, effectivePageSize, list.setQuery])

  useEffect(() => {
    setOpen(false)
    setSearch('')
    setActiveIndex(0)
    list.setQuery((current) => ({
      ...current, page: 1, search: ''
    }))
  }, [identityKey, list.setQuery])

  useEffect(() => {
    if (!open) return
    const timeout = window.setTimeout(() => {
      const normalized = search.trim()
      list.setQuery((current) => current.search === normalized
        ? current
        : { ...current, page: 1, search: normalized }
      )
    }, 250)
    return () => window.clearTimeout(timeout)
  }, [open, search, list.setQuery])

  useEffect(() => {
    setActiveIndex(0)
  }, [list.items])

  useEffect(() => {
    if (!open) return
    searchRef.current?.focus()

    const closeOutside = (event: PointerEvent): void => {
      if (
        rootRef.current &&
        event.target instanceof Node &&
        !rootRef.current.contains(event.target)
      ) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  const choose = (code: string): void => {
    onChange(code)
    setOpen(false)
    triggerRef.current?.focus()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (!open) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((current) => Math.min(Math.max(0, list.items.length - 1), current + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((current) => Math.max(0, current - 1))
    } else if (event.key === 'Enter' && event.target === searchRef.current) {
      event.preventDefault()
      const row = list.items[activeIndex]
      if (row && (!onlyActive || row.status === 'ACTIVE')) choose(row.code)
    }
  }

  const totalPages = Math.max(1, Math.ceil(list.total / list.query.pageSize))
  const displayName = (currency: CurrencyRecord): string =>
    !i18n.language.startsWith('en') && currency.nativeName
      ? currency.nativeName
      : currency.name

  const displayed = selected
    ? `${selected.code} · ${displayName(selected)}`
    : value ?? placeholder ?? t('fields.currency')

  return (
    <div ref={rootRef} onKeyDown={handleKeyDown} className={`relative min-w-0 ${className}`}>
      <label id={labelId} className="mb-2 block text-xs font-semibold text-content-secondary">
        {label ?? t('fields.currency')}
        {required && <span aria-hidden="true" className="ms-1 text-danger">*</span>}
      </label>

      <div className="flex min-w-0 gap-2">
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          onClick={() => {
            setOpen((current) => !current)
            setSearch('')
            list.setQuery((current) => ({ ...current, page: 1, search: '' }))
          }}
          aria-labelledby={labelId}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3 text-start text-sm text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
        >
          <span className={`truncate ${value === null ? 'text-content-muted' : ''}`}>
            {displayed}
          </span>
          <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-content-secondary" />
        </button>
        {clearable && value !== null && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(null)}
            aria-label={t('actions.clear')}
            title={t('actions.clear')}
            className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line text-content-secondary disabled:opacity-50"
          >
            <X size={17} aria-hidden="true" />
          </button>
        )}
      </div>

      {selectedError && <p role="alert" className="mt-2 text-xs text-danger">{t(selectedError)}</p>}

      {open && (
        <div className="absolute inset-x-0 top-full z-30 mt-2 min-w-[290px] overflow-hidden rounded-2xl border border-line bg-surface shadow-xl">
          <div className="relative border-b border-line p-3">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-6 top-1/2 -translate-y-1/2 text-content-muted" />
            <input
              ref={searchRef}
              type="search"
              maxLength={120}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label={t('actions.search')}
              placeholder={t('actions.search')}
              className="min-h-10 w-full rounded-xl border border-line bg-surface-secondary py-2 pe-3 ps-9 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand"
            />
          </div>

          {list.error ? (
            <div className="space-y-2 p-5 text-center">
              <p role="alert" className="text-xs text-danger">{t(list.error)}</p>
              <button type="button" onClick={list.refresh} className="rounded-lg border border-line px-3 py-2 text-xs">{t('actions.retry')}</button>
            </div>
          ) : list.loading ? (
            <p role="status" className="p-6 text-center text-sm text-content-secondary">{t('table.loading')}</p>
          ) : list.items.length === 0 ? (
            <p className="p-6 text-center text-sm text-content-secondary">{t('messages.noCurrency')}</p>
          ) : (
            <div id={listId} role="listbox" aria-labelledby={labelId} className="max-h-64 overflow-y-auto py-1">
              {list.items.map((row, index) => (
                <button
                  key={row.code}
                  type="button"
                  role="option"
                  aria-selected={value === row.code}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(row.code)}
                  disabled={onlyActive && row.status !== 'ACTIVE'}
                  className={`flex w-full items-center justify-between gap-2 px-4 py-3 text-start text-sm text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40 ${index === activeIndex ? 'bg-surface-secondary' : 'hover:bg-surface-secondary'}`}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{row.code} · {displayName(row)}</span>
                    <span className="mt-1 block truncate text-xs text-content-secondary">{row.symbol ?? row.narrowSymbol ?? ''} {t(`statuses.${row.status}`)}</span>
                  </span>
                  {value === row.code && <Check size={16} aria-hidden="true" className="shrink-0 text-brand" />}
                </button>
              ))}
            </div>
          )}

          <footer className="flex items-center justify-between gap-3 border-t border-line px-3 py-3">
            <span className="text-xs text-content-secondary">{t('table.pageOf', { page: list.query.page, pages: totalPages })}</span>
            <div className="flex gap-2">
              <button type="button" disabled={list.loading || list.query.page <= 1} onClick={() => list.setQuery((q) => ({ ...q, page: q.page - 1 }))} aria-label={t('table.previous')} className="rounded-lg border border-line p-2 disabled:opacity-40"><PreviousIcon size={15} /></button>
              <button type="button" disabled={list.loading || list.query.page >= totalPages} onClick={() => list.setQuery((q) => ({ ...q, page: q.page + 1 }))} aria-label={t('table.next')} className="rounded-lg border border-line p-2 disabled:opacity-40"><NextIcon size={15} /></button>
            </div>
          </footer>
        </div>
      )}
    </div>
  )
}
