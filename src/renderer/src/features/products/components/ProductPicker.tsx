// src/renderer/src/features/products/components/ProductPicker.tsx

import {
  useEffect,
  useId,
  useRef,
  useState
} from 'react'

import type {
  KeyboardEvent
} from 'react'

import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Package,
  Search,
  X
} from 'lucide-react'

import {
  useTranslation
} from 'react-i18next'

import type {
  ProductKind,
  ProductRecord,
  ProductStatus
} from '../../../../../shared/contracts/products'

import {
  useProductsList
} from '../hooks/useProducts'

export interface ProductPickerProps {
  value: ProductRecord | null

  onChange: (
    value: ProductRecord | null
  ) => void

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
  const [searchTerm, setSearchTerm] = useState('')

  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)

  const labelId = useId()
  const listboxId = useId()

  const rtl = !i18n.language.startsWith('en')

  const PreviousIcon =
    rtl ? ChevronRight : ChevronLeft

  const NextIcon =
    rtl ? ChevronLeft : ChevronRight

  const effectivePageSize = Math.max(
    1,
    Math.min(100, Math.floor(pageSize))
  )

  const list = useProductsList(
    identityKey,
    {
      page: 1,
      pageSize: effectivePageSize,
      search: '',
      status,
      kind: kind ?? 'ALL'
    }
  )

  // Keep external filters in sync without replacing
  // the user's current search unnecessarily.

  useEffect(() => {
    list.setQuery((current) => {
      if (
        current.pageSize === effectivePageSize &&
        current.kind === (kind ?? 'ALL') &&
        current.status === status
      ) {
        return current
      }

      return {
        ...current,
        page: 1,
        pageSize: effectivePageSize,
        kind: kind ?? 'ALL',
        status
      }
    })
  }, [
    effectivePageSize,
    kind,
    status,
    list.setQuery
  ])

  // Do not keep an open selection UI when identity
  // changes between users or tenants.

  useEffect(() => {
    setOpen(false)
    setSearchTerm('')

    list.setQuery((current) => ({
      ...current,
      page: 1,
      search: ''
    }))
  }, [
    identityKey,
    list.setQuery
  ])

  // Debounced server-side search.

  useEffect(() => {
    if (!open) {
      return
    }

    const timer = window.setTimeout(() => {
      const normalized = searchTerm.trim()

      list.setQuery((current) => {
        if (current.search === normalized) {
          return current
        }

        return {
          ...current,
          page: 1,
          search: normalized
        }
      })
    }, 300)

    return () => {
      window.clearTimeout(timer)
    }
  }, [
    open,
    searchTerm,
    list.setQuery
  ])

  // Close on outside pointer interaction.

  useEffect(() => {
    if (!open) {
      return
    }

    const handleOutside = (
      event: PointerEvent
    ): void => {
      const root = rootRef.current

      if (
        root &&
        event.target instanceof Node &&
        !root.contains(event.target)
      ) {
        setOpen(false)
      }
    }

    document.addEventListener(
      'pointerdown',
      handleOutside
    )

    return () => {
      document.removeEventListener(
        'pointerdown',
        handleOutside
      )
    }
  }, [open])

  useEffect(() => {
    if (open && !disabled) {
      searchRef.current?.focus()
    }
  }, [open, disabled])

  useEffect(() => {
    if (disabled) {
      setOpen(false)
    }
  }, [disabled])

  const toggleOpen = (): void => {
    if (disabled) {
      return
    }

    if (!open) {
      setSearchTerm('')

      list.setQuery((current) => ({
        ...current,
        page: 1,
        search: ''
      }))

      list.refresh()
    }

    setOpen((current) => !current)
  }

  const selectProduct = (
    product: ProductRecord
  ): void => {
    if (disabled) {
      return
    }

    onChange(product)
    setOpen(false)

    triggerRef.current?.focus()
  }

  const clearSelection = (): void => {
    if (
      disabled ||
      !clearable ||
      value === null
    ) {
      return
    }

    onChange(null)
  }

  const handleKeyDown = (
    event: KeyboardEvent<HTMLDivElement>
  ): void => {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()

      setOpen(false)
      triggerRef.current?.focus()
    }
  }

  const pages = Math.max(
    1,
    Math.ceil(
      list.total /
      Math.max(1, list.query.pageSize)
    )
  )

  const selectedLabel =
    value === null
      ? placeholder ?? t('picker.placeholder')
      : value.name

  return (
    <div
      ref={rootRef}
      onKeyDown={handleKeyDown}
      className={`relative min-w-0 ${className}`}
    >
      <label
        id={labelId}
        className="mb-2 block text-xs font-semibold text-content-secondary"
      >
        {label ?? t('picker.label')}

        {required && (
          <span
            className="ms-1 text-danger"
            aria-hidden="true"
          >
            *
          </span>
        )}
      </label>

      <div className="flex min-w-0 items-stretch gap-2">
        <button
          ref={triggerRef}
          type="button"
          aria-labelledby={labelId}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={
            open ? listboxId : undefined
          }
          disabled={disabled}
          onClick={toggleOpen}
          className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3 text-start text-sm text-content transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Package
              size={18}
              className="shrink-0 text-content-secondary"
              aria-hidden="true"
            />

            <span className="min-w-0">
              <span
                className={`block truncate ${
                  value === null
                    ? 'text-content-muted'
                    : 'font-medium text-content'
                }`}
              >
                {selectedLabel}
              </span>

              {value !== null && (
                <span
                  dir="ltr"
                  className="mt-1 block truncate text-start text-xs text-content-secondary"
                >
                  {value.code}
                </span>
              )}
            </span>
          </span>

          <ChevronDown
            size={16}
            className={`shrink-0 text-content-secondary transition-transform ${
              open ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {clearable && value !== null && (
          <button
            type="button"
            disabled={disabled}
            onClick={clearSelection}
            aria-label={t('picker.clearSelection')}
            title={t('picker.clearSelection')}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-content-secondary transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
          >
            <X
              size={17}
              aria-hidden="true"
            />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute inset-x-0 top-full z-30 mt-2 min-w-[280px] overflow-hidden rounded-2xl border border-line bg-surface shadow-xl">
          <div className="border-b border-line p-3">
            <div className="relative">
              <Search
                size={17}
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-muted"
                aria-hidden="true"
              />

              <input
                ref={searchRef}
                type="search"
                value={searchTerm}
                maxLength={100}
                aria-label={t('picker.search')}
                placeholder={t('filters.searchPlaceholder')}
                onChange={(event) =>
                  setSearchTerm(event.target.value)
                }
                className="min-h-11 w-full rounded-xl border border-line bg-surface-secondary py-2 pe-3 ps-10 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand"
              />
            </div>
          </div>

          {list.error !== null ? (
            <div
              role="alert"
              className="flex flex-col items-center gap-3 px-4 py-8 text-center"
            >
              <p className="text-xs leading-6 text-danger">
                {t(list.error, {
                  defaultValue: t('errors.unknown')
                })}
              </p>

              <button
                type="button"
                onClick={list.refresh}
                className="rounded-lg border border-line px-3 py-2 text-xs font-medium text-content"
              >
                {t('actions.retry')}
              </button>
            </div>
          ) : list.loading ? (
            <div
              role="status"
              className="px-4 py-8 text-center text-xs text-content-secondary"
            >
              <div
                aria-hidden="true"
                className="mx-auto mb-3 size-6 animate-spin rounded-full border-2 border-line border-t-brand"
              />

              {t('picker.loading')}
            </div>
          ) : list.items.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs leading-6 text-content-secondary">
              {t('picker.empty')}
            </p>
          ) : (
            <ul
              id={listboxId}
              role="listbox"
              aria-labelledby={labelId}
              className="max-h-72 overflow-y-auto py-1"
            >
              {list.items.map((product) => {
                const selected =
                  value?.id === product.id

                return (
                  <li key={product.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() =>
                        selectProduct(product)
                      }
                      className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-start transition-colors focus-visible:outline-2 focus-visible:outline-brand ${
                        selected
                          ? 'bg-brand-soft'
                          : 'hover:bg-surface-secondary'
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-content">
                          {product.name}
                        </span>

                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-content-secondary">
                          <code dir="ltr">
                            {product.code}
                          </code>

                          <span>
                            {t(`kinds.${product.kind}`)}
                          </span>
                        </span>
                      </span>

                      {selected && (
                        <Check
                          size={17}
                          className="shrink-0 text-brand"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          {!list.error && (
            <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-3">
              <span className="text-xs tabular-nums text-content-secondary">
                {t('table.pageOf', {
                  page: list.query.page,
                  pages
                })}
              </span>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={
                    list.loading ||
                    list.query.page <= 1
                  }
                  aria-label={t('table.previous')}
                  title={t('table.previous')}
                  onClick={() =>
                    list.setQuery((current) => ({
                      ...current,
                      page: current.page - 1
                    }))
                  }
                  className="inline-flex size-9 items-center justify-center rounded-lg border border-line text-content-secondary hover:bg-surface-secondary disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <PreviousIcon
                    size={16}
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  disabled={
                    list.loading ||
                    list.query.page >= pages
                  }
                  aria-label={t('table.next')}
                  title={t('table.next')}
                  onClick={() =>
                    list.setQuery((current) => ({
                      ...current,
                      page: current.page + 1
                    }))
                  }
                  className="inline-flex size-9 items-center justify-center rounded-lg border border-line text-content-secondary hover:bg-surface-secondary disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <NextIcon
                    size={16}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}