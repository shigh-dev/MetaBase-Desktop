// src/renderer/src/features/tax/components/TaxCategoryManager.tsx
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Layers, Lock, Plus, Pencil, RefreshCw, Save, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  TAX_CATEGORY_STATUSES,
  isUpdateTaxCategoryRequest
} from '../../../../../shared/contracts/tax'

import type {
  TaxCategoryRecord,
  TaxCategoryStatus,
  UpdateTaxCategoryRequest
} from '../../../../../shared/contracts/tax'

import { isRegisterTaxCategoryRequest } from '../../../../../shared/contracts/tax-entry'
import { taxApi, taxErrorKey, useTaxCategories, isScopedTaxRecord } from '../hooks/useTax'

const input =
  'min-h-10 w-full rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const label = 'mb-2 block text-xs font-semibold text-content-secondary'
const button =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-sm border border-line px-3 py-2 text-xs font-medium text-content hover:bg-surface-secondary disabled:opacity-40'
const primary =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand hover:opacity-90 disabled:opacity-40'

type Editor = { kind: 'create' } | { kind: 'edit'; row: TaxCategoryRecord } | null

interface Props {
  identityKey: string
  canManage: boolean
}

function CategoryEditor({
  editor,
  tenantId,
  onClose,
  onSaved
}: {
  editor: NonNullable<Editor>
  tenantId: string
  onClose: () => void
  onSaved: () => void
}): React.JSX.Element {
  const { t, i18n } = useTranslation('tax')
  const row = editor.kind === 'edit' ? editor.row : null
  const [name, setName] = useState(row?.name ?? '')
  const [description, setDescription] = useState(row?.description ?? '')
  const [isDefault, setIsDefault] = useState(row?.isDefault ?? false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dialog = useRef<HTMLDialogElement>(null)
  const lock = useRef(false)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    const element = dialog.current
    if (element && !element.open) element.showModal()

    return () => {
      mounted.current = false
      if (element?.open) element.close()
    }
  }, [])

  const language = i18n.language.startsWith('en')
    ? 'en'
    : i18n.language.startsWith('ps')
      ? 'ps'
      : 'fa'

  const labels = {
    fa: {
      automatic: 'هنگام ذخیره تعیین می‌شود',
      placeholder: 'مثلاً اجناس عمومی',
      optional: 'اختیاری',
      defaultConfirm:
        'با انتخاب این دسته‌بندی، پیش‌فرض غیرمحافظت‌شده قبلی تغییر خواهد کرد. ادامه می‌دهید؟'
    },
    ps: {
      automatic: 'د خوندي کولو پر مهال ټاکل کېږي',
      placeholder: 'لکه عمومي توکي',
      optional: 'اختیاري',
      defaultConfirm:
        'د دې کټګورۍ په ټاکلو سره پخوانۍ غیرمحافظت شوې اصلي کټګوري بدلېږي. دوام ورکوئ؟'
    },
    en: {
      automatic: 'Assigned on save',
      placeholder: 'e.g. General goods',
      optional: 'Optional',
      defaultConfirm: 'This will replace any existing unprotected default category. Continue?'
    }
  }[language]

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (lock.current || saving) return
    setError(null)

    const values = {
      name: name.trim(),
      description: description.trim() || null,
      isDefault
    }

    if (!isRegisterTaxCategoryRequest(values)) {
      setError('errors.invalidPayload')
      return
    }

    if (isDefault && !row?.isDefault && !window.confirm(labels.defaultConfirm)) return

    let operation: () => Promise<TaxCategoryRecord>

    if (row) {
      const request: UpdateTaxCategoryRequest = {
        ...values,
        categoryId: row.id,
        version: row.version,
        code: row.code,
        classificationCode: row.classificationCode,
        classificationSystem: row.classificationSystem,
        sortOrder: row.sortOrder
      }

      if (!isUpdateTaxCategoryRequest(request)) {
        setError('errors.invalidPayload')
        return
      }

      if (
        values.name === row.name &&
        values.description === row.description &&
        values.isDefault === row.isDefault
      ) {
        onClose()
        return
      }

      operation = () => taxApi.categories.update(request)
    } else {
      operation = () => taxApi.categories.register(values)
    }

    lock.current = true
    setSaving(true)

    try {
      const result = await operation()

      if (
        !isScopedTaxRecord(result, tenantId) ||
        (row && (result.id !== row.id || result.version !== row.version + 1)) ||
        (!row && (result.status !== 'ACTIVE' || !/^TXC-[0-9]{6,36}$/.test(result.code)))
      )
        throw new Error('INVALID_TAX_RESPONSE')

      if (mounted.current) onSaved()
    } catch (caught: unknown) {
      if (mounted.current) setError(taxErrorKey(caught))
    } finally {
      lock.current = false
      if (mounted.current) setSaving(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      onCancel={(event) => event.preventDefault()}
      aria-labelledby="tax-category-editor-title"
      className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-app-lg border border-line bg-surface p-0 text-content shadow-2xl backdrop:bg-black/40"
    >
      <header className="flex items-center gap-3 border-b border-line p-3">
        <div className="flex size-10 items-center justify-center rounded-app-md bg-brand-soft text-brand">
          <Layers size={20} aria-hidden="true" />
        </div>
        <h3 id="tax-category-editor-title" className="text-lg font-semibold">
          {t(row ? 'actions.edit' : 'actions.newCategory')}
        </h3>
      </header>

      <form onSubmit={(event) => void submit(event)} className="space-y-3 p-4">
        <fieldset disabled={saving} className="space-y-3 disabled:opacity-70">
          <label className="block">
            <span className={label}>{t('fields.code')}</span>
            <div className="relative">
              <input
                readOnly
                value={row?.code ?? labels.automatic}
                className={`${input} bg-surface-secondary pe-10`}
              />
              <Lock
                size={15}
                aria-hidden="true"
                className="absolute end-3 top-1/2 -translate-y-1/2 text-content-muted"
              />
            </div>
          </label>

          <label className="block">
            <span className={label}>{t('fields.name')} *</span>
            <input
              required
              maxLength={160}
              className={input}
              placeholder={labels.placeholder}
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setError(null)
              }}
            />
          </label>

          <label className="block">
            <span className={label}>
              {t('fields.description')} ({labels.optional})
            </span>
            <textarea
              rows={3}
              maxLength={4000}
              className={`${input} py-3`}
              value={description}
              onChange={(event) => {
                setDescription(event.target.value)
                setError(null)
              }}
            />
          </label>

          {(!row || row.status === 'ACTIVE') && (
            <label className="flex items-center gap-3 rounded-app-md border border-line p-3 text-sm">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(event) => setIsDefault(event.target.checked)}
                className="size-4 accent-current"
              />
              {t('fields.isDefault')}
            </label>
          )}
        </fieldset>

        {error && (
          <p role="alert" className="text-sm text-danger">
            {t(error)}
          </p>
        )}

        <div className="flex flex-wrap gap-2 border-t border-line pt-3">
          <button type="submit" disabled={saving || !name.trim()} className={primary}>
            <Save size={16} aria-hidden="true" />
            {t(saving ? 'actions.saving' : 'actions.save')}
          </button>
          <button type="button" disabled={saving} onClick={onClose} className={button}>
            {t('actions.cancel')}
          </button>
        </div>
      </form>
    </dialog>
  )
}

