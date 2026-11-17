// src/renderer/src/features/pricing/pages/PriceListsPage.tsx
// End-to-end PriceList management: RPC-backed list, forms and lifecycle.

import { useEffect, useState } from 'react'
import { ListFilter, Plus, RefreshCw, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'
import type {
  PriceListRecord,
  PriceListStatus,
  PriceListType
} from '../../../../../shared/contracts/pricing'
import {
  PRICE_LIST_STATUSES,
  PRICE_LIST_TYPES
} from '../../../../../shared/contracts/pricing'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { useSettings } from '../../settings/SettingsProvider'
import { hasNavigationPermission } from '../../../app/navigation/registry'
import { ensurePricingTranslations } from '../routes'
import { PRICING_UI_PERMISSIONS } from '../navigation'
import CurrencyPicker from '../components/CurrencyPicker'
import PriceListForm from '../components/PriceListForm'
import PriceListTable from '../components/PriceListTable'
import {
  priceListsApi,
  usePriceListMutation,
  usePriceLists
} from '../hooks/usePriceLists'

const inputClass =
  'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand'

type Editor = { readonly mode: 'create' } |
  { readonly mode: 'edit'; readonly row: PriceListRecord } |
  null

interface PageContentProps {
  readonly identityKey: string
  readonly workspace: WorkspaceContextResult
}

function PageContent({ identityKey, workspace }: PageContentProps): React.JSX.Element {
  const { t } = useTranslation('pricing')
  const { snapshot } = useSettings()
  const configured = snapshot?.preferences.defaultPageSize ?? 25
  const pageSize = Number.isSafeInteger(configured)
    ? Math.max(1, Math.min(100, configured)) : 25

  const canManage = hasNavigationPermission(workspace, {
    code: PRICING_UI_PERMISSIONS.LISTS_MANAGE, scope: 'TENANT'
  })
  const canViewCurrencies = hasNavigationPermission(workspace, {
    code: PRICING_UI_PERMISSIONS.CURRENCIES_VIEW, scope: 'TENANT'
  })

  const list = usePriceLists(identityKey, {
    page: 1, pageSize, search: '', status: 'ALL', type: 'ALL'
  })
  const mutation = usePriceListMutation(list.refresh)
  const [search, setSearch] = useState('')
  const [editor, setEditor] = useState<Editor>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    list.setQuery((current) => current.pageSize === pageSize
      ? current : { ...current, page: 1, pageSize }
    )
  }, [pageSize, list.setQuery])

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      const value = search.trim()
      list.setQuery((current) => current.search === value
        ? current : { ...current, search: value, page: 1 }
      )
    }, 300)
    return () => window.clearTimeout(timeout)
  }, [search, list.setQuery])

  const handleSaved = (_saved: PriceListRecord): void => {
    setEditor(null)
    setNotice(editor?.mode === 'create' ? 'messages.created' : 'messages.saved')
    list.refresh()
  }

  const changeStatus = async (
    row: PriceListRecord,
    status: PriceListStatus
  ): Promise<void> => {
    if (!canManage || mutation.saving) return
    if (!window.confirm(t('messages.confirmation'))) return
    setNotice(null)
    try {
      await mutation.execute(() => priceListsApi.changeStatus({
        priceListId: row.id,
        version: row.version,
        status,
        reasonCode: null
      }))
      setNotice('messages.statusChanged')
    } catch {
      // Mutation owns the RPC error; existing data remains visible.
    }
  }

  const clearFilters = (): void => {
    setSearch('')
    list.setQuery((current) => ({
      ...current, page: 1, search: '', status: 'ALL',
      type: 'ALL', currencyCode: undefined
    }))
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <ListFilter size={24} aria-hidden="true"/>
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-content">
              {t('sections.priceLists')}
            </h1>
            <p className="mt-2 text-sm leading-7 text-content-secondary">
              {t('subtitle')}
            </p>
          </div>
        </div>
        {canManage && (
          <button type="button" onClick={() => {
            setEditor({ mode: 'create' })
            setNotice(null)
          }} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white">
            <Plus size={18} aria-hidden="true"/>{t('actions.newList')}
          </button>
        )}
      </header>

      {notice && (
        <p role="status" className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-content">
          {t(notice)}
        </p>
      )}
      {mutation.error && (
        <p role="alert" className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-danger">
          {t(mutation.error)}
        </p>
      )}

      {editor && (
        <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6" aria-label={t('sections.priceLists')}>
          <h2 className="mb-6 text-lg font-bold text-content">
            {t(editor.mode === 'create' ? 'actions.newList' : 'actions.edit')}
          </h2>
          <PriceListForm
            key={editor.mode === 'create' ? 'new' : `${editor.row.id}:${editor.row.version}`}
            priceList={editor.mode === 'edit' ? editor.row : null}
            identityKey={identityKey}
            canManage={canManage}
            onSaved={handleSaved}
            onCancel={() => setEditor(null)}
          />
        </section>
      )}

      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <label className="block xl:col-span-2">
            <span className="mb-2 block text-xs font-semibold text-content-secondary">{t('actions.search')}</span>
            <div className="relative">
              <Search size={17} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-muted"/>
              <input className={`${inputClass} ps-10`} type="search"
                maxLength={120} value={search} onChange={(event) => setSearch(event.target.value)}
                placeholder={`${t('fields.code')} / ${t('fields.name')}`}/>
            </div>
          </label>
          <label className="block">
            <span className="mb-2 block text-xs font-semibold text-content-secondary">{t('fields.status')}</span>
            <select className={inputClass} value={list.query.status ?? 'ALL'}
              onChange={(event) => list.setQuery((current) => ({
                ...current, page: 1,
                status: event.target.value as PriceListStatus | 'ALL'
              }))}>
              <option value="ALL">{t('statuses.ALL')}</option>
              {PRICE_LIST_STATUSES.map((status) => (
                <option key={status} value={status}>{t(`statuses.${status}`)}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-2 block text-xs font-semibold text-content-secondary">{t('fields.type')}</span>
            <select className={inputClass} value={list.query.type ?? 'ALL'}
              onChange={(event) => list.setQuery((current) => ({
                ...current, page: 1,
                type: event.target.value as PriceListType | 'ALL'
              }))}>
              <option value="ALL">{t('types.ALL')}</option>
              {PRICE_LIST_TYPES.map((type) => (
                <option key={type} value={type}>{t(`types.${type}`)}</option>
              ))}
            </select>
          </label>
          {canViewCurrencies && (
            <CurrencyPicker
              identityKey={identityKey}
              value={list.query.currencyCode ?? null}
              onChange={(currencyCode) => list.setQuery((current) => ({
                ...current, page: 1, currencyCode: currencyCode ?? undefined
              }))}
              onlyActive={false}
              label={t('fields.currency')}
            />
          )}
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={clearFilters}
            className="min-h-10 rounded-xl border border-line px-4 text-xs font-semibold text-content">
            {t('actions.clear')}
          </button>
          <button type="button" onClick={list.refresh}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line px-4 text-xs font-semibold text-content">
            <RefreshCw size={15} aria-hidden="true"/>{t('actions.refresh')}
          </button>
        </div>
      </section>

      <PriceListTable
        items={list.items}
        total={list.total}
        page={list.query.page}
        pageSize={list.query.pageSize}
        loading={list.loading}
        error={list.error}
        busy={mutation.saving}
        canManage={canManage}
        onRefresh={list.refresh}
        onPageChange={(page) => list.setQuery((current) => ({ ...current, page }))}
        onEdit={(row) => {
          setEditor({ mode: 'edit', row })
          setNotice(null)
        }}
        onChangeStatus={(row, status) => void changeStatus(row, status)}
      />
    </div>
  )
}

export default function PriceListsPage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    ensurePricingTranslations()
    setReady(true)
  }, [])
  if (!ready) return null

  return (
    <WorkspaceLayout requiredPermission={{
      code: PRICING_UI_PERMISSIONS.VIEW, scope: 'TENANT'
    }}>
      {({ auth, workspace }) => (
        <PageContent
          key={`${auth.identity.tenantId}:${auth.identity.userId}`}
          identityKey={`${auth.identity.tenantId}:${auth.identity.userId}`}
          workspace={workspace}
        />
      )}
    </WorkspaceLayout>
  )
}
