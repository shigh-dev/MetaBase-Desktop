// src/renderer/src/features/tax/components/TaxPolicyFields.tsx
import { useEffect, useRef, useState } from 'react'
import type { ReactNode, FormEvent } from 'react'
import { Plus, Pencil, RefreshCw, Save, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { TAX_METHODS, isTaxCategoryId } from '../../../../../shared/contracts/tax'

import type { TaxPageRequest } from '../../../../../shared/contracts/tax'

import { PRODUCT_METHODS } from '../../../../../shared/contracts/products'
import { PARTIES_METHODS } from '../../../../../shared/contracts/parties'

import type { WorkspaceLegalEntity } from '../../../../../shared/contracts/workspace'

import { taxErrorKey, isScopedTaxRecord } from '../hooks/useTax'

import type { TaxQueryState } from '../hooks/useTax'

export const taxInput =
  'min-h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 py-2 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

export const taxButton =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-sm border border-line px-3 py-2 text-xs font-medium text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'

export const taxPrimary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'

export interface TaxPolicyProps {
  readonly identityKey: string
  readonly canManage: boolean
  readonly legalEntities: readonly WorkspaceLegalEntity[]
}

export function taxPolicyLabels(language: string) {
  const key = language.startsWith('en') ? 'en' : language.startsWith('ps') ? 'ps' : 'fa'

  return {
    fa: {
      automatic: 'هنگام ذخیره تعیین می‌شود',
      company: 'شرکت',
      allCompanies: 'تمام شرکت‌ها',
      product: 'جنس',
      party: 'مشتری یا طرف تجاری',
      choose: 'جستجوی نام یا کد...',
      optional: 'اختیاری',
      selected: 'انتخاب قبلی',
      percentage: 'درصد معافیت',
      saveDraft: 'ذخیره پیش‌نویس',
      filters: 'فیلترهای بیشتر',
      productScope: 'جنس انتخابی باید به دسته‌بندی مالیاتی تعیین‌شده مرتبط باشد.',
      ruleScope: 'قانون انتخابی باید با شرکت و محدوده معافیت سازگار باشد.',
      broadScope: 'محدوده عمومی می‌تواند بر تمام معاملات واجد شرایط اثر بگذارد.',
      draftHelp: 'ثبت پیش‌نویس به معنی اعمال مالیات در معامله نیست.',
      namePlaceholder: 'نام واضح و قابل تشخیص وارد کنید'
    },

    ps: {
      automatic: 'د خوندي کولو پر مهال ټاکل کېږي',
      company: 'شرکت',
      allCompanies: 'ټول شرکتونه',
      product: 'جنس',
      party: 'پېرودونکی یا سوداګریز لوری',
      choose: 'نوم یا کوډ ولټوئ...',
      optional: 'اختیاري',
      selected: 'پخوانی انتخاب',
      percentage: 'د معافیت سلنه',
      saveDraft: 'مسوده خوندي کړئ',
      filters: 'نور فلټرونه',
      productScope: 'ټاکل شوی جنس باید له ټاکلې مالیاتي کټګورۍ سره تړاو ولري.',
      ruleScope: 'ټاکل شوی قانون باید له شرکت او د معافیت له ساحې سره برابر وي.',
      broadScope: 'عمومي ساحه پر ټولو اړوندو معاملو اغېز کولی شي.',
      draftHelp: 'د مسودې ثبت په معامله کې د مالیې پلي کول نه دي.',
      namePlaceholder: 'روښانه نوم ولیکئ'
    },

    en: {
      automatic: 'Assigned on save',
      company: 'Company',
      allCompanies: 'All companies',
      product: 'Product',
      party: 'Customer or business party',
      choose: 'Search by name or code...',
      optional: 'Optional',
      selected: 'Existing selection',
      percentage: 'Exemption percentage',
      saveDraft: 'Save draft',
      filters: 'More filters',
      productScope: 'The selected product must belong to the chosen tax category.',
      ruleScope: 'The selected rule must match the company and exemption scope.',
      broadScope: 'A general scope may affect all eligible transactions.',
      draftHelp: 'Saving a draft does not apply tax to a transaction.',
      namePlaceholder: 'Enter a clear, recognizable name'
    }
  }[key]
}

export function optionalTaxText(value: string): string | null {
  return value.trim() || null
}

export function TaxField({
  name,
  children
}: {
  name: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <label className="block min-w-0">
      <span className="mb-2 block text-xs font-semibold text-content-secondary">{name}</span>

      {children}
    </label>
  )
}

export function TaxText({
  name,
  value,
  onChange,
  maxLength = 160,
  required = false,
  multiline = false,
  placeholder
}: {
  name: string
  value: string | null
  onChange: (value: string) => void
  maxLength?: number
  required?: boolean
  multiline?: boolean
  placeholder?: string
}): React.JSX.Element {
  return (
    <TaxField name={required ? `${name} *` : name}>
      {multiline ? (
        <textarea
          rows={3}
          required={required}
          value={value ?? ''}
          maxLength={maxLength}
          placeholder={placeholder}
          className={taxInput}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          required={required}
          value={value ?? ''}
          maxLength={maxLength}
          placeholder={placeholder}
          className={taxInput}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </TaxField>
  )
}

export function TaxSelect<T extends string>({
  name,
  value,
  options,
  text,
  onChange
}: {
  name: string
  value: T
  options: readonly T[]
  text: (value: T) => string
  onChange: (value: T) => void
}): React.JSX.Element {
  return (
    <TaxField name={name}>
      <select
        value={value}
        className={taxInput}
        onChange={(event) => {
          const selected = options.find((item) => item === event.target.value)

          if (selected !== undefined) {
            onChange(selected)
          }
        }}
      >
        {options.map((item) => (
          <option key={item} value={item}>
            {text(item)}
          </option>
        ))}
      </select>
    </TaxField>
  )
}

export function TaxCheck({
  name,
  value,
  onChange
}: {
  name: string
  value: boolean
  onChange: (value: boolean) => void
}): React.JSX.Element {
  return (
    <label className="flex items-center gap-3 rounded-app-sm border border-line p-3 text-sm">
      <input
        type="checkbox"
        checked={value}
        className="size-4 accent-current"
        onChange={(event) => onChange(event.target.checked)}
      />

      {name}
    </label>
  )
}

function localDate(value: string | null): string {
  if (!value) return ''

  const date = new Date(value)

  if (!Number.isFinite(date.getTime())) return ''

  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

export function TaxDate({
  name,
  value,
  onChange,
  required = false
}: {
  name: string
  value: string | null
  onChange: (value: string | null) => void
  required?: boolean
}): React.JSX.Element {
  return (
    <TaxField name={required ? `${name} *` : name}>
      <input
        type="datetime-local"
        required={required}
        value={localDate(value)}
        className={taxInput}
        onChange={(event) => {
          const text = event.target.value
          const date = new Date(text)

          onChange(text && Number.isFinite(date.getTime()) ? date.toISOString() : null)
        }}
      />
    </TaxField>
  )
}

export function TaxCompany({
  entities,
  value,
  onChange
}: {
  entities: readonly WorkspaceLegalEntity[]
  value: string | null
  onChange: (value: string | null) => void
}): React.JSX.Element {
  const { t, i18n } = useTranslation('tax')
  const labels = taxPolicyLabels(i18n.language)

  const missing = value !== null && !entities.some((entity) => entity.id === value)

  return (
    <TaxField name={labels.company}>
      <select
        value={value ?? ''}
        className={taxInput}
        onChange={(event) => {
          const id = event.target.value

          if (!id || entities.some((entity) => entity.id === id)) {
            onChange(id || null)
          }
        }}
      >
        <option value="">{labels.allCompanies}</option>

        {missing && (
          <option value={value ?? ''} disabled>
            {t('errors.notFound')}
          </option>
        )}

        {entities.map((entity) => (
          <option key={entity.id} value={entity.id}>
            {entity.name}
          </option>
        ))}
      </select>
    </TaxField>
  )
}

type ReferenceKind = 'category' | 'rule' | 'product' | 'party'

interface ReferenceOption {
  readonly id: string
  readonly name: string
  readonly code: string
  readonly status: string
}

interface ReferencePage {
  readonly key: string
  readonly items: readonly ReferenceOption[]
  readonly total: number
  readonly error: string | null
}

const listMethods: Record<ReferenceKind, string> = {
  category: TAX_METHODS.CATEGORIES_LIST,
  rule: TAX_METHODS.RULES_LIST,
  product: PRODUCT_METHODS.LIST,
  party: PARTIES_METHODS.LIST
}

function toReference(value: unknown, kind: ReferenceKind, tenantId: string): ReferenceOption {
  if (!isScopedTaxRecord(value, tenantId)) {
    throw new Error('INVALID_TAX_RESPONSE')
  }

  const row = value as unknown as Record<string, unknown>
  const name = kind === 'party' ? row.displayName : row.name

  if (
    typeof name !== 'string' ||
    typeof row.code !== 'string' ||
    typeof row.status !== 'string' ||
    !isTaxCategoryId(row.id)
  ) {
    throw new Error('INVALID_TAX_RESPONSE')
  }

  return {
    id: row.id,
    name,
    code: row.code,
    status: row.status
  }
}

export function TaxReferencePicker({
  identityKey,
  kind,
  name,
  value,
  selectedName,
  onChange,
  required = false,
  includeInactive = false
}: {
  identityKey: string
  kind: ReferenceKind
  name: string
  value: string | null
  selectedName?: string | null
  onChange: (value: ReferenceOption | null) => void
  required?: boolean
  includeInactive?: boolean
}): React.JSX.Element {
  const { t, i18n } = useTranslation('tax')
  const labels = taxPolicyLabels(i18n.language)
  const tenantId = identityKey.split(':')[0]

  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)

  const [snapshot, setSnapshot] = useState<ReferencePage | null>(null)

  const [selected, setSelected] = useState<{
    id: string
    name: string
  } | null>(null)

  const [lookupError, setLookupError] = useState<{
    id: string
    message: string
  } | null>(null)

  const key = JSON.stringify([identityKey, kind, search.trim(), page, revision, includeInactive])

  const keyRef = useRef(key)
  keyRef.current = key

  function statusLabel(status: string): string {
    return t(`statuses.${status}`, {
      defaultValue: status
    })
  }

  useEffect(() => {
    if (value !== null) return

    let cancelled = false

    const current = (): boolean => !cancelled && keyRef.current === key

    const timer = window.setTimeout(() => {
      const payload = {
        page,
        pageSize: 20,
        search: search.trim(),
        status: includeInactive || kind === 'rule' ? 'ALL' : 'ACTIVE',
        ...(kind === 'product' ? { kind: 'ALL' } : {})
      }

      void window.api.rpc
        .invoke<{
          items: unknown[]
          total: number
          page: number
          pageSize: number
        }>(listMethods[kind], payload)
        .then((result) => {
          if (!current()) return

          if (
            !result ||
            !Array.isArray(result.items) ||
            result.items.length > 20 ||
            result.page !== page ||
            result.pageSize !== 20 ||
            !Number.isSafeInteger(result.total) ||
            result.total < 0
          ) {
            throw new Error('INVALID_TAX_RESPONSE')
          }

          const items = result.items.map((row) => toReference(row, kind, tenantId))

          if (new Set(items.map((row) => row.id)).size !== items.length) {
            throw new Error('INVALID_TAX_RESPONSE')
          }

          setSnapshot({
            key,
            items: items.filter(
              (row) =>
                includeInactive ||
                (kind === 'rule'
                  ? ['DRAFT', 'ACTIVE', 'SUSPENDED'].includes(row.status)
                  : row.status === 'ACTIVE')
            ),
            total: result.total,
            error: null
          })

          const pages = Math.max(1, Math.ceil(result.total / 20))

          if (page > pages) {
            setPage(pages)
          }
        })
        .catch((caught: unknown) => {
          if (current()) {
            setSnapshot({
              key,
              items: [],
              total: 0,
              error: taxErrorKey(caught)
            })
          }
        })
    }, 250)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [key, value, kind, page, search, tenantId, includeInactive])

  useEffect(() => {
    if (!value || selectedName || selected?.id === value || kind === 'rule') return

    let cancelled = false

    const method =
      kind === 'party'
        ? PARTIES_METHODS.GET
        : kind === 'product'
          ? PRODUCT_METHODS.GET
          : TAX_METHODS.CATEGORIES_GET

    const payload =
      kind === 'party'
        ? { partyId: value }
        : kind === 'product'
          ? { productId: value }
          : { categoryId: value }

    void window.api.rpc
      .invoke<unknown>(method, payload)
      .then((result) => {
        if (cancelled) return

        const row = toReference(result, kind, tenantId)

        if (row.id !== value) {
          throw new Error('INVALID_TAX_RESPONSE')
        }

        setSelected({
          id: row.id,
          name: row.name
        })

        setLookupError(null)
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setLookupError({
            id: value,
            message: taxErrorKey(caught)
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [value, selectedName, selected?.id, kind, tenantId])

  const current = snapshot?.key === key ? snapshot : null

  const pages = Math.max(1, Math.ceil((current?.total ?? 0) / 20))

  return (
    <div className="min-w-0 space-y-2">
      <p className="text-xs font-semibold text-content-secondary">
        {name}
        {required ? ' *' : ''}
      </p>

      {value !== null ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-app-md border border-line bg-surface-secondary p-3">
            <span className="min-w-0 break-words text-sm font-medium">
              {selected?.id === value ? selected.name : selectedName || labels.selected}
            </span>

            <button
              type="button"
              className={taxButton}
              onClick={() => {
                setSelected(null)
                setLookupError(null)
                setSearch('')
                setPage(1)
                setRevision((old) => old + 1)
                onChange(null)
              }}
            >
              {t('actions.clear')}
            </button>
          </div>

          {lookupError?.id === value && (
            <p role="alert" className="text-xs text-content-secondary">
              {t(lookupError.message)}
            </p>
          )}
        </div>
      ) : (
        <>
          <input
            type="search"
            maxLength={120}
            value={search}
            aria-label={`${name} — ${labels.choose}`}
            placeholder={labels.choose}
            className={taxInput}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
          />

          <div className="max-h-44 min-h-20 overflow-y-auto rounded-app-md border border-line p-2">
            {!current ? (
              <p role="status" className="p-3 text-xs text-content-secondary">
                {t('table.loading')}
              </p>
            ) : current.error ? (
              <div className="space-y-2 p-2">
                <p role="alert" className="text-xs text-danger">
                  {t(current.error)}
                </p>

                <button
                  type="button"
                  className={taxButton}
                  onClick={() => setRevision((old) => old + 1)}
                >
                  {t('actions.retry')}
                </button>
              </div>
            ) : current.items.length === 0 ? (
              <p className="p-3 text-xs text-content-secondary">{t('table.empty')}</p>
            ) : (
              current.items.map((row) => (
                <button
                  type="button"
                  key={row.id}
                  className="block w-full rounded-app-sm px-3 py-2 text-start hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand"
                  onClick={() => {
                    setSelected({
                      id: row.id,
                      name: row.name
                    })

                    setLookupError(null)
                    onChange(row)
                  }}
                >
                  <span className="block text-sm font-medium">{row.name}</span>

                  <span className="block text-xs text-content-secondary">
                    <bdi>{row.code}</bdi>
                    {' · '}
                    {statusLabel(row.status)}
                  </span>
                </button>
              ))
            )}
          </div>

          {pages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                disabled={!current || page <= 1}
                className={taxButton}
                onClick={() => setPage((old) => old - 1)}
              >
                {t('table.previous')}
              </button>

              <span>
                {page} / {pages}
              </span>

              <button
                type="button"
                disabled={!current || page >= pages}
                className={taxButton}
                onClick={() => setPage((old) => old + 1)}
              >
                {t('table.next')}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export function TaxPolicyDialog({
  title,
  children,
  save,
  onClose,
  onSaved
}: {
  title: string
  children: ReactNode
  save: () => Promise<void>
  onClose: () => void
  onSaved: () => void
}): React.JSX.Element {
  const { t, i18n } = useTranslation('tax')
  const labels = taxPolicyLabels(i18n.language)

  const [saving, setSaving] = useState(false)

  const [error, setError] = useState<string | null>(null)

  const dialog = useRef<HTMLDialogElement>(null)
  const lock = useRef(false)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true

    const element = dialog.current

    if (element && !element.open) {
      element.showModal()
    }

    return () => {
      mounted.current = false

      if (element?.open) {
        element.close()
      }
    }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (lock.current) return

    lock.current = true
    setSaving(true)
    setError(null)

    try {
      await save()

      if (mounted.current) {
        onSaved()
      }
    } catch (caught: unknown) {
      if (mounted.current) {
        setError(taxErrorKey(caught))
      }
    } finally {
      lock.current = false

      if (mounted.current) {
        setSaving(false)
      }
    }
  }

  return (
    <dialog
      ref={dialog}
      onCancel={(event) => event.preventDefault()}
      aria-labelledby="tax-policy-title"
      className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%_-_2rem)] max-w-3xl overflow-y-auto rounded-app-lg border border-line bg-surface p-0 text-content shadow-2xl backdrop:bg-black/40"
    >
      <header className="border-b border-line p-3">
        <h3 id="tax-policy-title" className="text-lg font-semibold">
          {title}
        </h3>
      </header>

      <form onSubmit={(event) => void submit(event)} className="space-y-3 p-4">
        <fieldset disabled={saving} className="space-y-3 disabled:opacity-70">
          {children}
        </fieldset>

        {error && (
          <p role="alert" className="text-sm text-danger">
            {t(error)}
          </p>
        )}

        <p className="text-xs leading-6 text-content-secondary">{labels.draftHelp}</p>

        <div className="flex flex-wrap gap-3 border-t border-line pt-3">
          <button type="submit" disabled={saving} className={taxPrimary}>
            <Save size={16} aria-hidden="true" />

            {saving ? t('actions.saving') : labels.saveDraft}
          </button>

          <button type="button" disabled={saving} onClick={onClose} className={taxButton}>
            {t('actions.cancel')}
          </button>
        </div>
      </form>
    </dialog>
  )
}

interface PolicyRow<S extends string> {
  readonly id: string
  readonly tenantId: string
  readonly version: number
  readonly name: string
  readonly code: string
  readonly status: S
  readonly effectiveFrom: string
  readonly effectiveUntil: string | null
}

interface PolicyQuery<S extends string> extends TaxPageRequest {
  readonly search?: string
  readonly status?: S | 'ALL'
}

export function TaxPolicyManager<
  T extends PolicyRow<S>,
  Q extends PolicyQuery<S>,
  S extends string
>({
  identityKey,
  title,
  canManage,
  list,
  statuses,
  canEdit,
  transitions,
  changeStatus,
  describe,
  renderEditor,
  filter
}: {
  identityKey: string
  title: string
  canManage: boolean
  list: TaxQueryState<T, Q>
  statuses: readonly S[]
  canEdit: (row: T) => boolean
  transitions: (row: T) => readonly S[]
  changeStatus: (row: T, status: S) => Promise<T>
  describe: (row: T) => ReactNode
  renderEditor: (row: T | null, close: () => void, saved: () => void) => ReactNode
  filter?: ReactNode
}): React.JSX.Element {
  const { t, i18n } = useTranslation('tax')
  const labels = taxPolicyLabels(i18n.language)
  const tenantId = identityKey.split(':')[0]

  const [search, setSearch] = useState('')

  const [editor, setEditor] = useState<T | 'create' | null>(null)

  const [busy, setBusy] = useState(false)

  const [notice, setNotice] = useState<string | null>(null)

  const [error, setError] = useState<string | null>(null)

  const lock = useRef(false)
  const mounted = useRef(false)

  function statusLabel(status: string): string {
    return t(`statuses.${status}`, {
      defaultValue: status
    })
  }

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      list.setQuery((old) =>
        old.search === search.trim()
          ? old
          : {
              ...old,
              page: 1,
              search: search.trim()
            }
      )
    }, 250)

    return () => {
      window.clearTimeout(timer)
    }
  }, [search, list.setQuery])

  useEffect(() => {
    if (!canManage || list.error === 'errors.accessDenied') {
      setEditor(null)
    }
  }, [canManage, list.error])

  const working = busy || editor !== null

  const blocked =
    working ||
    list.loading ||
    list.refreshing ||
    Boolean(list.error) ||
    (list.query.search ?? '') !== search.trim()

  const pages = Math.max(1, Math.ceil(list.total / list.query.pageSize))

  async function updateStatus(row: T, status: S): Promise<void> {
    if (
      !canManage ||
      blocked ||
      lock.current ||
      row.tenantId !== tenantId ||
      !transitions(row).includes(status)
    )
      return

    if (!window.confirm(`${row.name}\n${statusLabel(status)}\n${t('messages.confirmation')}`))
      return

    lock.current = true
    setBusy(true)
    setError(null)
    setNotice(null)

    try {
      const result = await changeStatus(row, status)

      if (
        !isScopedTaxRecord(result, tenantId) ||
        result.id !== row.id ||
        result.status !== status ||
        result.version !== row.version + 1
      ) {
        throw new Error('INVALID_TAX_RESPONSE')
      }

      if (mounted.current) {
        list.refresh()
        setNotice('messages.statusChanged')
      }
    } catch (caught: unknown) {
      if (mounted.current) {
        setError(taxErrorKey(caught))
        list.refresh()
      }
    } finally {
      lock.current = false

      if (mounted.current) {
        setBusy(false)
      }
    }
  }

  function beginEdit(row: T | 'create'): void {
    if (!canManage || blocked) return

    if (row !== 'create' && !canEdit(row)) return

    setError(null)
    setNotice(null)
    setEditor(row)
  }

  return (
    <section className="mb-pro-surface min-w-0 space-y-2.5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-content">{title}</h2>

        {canManage && (
          <button
            type="button"
            disabled={blocked}
            onClick={() => beginEdit('create')}
            className={taxPrimary}
          >
            <Plus size={17} aria-hidden="true" />

            {t('actions.create')}
          </button>
        )}
      </header>

      <div className="min-h-5 text-xs" aria-live="polite">
        {error ? (
          <p role="alert" className="text-danger">
            {t(error)}
          </p>
        ) : notice ? (
          <p className="text-success">{t(notice)}</p>
        ) : null}
      </div>

      <fieldset
        disabled={working}
        className="space-y-3 rounded-app-md border border-line bg-surface p-3"
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="relative min-w-48 flex-1">
            <Search
              size={16}
              className="pointer-events-none absolute start-3 top-3.5 text-content-muted"
              aria-hidden="true"
            />

            <input
              type="search"
              maxLength={120}
              value={search}
              placeholder={labels.choose}
              aria-label={t('actions.search')}
              className={`${taxInput} ps-10`}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <select
            aria-label={t('fields.status')}
            value={list.query.status ?? 'ALL'}
            className={`${taxInput} max-w-48`}
            onChange={(event) => {
              const value = event.target.value

              const status = value === 'ALL' ? 'ALL' : statuses.find((item) => item === value)

              if (status !== undefined) {
                list.setQuery((old) => ({
                  ...old,
                  page: 1,
                  status
                }))
              }
            }}
          >
            <option value="ALL">{statusLabel('ALL')}</option>

            {statuses.map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={list.loading || list.refreshing}
            onClick={list.refresh}
            className={taxButton}
          >
            <RefreshCw
              size={15}
              className={list.refreshing ? 'animate-spin' : ''}
              aria-hidden="true"
            />

            {t('actions.refresh')}
          </button>
        </div>

        {filter && (
          <details className="rounded-app-sm border border-line p-3">
            <summary className="cursor-pointer text-xs font-medium">{labels.filters}</summary>

            <div className="mt-3">{filter}</div>
          </details>
        )}
      </fieldset>

      <div
        className="overflow-hidden rounded-app-lg border border-line bg-surface"
        aria-busy={list.loading || list.refreshing || busy}
      >
        {list.error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-3"
          >
            <p className="text-sm text-danger">{t(list.error)}</p>

            <button
              type="button"
              onClick={list.refresh}
              disabled={working || list.refreshing}
              className={taxButton}
            >
              {t('actions.retry')}
            </button>
          </div>
        )}

        <div className="mb-pro-table-scroll" role="region" aria-label={t('fields.name')} tabIndex={0}>
          <table className="mb-pro-table text-start w-full min-w-[640px]" data-density="compact">
            <thead className="border-b border-line bg-surface-secondary text-xs text-content-secondary">
              <tr>
                {[
                  'fields.name',
                  'fields.description',
                  'fields.status',
                  'fields.effectiveFrom',
                  'table.actions'
                ].map((key) => (
                  <th key={key} scope="col" className="text-xs px-3 py-2 text-start font-semibold">
                    {t(key)}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-line">
              {list.items.map((row) => (
                <tr key={row.id} className="align-middle hover:bg-surface-secondary/40">
                  <td className="min-w-40 px-3 py-2">
                    <p className="mb-pro-text font-semibold" title={row.name} tabIndex={row.name.length>24?0:undefined}>{row.name}</p>

                    <bdi className="block text-xs text-content-secondary">{row.code}</bdi>
                  </td>

                  <td className="min-w-40 px-3 py-1.5 text-xs leading-5 text-content-secondary">
                    {describe(row)}
                  </td>

                  <td className="px-3 py-2">
                    <span
                      className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${
                        row.status === 'ACTIVE'
                          ? 'bg-emerald-500/10 text-success'
                          : 'bg-surface-secondary text-content-secondary'
                      }`}
                    >
                      {statusLabel(row.status)}
                    </span>
                  </td>

                  <td className="px-3 py-2 text-xs text-content-secondary">
                    <bdi className="mb-pro-number">{new Date(row.effectiveFrom).toLocaleString(i18n.language,{dateStyle:'short',timeStyle:'short'})}</bdi>

                    {row.effectiveUntil && (
                      <bdi className="mb-pro-number block">
                        {new Date(row.effectiveUntil).toLocaleString(i18n.language,{dateStyle:'short',timeStyle:'short'})}
                      </bdi>
                    )}
                  </td>

                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-2">
                      {canManage && canEdit(row) && (
                        <button
                          type="button"
                          disabled={blocked}
                          onClick={() => beginEdit(row)}
                          className={taxButton}
                        >
                          <Pencil size={14} aria-hidden="true" />

                          {t('actions.edit')}
                        </button>
                      )}

                      {canManage &&
                        transitions(row).map((status) => (
                          <button
                            key={status}
                            type="button"
                            disabled={blocked}
                            onClick={() => void updateStatus(row, status)}
                            className={taxButton}
                          >
                            {statusLabel(status)}
                          </button>
                        ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {list.loading && (
          <p role="status" className="p-10 text-center text-sm text-content-secondary">
            {t('table.loading')}
          </p>
        )}

        {!list.loading && !list.error && list.items.length === 0 && (
          <p className="p-10 text-center text-sm text-content-secondary">{t('table.empty')}</p>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-3 text-xs text-content-secondary">
          <span>
            {t('table.showing', {
              from: list.total
                ? Math.min(list.total, (list.query.page - 1) * list.query.pageSize + 1)
                : 0,

              to: Math.min(list.total, list.query.page * list.query.pageSize),

              total: list.total
            })}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={blocked || list.query.page <= 1}
              onClick={() =>
                list.setQuery((old) => ({
                  ...old,
                  page: old.page - 1
                }))
              }
              className={taxButton}
            >
              {t('table.previous')}
            </button>

            <span>
              {t('table.pageOf', {
                page: list.query.page,
                pages
              })}
            </span>

            <button
              type="button"
              disabled={blocked || list.query.page >= pages}
              onClick={() =>
                list.setQuery((old) => ({
                  ...old,
                  page: old.page + 1
                }))
              }
              className={taxButton}
            >
              {t('table.next')}
            </button>
          </div>
        </footer>
      </div>

      {editor !== null &&
        canManage &&
        renderEditor(
          editor === 'create' ? null : editor,
          () => setEditor(null),
          () => {
            setEditor(null)
            setNotice('messages.saved')
            list.refresh()
          }
        )}
    </section>
  )
}
