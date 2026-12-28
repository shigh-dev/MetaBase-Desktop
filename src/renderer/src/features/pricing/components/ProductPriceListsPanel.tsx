// src/renderer/src/features/pricing/components/ProductPriceListsPanel.tsx

import { useEffect, useRef, useState } from 'react'

import { Plus, Search, Tags, X } from 'lucide-react'

import { useTranslation } from 'react-i18next'

import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'

import { PRICE_LIST_STATUSES, PRICE_LIST_TYPES } from '../../../../../shared/contracts/pricing'

import type {
  PriceListRecord,
  PriceListStatus} from '../../../../../shared/contracts/pricing'

import ProductCenterActions from '../../products/components/ProductCenterActions'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'

import { useSettings } from '../../settings/SettingsProvider'

import { hasNavigationPermission } from '../../../app/navigation/registry'

import { ensurePricingTranslations } from '../routes'

import { PRICING_UI_PERMISSIONS } from '../ui-policy'

import CurrencyPicker from '../components/CurrencyPicker'
import PriceListForm from '../components/PriceListForm'

import PriceListTable, { allowedListStatuses } from '../components/PriceListTable'

import {
  isExpectedPriceList,
  priceListsApi,
  usePriceListMutation,
  usePriceLists
} from '../hooks/usePriceLists'

ensurePricingTranslations()

const inputClass =
  'min-h-9 w-full min-w-0 rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const secondaryButton =
  'inline-flex min-h-9 items-center justify-center gap-2 rounded-app-md border border-line px-4 text-xs font-semibold text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const primaryButton =
  'inline-flex min-h-9 items-center justify-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand hover:opacity-90 focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

type Editor =
  | { readonly mode: 'create' }
  | {
      readonly mode: 'edit'
      readonly row: PriceListRecord
    }
  | null

interface PageContentProps {
  readonly identityKey: string
  readonly workspace: WorkspaceContextResult
}

interface EditorDialogProps extends PageContentProps {
  readonly editor: Exclude<Editor, null>
  readonly canManage: boolean
  readonly onSaved: (row: PriceListRecord) => void
  readonly onCancel: () => void
}

function PriceListEditorDialog({
  editor,
  identityKey,
  workspace,
  canManage,
  onSaved,
  onCancel
}: EditorDialogProps): React.JSX.Element {
  const { t } = useTranslation('pricing')

  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current

    if (!dialog) return

    if (!dialog.open) {
      dialog.showModal()
    }

    return () => {
      if (dialog.open) {
        dialog.close()
      }
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="price-list-editor-title"
      onCancel={(event) => event.preventDefault()}
      className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%_-_2rem)] max-w-2xl overflow-y-auto rounded-app-lg border border-line bg-surface p-0 text-content shadow-2xl backdrop:bg-black/40"
    >
      <header className="flex items-center gap-3 border-b border-line px-4 py-2 sm:px-4">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-app-md bg-brand-soft text-brand">
          <Tags size={22} aria-hidden="true" />
        </div>

        <h2 id="price-list-editor-title" className="text-lg font-semibold text-content">
          {t(editor.mode === 'create' ? 'actions.newList' : 'actions.edit')}
        </h2>
      </header>

      <div className="p-4 sm:p-4">
        <PriceListForm
          key={
            editor.mode === 'create'
              ? `${identityKey}:new`
              : `${identityKey}:${editor.row.id}:${editor.row.version}`
          }

          priceList={editor.mode === 'edit' ? editor.row : null}

          identityKey={identityKey}
          workspace={workspace}
          canManage={canManage}
          onSaved={onSaved}
          onCancel={onCancel}
        />
      </div>
    </dialog>
  )
}

