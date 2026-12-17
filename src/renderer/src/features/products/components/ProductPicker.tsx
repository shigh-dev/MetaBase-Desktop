// src/renderer/src/features/products/components/ProductPicker.tsx

import { useEffect, useId, useRef, useState } from 'react'

import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  X
} from 'lucide-react'

import { useTranslation } from 'react-i18next'

import type {
  ProductKind,
  ProductRecord,
  ProductStatus
} from '../../../../../shared/contracts/products'

import { useProductsList } from '../hooks/useProducts'
import { productUnitLabel } from '../product-presentation'

export interface ProductPickerProps {
  value: ProductRecord | null
  onChange: (value: ProductRecord | null) => void
  identityKey: string
  label?: string
  placeholder?: string
  kind?: ProductKind
  status?: ProductStatus | 'ALL'
  pageSize?: number
  disabled?: boolean
  required?: boolean
  clearable?: boolean
  className?: string
}

const iconButton =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-app-sm border border-line text-content-secondary hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'

export default function ProductPicker({
  value,
  onChange,
  identityKey,
  label,
  placeholder,
  kind,
  status = 'ACTIVE',
  pageSize = 10,
  disabled = false,
  required = false,
  clearable = true,
  className = ''
}: ProductPickerProps): React.JSX.Element {
  const { t, i18n } = useTranslation('products')

  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)

  const id = useId()

  const size = Number.isFinite(pageSize)
    ? Math.max(1, Math.min(100, Math.floor(pageSize)))
    : 10

  const list = useProductsList(identityKey, {
    page: 1,
    pageSize: size,
    status,
    kind: kind ?? 'ALL',
    search: ''
  })

  const { setQuery, refresh } = list

  const pages = Math.max(
    1,
    Math.ceil(list.total / size)
  )

  const rtl = !i18n.language.startsWith('en')
  const Previous = rtl ? ChevronRight : ChevronLeft
  const Next = rtl ? ChevronLeft : ChevronRight

  const pendingSearch =
    (list.query.search ?? '') !== search.trim() ||
    list.query.status !== status ||
    list.query.kind !== (kind ?? 'ALL') ||
    list.query.pageSize !== size

  const busy = list.loading || pendingSearch

  useEffect(() => {
    setOpen(false)
    setSearch('')

    setQuery({
      page: 1,
      pageSize: size,
      status,
      kind: kind ?? 'ALL',
      search: ''
    })
  }, [identityKey, setQuery, size, status, kind])

  useEffect(() => {
    if (!open) return

    const timer = window.setTimeout(() => {
      setQuery((current) =>
        (current.search ?? '') === search.trim()
          ? current
          : {
              ...current,
              page: 1,
              search: search.trim()
            }
      )
    }, 250)

    return () => window.clearTimeout(timer)
  }, [open, search, setQuery])

  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  useEffect(() => {
    if (!open || disabled) return

    searchInput.current?.focus()

    const outside = (event: PointerEvent): void => {
      if (
        event.target instanceof Node &&
        !root.current?.contains(event.target)
      ) {
        setOpen(false)
      }
    }

    document.addEventListener('pointerdown', outside)

    return () => {
      document.removeEventListener('pointerdown', outside)
    }
  }, [open, disabled])

  function close(): void {
    setOpen(false)
    trigger.current?.focus()
  }

  function select(product: ProductRecord): void {
    if (disabled || busy) return

    onChange(product)
    close()
  }

  function toggle(): void {
    if (disabled) return

    if (open) {
      close()
      return
    }

    setSearch('')

    setQuery({
      page: 1,
      pageSize: size,
      status,
      kind: kind ?? 'ALL',
      search: ''
    })

    refresh()
    setOpen(true)
  }

  return (
    <div
      ref={root}
      className={`relative min-w-0 ${className}`}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          close()
        }
      }}
    >
      <label
        htmlFor={`${id}-trigger`}
        className="mb-2 block text-xs font-semibold text-content-secondary"
      >
        {label ?? t('picker.label')}

        {required && (
          <span className="ms-1 text-danger">*</span>
        )}
      </label>

      <div className="flex min-w-0 items-center gap-2">
        <button
          ref={trigger}
          id={`${id}-trigger`}
          type="button"
          disabled={disabled}
          aria-expanded={open}
          aria-controls={open ? `${id}-options` : undefined}
          onClick={toggle}
          className="flex min-h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-app-md border border-line bg-surface px-3 py-2 text-start text-sm focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
        >
          <span className="min-w-0">
            <span className={`block truncate ${
              value
                ? 'font-medium text-content'
                : 'text-content-muted'
            }`}>
              {value?.name ?? placeholder ?? t('picker.placeholder')}
            </span>

            {value && (
              <span className="mt-1 block truncate text-xs text-content-secondary">
                <bdi>{value.code}</bdi>
                {' · '}
                {productUnitLabel(value, i18n.language)}
              </span>
            )}
          </span>

          <ChevronDown
            size={16}
            className="shrink-0 text-content-secondary"
            aria-hidden="true"
          />
        </button>

        {clearable && value && (
          <button
            type="button"
            className={iconButton}
            disabled={disabled}
            aria-label={t('picker.clearSelection')}
            title={t('picker.clearSelection')}
            onClick={() => {
              onChange(null)
              close()
            }}
          >
            <X size={16} />
          </button>
        )}
      </div>

      {open && !disabled && (
        <div
          id={`${id}-options`}
          className="absolute inset-x-0 top-full z-30 mt-2 min-w-64 overflow-hidden rounded-app-md border border-line bg-surface shadow-xl"
        >
          <div className="relative border-b border-line p-3">
            <Search
              size={16}
              className="pointer-events-none absolute start-6 top-1/2 -translate-y-1/2 text-content-muted"
              aria-hidden="true"
            />

            <input
              ref={searchInput}
              type="search"
              value={search}
              maxLength={100}
              aria-label={t('picker.search')}
              placeholder={`${t('fields.name')} / ${t('fields.code')}`}
              onChange={(event) => setSearch(event.target.value)}
              className="min-h-10 w-full rounded-app-sm border border-line bg-surface-secondary ps-9 pe-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand"
            />
          </div>

          {busy ? (
            <p
              role="status"
              className="p-4 text-center text-xs text-content-secondary"
            >
              {t('picker.loading')}
            </p>
          ) : list.error ? (
            <div
              role="alert"
              className="space-y-2 p-4 text-center text-xs text-danger"
            >
              <p>
                {t(list.error, {
                  defaultValue: t('errors.unknown')
                })}
              </p>

              <button
                type="button"
                onClick={refresh}
                className="rounded-app-sm border border-line px-3 py-2 text-content"
              >
                {t('actions.retry')}
              </button>
            </div>
          ) : list.items.length === 0 ? (
            <p className="p-4 text-center text-xs text-content-secondary">
              {t('picker.empty')}
            </p>
          ) : (
            <ul
              className="max-h-72 divide-y divide-line overflow-y-auto"
              aria-label={t('picker.label')}
            >
              {list.items.map((product) => (
                <li key={product.id}>
                  <button
                    type="button"
                    aria-pressed={value?.id === product.id}
                    onClick={() => select(product)}
                    className="flex w-full items-center justify-between gap-3 px-3 py-3 text-start hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-content">
                        {product.name}
                      </span>

                      <span className="mt-1 block truncate text-xs text-content-secondary">
                        <bdi>{product.code}</bdi>
                        {' · '}
                        {productUnitLabel(
                          product,
                          i18n.language
                        )}
                      </span>
                    </span>

                    {value?.id === product.id && (
                      <Check
                        size={16}
                        className="shrink-0 text-brand"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {!busy && !list.error && (
            <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2">
              <span className="text-xs text-content-secondary">
                {t('table.pageOf', {
                  page: list.query.page,
                  pages
                })}
              </span>

              <div className="flex gap-2">
                <button
                  type="button"
                  className={iconButton}
                  disabled={list.query.page <= 1}
                  aria-label={t('table.previous')}
                  onClick={() =>
                    setQuery((current) => ({
                      ...current,
                      page: current.page - 1
                    }))
                  }
                >
                  <Previous size={15} />
                </button>

                <button
                  type="button"
                  className={iconButton}
                  disabled={list.query.page >= pages}
                  aria-label={t('table.next')}
                  onClick={() =>
                    setQuery((current) => ({
                      ...current,
                      page: current.page + 1
                    }))
                  }
                >
                  <Next size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}