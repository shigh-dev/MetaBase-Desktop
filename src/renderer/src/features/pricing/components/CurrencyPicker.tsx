// src/renderer/src/features/pricing/components/CurrencyPicker.tsx

import { useEffect, useId, useRef, useState } from 'react'

import { Check, ChevronDown, ChevronLeft, ChevronRight, RefreshCw, Search, X } from 'lucide-react'

import { useTranslation } from 'react-i18next'

import type { CurrencyRecord } from '../../../../../shared/contracts/pricing'

import {
  currencyDisplayName,
  currencyLanguage
} from '../../../../../shared/contracts/currency-reference'

import { pricingApi, pricingErrorKey, useCurrencies } from '../hooks/usePricing'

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

interface SelectedCurrency {
  readonly key: string
  readonly row: CurrencyRecord | null
  readonly error: string | null
}

const buttonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line px-3 text-xs font-medium text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'

function CurrencyPickerContent({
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

  const language = currencyLanguage(i18n.language)

  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const [selected, setSelected] = useState<SelectedCurrency | null>(null)

  const [selectedRevision, setSelectedRevision] = useState(0)

  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const labelId = useId()
  const valueId = useId()
  const popupId = useId()

  const status = onlyActive ? 'ACTIVE' : 'ALL'

  const size = Number.isFinite(pageSize) ? Math.max(1, Math.min(100, Math.trunc(pageSize))) : 10

  const list = useCurrencies(
    identityKey,
    {
      page: 1,
      pageSize: size,
      search: '',
      status
    },
    open && !disabled
  )

  const selectedKey = JSON.stringify([identityKey, value, selectedRevision])

  const selectedKeyRef = useRef(selectedKey)
  selectedKeyRef.current = selectedKey

  useEffect(() => {
    if (value === null) {
      setSelected(null)
      return
    }

    let cancelled = false

    const current = (): boolean => !cancelled && selectedKeyRef.current === selectedKey

    void pricingApi.currencies
      .get({
        currencyCode: value
      })
      .then((row) => {
        if (!current()) return

        setSelected({
          key: selectedKey,
          row,
          error: row === null ? 'errors.notFound' : null
        })
      })
      .catch((caught: unknown) => {
        if (!current()) return

        setSelected({
          key: selectedKey,
          row: null,
          error: pricingErrorKey(caught)
        })
      })

    return () => {
      cancelled = true
    }
  }, [value, selectedKey])

  useEffect(() => {
    list.setQuery((previous) =>
      previous.status === status && previous.pageSize === size
        ? previous
        : {
            ...previous,
            status,
            pageSize: size,
            page: 1
          }
    )
  }, [status, size, list.setQuery])

  useEffect(() => {
    if (!open || disabled) return

    const timer = window.setTimeout(() => {
      const text = search.trim()

      list.setQuery((previous) =>
        previous.search === text
          ? previous
          : {
              ...previous,
              search: text,
              page: 1
            }
      )
    }, 250)

    return () => {
      window.clearTimeout(timer)
    }
  }, [open, disabled, search, list.setQuery])

  useEffect(() => {
    if (!open) return

    searchRef.current?.focus()

    function outside(event: PointerEvent): void {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setOpen(false)
      }
    }

    document.addEventListener('pointerdown', outside)

    return () => {
      document.removeEventListener('pointerdown', outside)
    }
  }, [open])

  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  const selectedState = selected?.key === selectedKey ? selected : null

  const selectedRow = selectedState?.row ?? null

  const displayed = selectedRow
    ? `${selectedRow.code} · ${currencyDisplayName(selectedRow, language)}`
    : (value ?? placeholder ?? t('actions.select'))

  const selectedError =
    selectedState?.error ??
    (onlyActive && selectedRow && selectedRow.status !== 'ACTIVE' ? 'errors.currencyInvalid' : null)

  const changingSearch = (list.query.search ?? '') !== search.trim()

  const blocked =
    disabled ||
    list.loading ||
    list.refreshing ||
    changingSearch ||
    list.query.status !== status ||
    Boolean(list.error)

  const rows = list.items.filter((row) => !onlyActive || row.status === 'ACTIVE')

  const pages = Math.max(1, Math.ceil(list.total / list.query.pageSize))

  const Previous = language === 'en' ? ChevronLeft : ChevronRight

  const Next = language === 'en' ? ChevronRight : ChevronLeft

  function close(): void {
    setOpen(false)
    triggerRef.current?.focus()
  }

  function choose(row: CurrencyRecord): void {
    if (
      blocked ||
      !open ||
      (onlyActive && row.status !== 'ACTIVE') ||
      !rows.some((item) => item.code === row.code)
    )
      return

    onChange(row.code)
    close()
  }

  function toggle(): void {
    if (disabled) return

    if (open) {
      close()
      return
    }

    setSearch('')

    list.setQuery({
      page: 1,
      pageSize: size,
      search: '',
      status
    })

    setOpen(true)
  }

  return (
    <div
      ref={rootRef}
      className={`relative min-w-0 ${className}`}
      onBlur={(event) => {
        if (
          event.relatedTarget instanceof Node &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setOpen(false)
        }
      }}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          close()
        }

        if (open && event.key === 'Enter' && event.target === searchRef.current) {
          event.preventDefault()

          if (!blocked && rows.length === 1) {
            choose(rows[0])
          }
        }
      }}
    >
      <span id={labelId} className="mb-2 block text-xs font-semibold text-content-secondary">
        {label ?? t('fields.currency')}
        {required && <span className="ms-1 text-danger">*</span>}
      </span>

      <div className="flex min-w-0 gap-2">
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          onClick={toggle}
          aria-labelledby={`${labelId} ${valueId}`}
          aria-expanded={open && !disabled}
          aria-controls={open && !disabled ? popupId : undefined}
          className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3 text-start text-sm text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
        >
          <span id={valueId} className={`truncate ${value === null ? 'text-content-muted' : ''}`}>
            {displayed}
          </span>

          <ChevronDown
            size={16}
            className={`shrink-0 text-content-secondary ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {clearable && value !== null && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              onChange(null)
              close()
            }}
            aria-label={t('actions.clear')}
            title={t('actions.clear')}
            className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line text-content-secondary hover:bg-surface-secondary disabled:opacity-50"
          >
            <X size={17} aria-hidden="true" />
          </button>
        )}
      </div>

      {selectedError && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <p role="alert" className="text-xs text-danger">
            {t(selectedError)}
          </p>

          {!selectedRow && (
            <button
              type="button"
              disabled={disabled}
              className={buttonClass}
              onClick={() => setSelectedRevision((previous) => previous + 1)}
            >
              {t('actions.retry')}
            </button>
          )}
        </div>
      )}

      {open && !disabled && (
        <section
          id={popupId}
          aria-labelledby={labelId}
          aria-busy={list.loading || list.refreshing || changingSearch}
          className="absolute inset-x-0 top-full z-40 mt-2 min-w-[260px] overflow-hidden rounded-2xl border border-line bg-surface shadow-xl"
        >
          <div className="relative border-b border-line p-3">
            <Search
              size={16}
              className="pointer-events-none absolute start-6 top-1/2 -translate-y-1/2 text-content-muted"
              aria-hidden="true"
            />

            <input
              ref={searchRef}
              type="search"
              maxLength={120}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('actions.search')}
              aria-label={t('actions.search')}
              className="min-h-10 w-full rounded-xl border border-line bg-surface-secondary py-2 pe-3 ps-9 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand"
            />
          </div>

          {list.error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-3"
            >
              <p className="text-xs text-danger">{t(list.error)}</p>

              <button type="button" className={buttonClass} onClick={list.refresh}>
                <RefreshCw size={14} aria-hidden="true" />
                {t('actions.retry')}
              </button>
            </div>
          )}

          <div className="max-h-64 min-h-28 space-y-1 overflow-y-auto p-2">
            {rows.map((row) => (
              <button
                key={row.code}
                type="button"
                disabled={blocked}
                aria-pressed={value === row.code}
                onClick={() => choose(row)}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-3 text-start text-sm focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60 ${
                  value === row.code
                    ? 'bg-brand-soft text-brand'
                    : 'text-content hover:bg-surface-secondary'
                }`}
              >
                <span className="min-w-0">
                  <bdi className="text-xs font-bold">{row.code}</bdi>

                  <span className="ms-2 font-medium">{currencyDisplayName(row, language)}</span>

                  {row.status !== 'ACTIVE' && (
                    <span className="mt-1 block text-xs text-content-secondary">
                      {t(`statuses.${row.status}`)}
                    </span>
                  )}
                </span>

                {value === row.code && <Check size={16} className="shrink-0" aria-hidden="true" />}
              </button>
            ))}

            {(list.loading || changingSearch) && rows.length === 0 && (
              <p role="status" className="p-5 text-center text-xs text-content-secondary">
                {t('table.loading')}
              </p>
            )}

            {!list.loading && !changingSearch && !list.error && rows.length === 0 && (
              <p className="p-5 text-center text-xs text-content-secondary">{t('table.empty')}</p>
            )}
          </div>

          <footer className="flex items-center justify-between gap-2 border-t border-line p-3">
            <span className="text-xs text-content-secondary">
              {list.query.page} / {pages}
            </span>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={blocked || list.query.page <= 1}
                aria-label={t('table.previous')}
                onClick={() =>
                  list.setQuery((query) => ({
                    ...query,
                    page: query.page - 1
                  }))
                }
                className={buttonClass}
              >
                <Previous size={15} aria-hidden="true" />
              </button>

              <button
                type="button"
                disabled={blocked || list.query.page >= pages}
                aria-label={t('table.next')}
                onClick={() =>
                  list.setQuery((query) => ({
                    ...query,
                    page: query.page + 1
                  }))
                }
                className={buttonClass}
              >
                <Next size={15} aria-hidden="true" />
              </button>
            </div>
          </footer>
        </section>
      )}
    </div>
  )
}

export default function CurrencyPicker(props: CurrencyPickerProps): React.JSX.Element {
  return <CurrencyPickerContent key={props.identityKey} {...props} />
}