function CategoryContent({ identityKey, canManage }: Props): React.JSX.Element {
  const { t } = useTranslation('tax')
  const list = useTaxCategories(identityKey)
  const tenantId = identityKey.split(':')[0]

  const [search, setSearch] = useState('')
  const [editor, setEditor] = useState<Editor>(null)
  const [workingId, setWorkingId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const lock = useRef(false)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      list.setQuery((old) =>
        old.search === search.trim() ? old : { ...old, page: 1, search: search.trim() }
      )
    }, 250)

    return () => window.clearTimeout(timeout)
  }, [search, list.setQuery])

  useEffect(() => {
    if (list.error === 'errors.accessDenied') setEditor(null)
  }, [list.error])

  const busy = workingId !== null || editor !== null
  const blocked =
    busy ||
    list.loading ||
    list.refreshing ||
    Boolean(list.error) ||
    (list.query.search ?? '') !== search.trim()

  function linked(row: TaxCategoryRecord): boolean {
    return row.productCount > 0 || row.ruleCount > 0 || row.exemptionCount > 0
  }

  function nextStatuses(row: TaxCategoryRecord): readonly TaxCategoryStatus[] {
    if (row.isSystemProtected || row.status === 'ARCHIVED') return []
    if (row.status === 'ACTIVE') return linked(row) ? [] : ['INACTIVE']
    return linked(row) ? ['ACTIVE'] : ['ACTIVE', 'ARCHIVED']
  }

  async function changeStatus(row: TaxCategoryRecord, status: TaxCategoryStatus): Promise<void> {
    if (
      !canManage ||
      blocked ||
      lock.current ||
      row.tenantId !== tenantId ||
      !nextStatuses(row).includes(status) ||
      !window.confirm(`${row.name}\n${t('messages.confirmation')}`)
    )
      return

    lock.current = true
    setWorkingId(row.id)
    setActionError(null)
    setNotice(null)

    try {
      const result = await taxApi.categories.changeStatus({
        categoryId: row.id,
        version: row.version,
        status
      })

      if (
        !isScopedTaxRecord(result, tenantId) ||
        result.id !== row.id ||
        result.version !== row.version + 1 ||
        result.status !== status
      )
        throw new Error('INVALID_TAX_RESPONSE')

      if (mounted.current) {
        list.refresh()
        setNotice('messages.statusChanged')
      }
    } catch (caught: unknown) {
      if (mounted.current) setActionError(taxErrorKey(caught))
    } finally {
      lock.current = false
      if (mounted.current) setWorkingId(null)
    }
  }

  const pages = Math.max(1, Math.ceil(list.total / list.query.pageSize))

  return (
    <section className="space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Layers size={21} aria-hidden="true" />
          {t('sections.categories')}
        </h2>

        {canManage && (
          <button
            type="button"
            disabled={blocked}
            onClick={() => {
              setNotice(null)
              setActionError(null)
              setEditor({ kind: 'create' })
            }}
            className={primary}
          >
            <Plus size={17} aria-hidden="true" />
            {t('actions.newCategory')}
          </button>
        )}
      </header>

      {actionError && (
        <p role="alert" className="text-sm text-danger">
          {t(actionError)}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-success">
          {t(notice)}
        </p>
      )}

      <fieldset
        disabled={busy}
        className="flex flex-wrap items-end gap-3 rounded-app-md border border-line bg-surface p-3"
      >
        <label className="min-w-48 flex-1">
          <span className={label}>{t('actions.search')}</span>
          <div className="relative">
            <Search
              size={17}
              className="absolute start-3 top-3 text-content-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              maxLength={120}
              value={search}
              className={`${input} ps-10`}
              placeholder={`${t('fields.name')} / ${t('fields.code')}`}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </label>

        <label className="w-44">
          <span className={label}>{t('fields.status')}</span>
          <select
            className={input}
            value={list.query.status ?? 'ALL'}
            onChange={(event) =>
              list.setQuery((old) => ({
                ...old,
                page: 1,
                status: event.target.value as TaxCategoryStatus | 'ALL'
              }))
            }
          >
            <option value="ALL">{t('statuses.ALL')}</option>
            {TAX_CATEGORY_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`statuses.${status}`)}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          disabled={list.loading || list.refreshing}
          onClick={list.refresh}
          className={button}
        >
          <RefreshCw
            size={16}
            className={list.refreshing ? 'animate-spin' : ''}
            aria-hidden="true"
          />
          {t('actions.refresh')}
        </button>
      </fieldset>

      <div
        className="overflow-hidden rounded-app-lg border border-line bg-surface"
        aria-busy={list.loading || list.refreshing}
      >
        {list.error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"
          >
            <p className="text-sm text-danger">{t(list.error)}</p>
            <button
              type="button"
              disabled={busy || list.refreshing}
              onClick={list.refresh}
              className={button}
            >
              {t('actions.retry')}
            </button>
          </div>
        )}

        <div className="mb-pro-table-scroll ">
          <table className="mb-pro-table text-start w-full min-w-[650px]" data-density="compact">
            <thead className="border-b border-line bg-surface-secondary text-xs text-content-secondary">
              <tr>
                {[
                  'fields.name',
                  'fields.status',
                  'fields.productCount',
                  'fields.ruleCount',
                  'table.actions'
                ].map((key) => (
                  <th key={key} scope="col" className="font-semibold text-xs px-3 py-2 text-start">
                    {t(key)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.items.map((row) => (
                <tr key={row.id} className="align-top hover:bg-surface-secondary/40">
                  <td className="min-w-40 px-3 py-2">
                    <p className="font-semibold">{row.name}</p>
                    <bdi className="mt-1 block text-xs text-content-secondary">{row.code}</bdi>
                    {row.isDefault && (
                      <p className="mt-1 text-xs font-medium text-brand">{t('fields.isDefault')}</p>
                    )}
                    {row.isSystemProtected && (
                      <p className="mt-1 text-xs text-content-secondary">
                        {t('messages.protectedCategory')}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                        row.status === 'ACTIVE'
                          ? 'bg-emerald-500/10 text-success'
                          : 'bg-surface-secondary text-content-secondary'
                      }`}
                    >
                      {t(`statuses.${row.status}`)}
                    </span>
                  </td>
                  <td className="px-3 py-2 tabular-nums">{row.productCount}</td>
                  <td className="px-3 py-2 tabular-nums">{row.ruleCount}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-2">
                      {canManage && !row.isSystemProtected && row.status !== 'ARCHIVED' && (
                        <button
                          type="button"
                          disabled={blocked}
                          onClick={() => {
                            setActionError(null)
                            setNotice(null)
                            setEditor({ kind: 'edit', row })
                          }}
                          className={button}
                        >
                          <Pencil size={14} aria-hidden="true" />
                          {t('actions.edit')}
                        </button>
                      )}
                      {canManage &&
                        nextStatuses(row).map((status) => (
                          <button
                            key={status}
                            type="button"
                            disabled={blocked}
                            onClick={() => void changeStatus(row, status)}
                            className={button}
                          >
                            {t(
                              status === 'ACTIVE'
                                ? 'actions.activate'
                                : status === 'INACTIVE'
                                  ? 'actions.deactivate'
                                  : 'actions.archive'
                            )}
                          </button>
                        ))}
                    </div>
                    {linked(row) && row.status === 'ACTIVE' && (
                      <p className="mt-2 max-w-60 text-xs leading-5 text-content-secondary">
                        {t('messages.linkedCategory')}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {list.loading && (
          <p role="status" className="p-5 text-center text-sm text-content-secondary">
            {t('table.loading')}
          </p>
        )}
        {!list.loading && !list.error && list.items.length === 0 && (
          <p className="p-5 text-center text-sm text-content-secondary">{t('table.empty')}</p>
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
              onClick={() => list.setQuery((old) => ({ ...old, page: old.page - 1 }))}
              className={button}
            >
              {t('table.previous')}
            </button>
            <span>{t('table.pageOf', { page: list.query.page, pages })}</span>
            <button
              type="button"
              disabled={blocked || list.query.page >= pages}
              onClick={() => list.setQuery((old) => ({ ...old, page: old.page + 1 }))}
              className={button}
            >
              {t('table.next')}
            </button>
          </div>
        </footer>
      </div>

      {editor && canManage && (
        <CategoryEditor
          key={editor.kind === 'edit' ? `${editor.row.id}:${editor.row.version}` : 'new'}
          editor={editor}
          tenantId={tenantId}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null)
            setNotice('messages.saved')
            list.refresh()
          }}
        />
      )}
    </section>
  )
}

export default function TaxCategoryManager(props: Props): React.JSX.Element {
  return <CategoryContent key={`${props.identityKey}:${props.canManage}`} {...props} />
}