function PageContent({ identityKey, workspace }: PageContentProps): React.JSX.Element {
  const { t } = useTranslation('pricing')

  const { snapshot } = useSettings()

  const configured =
    snapshot?.tenant.id === workspace.tenant.id && snapshot.userId === workspace.user.id
      ? snapshot.preferences.defaultPageSize
      : 25

  const pageSize = Number.isSafeInteger(configured) ? Math.max(1, Math.min(100, configured)) : 25

  const canManage = hasNavigationPermission(workspace, {
    code: PRICING_UI_PERMISSIONS.LISTS_MANAGE,
    scope: 'TENANT'
  })

  const canViewCurrencies = hasNavigationPermission(workspace, {
    code: PRICING_UI_PERMISSIONS.CURRENCIES_VIEW,
    scope: 'TENANT'
  })

  const list = usePriceLists(
    identityKey,
    {
      page: 1,
      pageSize,
      search: '',
      status: 'ACTIVE',
      type: 'ALL'
    },
    workspace.tenant.id
  )

  const mutation = usePriceListMutation(list.refresh)

  const [search, setSearch] = useState('')

  const [editor, setEditor] = useState<Editor>(null)

  const [notice, setNotice] = useState<string | null>(null)

  const statusLock = useRef(false)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    list.setQuery((current) =>
      current.pageSize === pageSize
        ? current
        : {
            ...current,
            page: 1,
            pageSize
          }
    )
  }, [pageSize, list.setQuery])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const normalized = search.trim()

      list.setQuery((current) =>
        current.search === normalized
          ? current
          : {
              ...current,
              search: normalized,
              page: 1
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

  useEffect(() => {
    if (canViewCurrencies) return

    list.setQuery((current) => {
      if (current.currencyCode === undefined) {
        return current
      }

      const { currencyCode: _currencyCode, ...remaining } = current

      return {
        ...remaining,
        page: 1
      }
    })
  }, [canViewCurrencies, list.setQuery])

  const busy = editor !== null || mutation.saving

  const blocked = busy || list.loading || list.refreshing || Boolean(list.error)

  const filtered =
    Boolean(search.trim()) ||
    (list.query.status !== undefined && list.query.status !== 'ACTIVE') ||
    (list.query.type !== undefined && list.query.type !== 'ALL') ||
    list.query.currencyCode !== undefined

  function openCreate(): void {
    if (!canManage || blocked) return

    mutation.clearError()
    setNotice(null)

    setEditor({
      mode: 'create'
    })
  }

  function openEdit(row: PriceListRecord): void {
    if (
      !canManage ||
      blocked ||
      row.isSystemProtected ||
      row.status === 'ARCHIVED' ||
      row.status === 'EXPIRED' ||
      row.tenantId !== workspace.tenant.id
    )
      return

    mutation.clearError()
    setNotice(null)

    setEditor({
      mode: 'edit',
      row
    })
  }

  function handleSaved(saved: PriceListRecord): void {
    if (!mounted.current || saved.tenantId !== workspace.tenant.id) return

    const creating = editor?.mode === 'create'

    setEditor(null)

    setNotice(creating ? 'messages.created' : 'messages.saved')

    list.refresh()
  }

  async function changeStatus(row: PriceListRecord, status: PriceListStatus): Promise<void> {
    if (
      !canManage ||
      blocked ||
      statusLock.current ||
      row.isSystemProtected ||
      row.tenantId !== workspace.tenant.id ||
      !allowedListStatuses(row.status).includes(status)
    )
      return

    if (!window.confirm(`${row.name}\n${t(`statuses.${status}`)}\n${t('messages.confirmation')}`))
      return

    statusLock.current = true
    setNotice(null)

    try {
      await mutation.execute(async () => {
        const result = await priceListsApi.changeStatus({
          priceListId: row.id,
          version: row.version,
          status,
          reasonCode: null
        })

        if (
          !isExpectedPriceList(result, workspace.tenant.id) ||
          result.id !== row.id ||
          result.status !== status ||
          result.version !== row.version + 1
        ) {
          throw new Error('INVALID_REQUEST')
        }

        return result
      })

      if (mounted.current) {
        setNotice('messages.statusChanged')
      }
    } catch {
      if (mounted.current) {
        list.refresh()
      }
    } finally {
      statusLock.current = false
    }
  }

  async function deleteList(row: PriceListRecord): Promise<void> {
    if (!canManage || blocked || statusLock.current || row.isSystemProtected ||
        row.tenantId !== workspace.tenant.id) return
    if (!window.confirm(t('messages.deleteListConfirm', { name: row.name, count: row.itemCount }))) return
    statusLock.current = true
    setNotice(null)
    try {
      await mutation.execute(() => priceListsApi.delete({
        priceListId: row.id, version: row.version, itemCount: row.itemCount, confirmed: true
      }, workspace.tenant.id))
      if (mounted.current) setNotice('messages.listDeleted')
    } catch {
      if (mounted.current) list.refresh()
    } finally {
      statusLock.current = false
    }
  }

  function clearFilters(): void {
    if (busy) return

    setSearch('')

    list.setQuery({
      page: 1,
      pageSize: list.query.pageSize,
      search: '',
      status: 'ACTIVE',
      type: 'ALL'
    })

    mutation.clearError()
    setNotice(null)
  }

  function changeCurrency(currencyCode: string | null): void {
    if (busy) return

    list.setQuery((current) => {
      const { currencyCode: _previous, ...remaining } = current

      return {
        ...remaining,
        page: 1,

        ...(currencyCode !== null ? { currencyCode } : {})
      }
    })
  }

  return (
    <div className="space-y-2.5">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-app-lg bg-brand-soft text-brand">
            <Tags size={24} aria-hidden="true" />
          </div>

          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight text-content">
              {t('sections.priceLists')}
            </h1>

            <p className="mt-1 text-sm leading-6 text-content-secondary">{t('subtitle')}</p>
          </div>
        </div>

        {canManage && (
          <button type="button" disabled={blocked} onClick={openCreate} className={primaryButton}>
            <Plus size={18} aria-hidden="true" />

            {t('actions.newList')}
          </button>
        )}
      </header>

      <div aria-live="polite" className="min-h-0 text-xs">
        {mutation.error ? (
          <p role="alert" className="text-danger">
            {t(mutation.error)}
          </p>
        ) : notice ? (
          <p className="font-medium text-emerald-600 dark:text-emerald-300">{t(notice)}</p>
        ) : null}
      </div>

      <section
        aria-label={t('actions.search')}
        className="mb-panel mb-pro-surface space-y-2.5 rounded-app-md border border-line bg-surface p-3"
      >
        <fieldset disabled={busy} className="grid items-end gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div role="group" aria-label={t('fields.type')} className="flex flex-wrap items-center gap-1.5 lg:col-span-2">
            {(['ALL', ...PRICE_LIST_TYPES] as const).map((type) => (
              <button
                key={type}
                type="button"
                aria-pressed={(list.query.type ?? 'ALL') === type}
                onClick={() =>
                  list.setQuery((current) => ({
                    ...current,
                    page: 1,
                    type
                  }))
                }
                className={`min-h-9 rounded-app-sm px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-brand ${
                  (list.query.type ?? 'ALL') === type
                    ? 'bg-brand-soft! text-brand!'
                    : 'text-content-secondary hover:bg-surface-secondary'
                }`}
              >
                {t(`types.${type}`)}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1">
              <Search
                size={17}
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-muted"
                aria-hidden="true"
              />

              <input
                type="search"
                maxLength={120}
                value={search}
                aria-label={t('actions.search')}
                placeholder={`${t('fields.name')} / ${t('fields.code')}`}
                onChange={(event) => {
                  setSearch(event.target.value)
                  setNotice(null)
                }}
                className={`${inputClass} ps-10`}
              />
            </div>

            {filtered && (
              <button type="button" onClick={clearFilters} className={secondaryButton}>
                <X size={15} aria-hidden="true" />

                {t('actions.clear')}
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-2 block text-xs font-semibold text-content-secondary">
                {t('fields.status')}
              </span>

              <select
                value={list.query.status ?? 'ACTIVE'}
                className={inputClass}
                onChange={(event) =>
                  list.setQuery((current) => ({
                    ...current,
                    page: 1,

                    status: event.target.value as PriceListStatus
                  }))
                }
              >
                {PRICE_LIST_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {t(`statuses.${status}`)}
                  </option>
                ))}
              </select>
            </label>

            {canViewCurrencies && (
              <CurrencyPicker
                identityKey={identityKey}
                value={list.query.currencyCode ?? null}
                onChange={changeCurrency}
                disabled={busy}
                onlyActive={false}
                label={t('fields.currency')}
              />
            )}
          </div>
        </fieldset>
      </section>

      <PriceListTable
        items={list.items}
        legalEntities={workspace.legalEntities}
        total={list.total}
        page={list.query.page}
        pageSize={list.query.pageSize}
        loading={list.loading}
        refreshing={list.refreshing}
        error={list.error}
        busy={busy}
        canManage={canManage}
        onRefresh={list.refresh}

        onPageChange={(page) => {
          if (blocked) return

          list.setQuery((current) => ({
            ...current,
            page: Math.max(1, page)
          }))
        }}

        onEdit={openEdit}
        onDelete={(row) => void deleteList(row)}
        onChangeStatus={(row, status) => void changeStatus(row, status)}
      />

      {editor && canManage && (
        <PriceListEditorDialog
          editor={editor}
          identityKey={identityKey}
          workspace={workspace}
          canManage={canManage}
          onSaved={handleSaved}
          onCancel={() => setEditor(null)}
        />
      )}
    </div>
  )
}

export default function PriceListsPage(): React.JSX.Element {
  return (
    <WorkspaceLayout
      requiredPermission={{
        code: PRICING_UI_PERMISSIONS.VIEW,
        scope: 'TENANT'
      }}
    >
      {({ auth, workspace }) => {
        const identityKey = `${auth.identity.tenantId}:${auth.identity.userId}:${workspace.device.id}:${JSON.stringify([workspace.activeBranchId, workspace.permissions, workspace.moduleAccess])}`

        return <div className="space-y-2.5"><ProductCenterActions workspace={workspace}/><PageContent key={identityKey} identityKey={identityKey} workspace={workspace} /></div>
      }}
    </WorkspaceLayout>
  )
}
