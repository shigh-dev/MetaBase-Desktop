// src/renderer/src/features/pricing/pages/PriceListDetailsPage.tsx
// Real PriceListItem workbench: product price CRUD, lifecycle and pagination.

import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { ArrowLeft, Plus, RefreshCw, Tag } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'
import type {
  PriceListRecord, PriceListItemRecord, PriceListItemStatus
} from '../../../../../shared/contracts/pricing'
import { PRICE_LIST_ITEM_STATUSES } from '../../../../../shared/contracts/pricing'
import { hasNavigationPermission } from '../../../app/navigation/registry'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { useSettings } from '../../settings/SettingsProvider'
import { ensurePricingTranslations } from '../routes'
import { PRICING_UI_PERMISSIONS } from '../navigation'
import { priceListsApi, usePriceListMutation } from '../hooks/usePriceLists'
import { priceItemsApi, scaledToDecimal, usePriceItems } from '../hooks/usePriceItems'
import { pricingErrorKey } from '../hooks/usePricing'
import PriceListItemForm from '../components/PriceListItemForm'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const inputClass = 'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand'

type Editor = { mode: 'new' } | { mode: 'edit'; row: PriceListItemRecord } | null

function nextStatuses(status: PriceListItemStatus): readonly PriceListItemStatus[] {
  switch (status) {
    case 'DRAFT': return ['ACTIVE', 'ARCHIVED']
    case 'ACTIVE': return ['SUSPENDED', 'SUPERSEDED']
    case 'SUSPENDED': return ['ACTIVE', 'SUPERSEDED', 'ARCHIVED']
    case 'SUPERSEDED': return ['ARCHIVED']
    case 'ARCHIVED': return []
  }
}

function ItemsContent({
  identityKey, workspace, priceList, reloadList
}: {
  identityKey: string
  workspace: WorkspaceContextResult
  priceList: PriceListRecord
  reloadList: () => void
}): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')
  const navigate = useNavigate()
  const { snapshot } = useSettings()
  const initialPageSize = snapshot?.preferences.defaultPageSize ?? 25
  const pageSize = Number.isSafeInteger(initialPageSize)
    ? Math.max(1, Math.min(100, initialPageSize)) : 25
  const canManage = hasNavigationPermission(workspace, {
    code: PRICING_UI_PERMISSIONS.ITEMS_MANAGE, scope: 'TENANT'
  })
  const canWrite = canManage && !priceList.isSystemProtected &&
    !['ARCHIVED', 'EXPIRED'].includes(priceList.status)
  const [editor, setEditor] = useState<Editor>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const state = usePriceItems(`${identityKey}:${priceList.id}`, {
    priceListId: priceList.id, page: 1, pageSize, status: 'ALL'
  })
  const mutation = usePriceListMutation(() => {
    state.refresh()
    reloadList()
  })

  useEffect(() => {
    state.setQuery((old) => old.pageSize === pageSize
      ? old : { ...old, page: 1, pageSize })
  }, [pageSize, state.setQuery])

  const handleSaved = (_row: PriceListItemRecord): void => {
    setNotice(editor?.mode === 'new' ? 'messages.created' : 'messages.saved')
    setEditor(null)
    state.refresh()
    reloadList()
  }
  const changeStatus = async (row: PriceListItemRecord, status: PriceListItemStatus) => {
    if (!canWrite || mutation.saving) return
    if (status === 'ACTIVE' && priceList.status !== 'ACTIVE') return
    if (!window.confirm(t('messages.confirmation'))) return
    setNotice(null)
    try {
      await mutation.execute(() => priceItemsApi.changeStatus({
        priceListId: priceList.id,
        priceListItemId: row.id,
        version: row.version,
        status,
        reason: 'MANUAL', reasonDetail: null
      }))
      setNotice('messages.statusChanged')
    } catch {
      // Error is shown through mutation state.
    }
  }
  const totalPages = Math.max(1, Math.ceil(state.total / state.query.pageSize))
  const first = state.total === 0 ? 0 : (state.query.page - 1) * state.query.pageSize + 1
  const last = Math.min(state.total, state.query.page * state.query.pageSize)
  const locale = i18n.language.startsWith('ps') ? 'ps-AF' :
    i18n.language.startsWith('en') ? 'en-US' : 'fa-AF'
  const date = (iso: string | null) => {
    if (!iso) return '—'
    const d = new Date(iso)
    return Number.isFinite(d.getTime()) ?
      new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(d) : '—'
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <Tag size={22} aria-hidden="true"/>
          </div>
          <div>
            <h1 className="text-2xl font-bold text-content">{priceList.name}</h1>
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-content-secondary">
              <code>{priceList.code}</code><span>{priceList.currencyCode}</span>
              <span>{t(`types.${priceList.type}`)}</span>
              <span>{t(`statuses.${priceList.status}`)}</span>
              <span>{t('fields.itemCount')}: {priceList.itemCount}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => navigate('/pricing/price-lists')}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm">
            <ArrowLeft size={17} aria-hidden="true"/>{t('actions.back')}
          </button>
          <button type="button" onClick={() => { state.refresh(); reloadList() }}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm">
            <RefreshCw size={17} aria-hidden="true"/>{t('actions.refresh')}
          </button>
          {canWrite && <button type="button" onClick={() => { setNotice(null); setEditor({ mode: 'new' }) }}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white">
            <Plus size={17} aria-hidden="true"/>{t('actions.addItem')}
          </button>}
        </div>
      </header>
      {priceList.status !== 'ACTIVE' && <p className="rounded-xl border border-line bg-surface p-4 text-sm text-content-secondary">
        {t('fields.priceList')}: {t(`statuses.${priceList.status}`)} — {t('messages.noPrice')}
      </p>}
      {notice && <p role="status" className="rounded-xl border border-line bg-surface p-3 text-sm">{t(notice)}</p>}
      {mutation.error && <p role="alert" className="rounded-xl border border-line bg-surface p-3 text-sm text-danger">{t(mutation.error)}</p>}
      {editor && <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="mb-5 text-lg font-bold">{t(editor.mode === 'new' ? 'actions.addItem' : 'actions.edit')}</h2>
        <PriceListItemForm
          key={editor.mode === 'new' ? `${priceList.id}:new` : `${editor.row.id}:${editor.row.version}`}
          priceList={priceList} identityKey={identityKey}
          initial={editor.mode === 'edit' ? editor.row : null} canManage={canWrite}
          onSaved={handleSaved} onCancel={() => setEditor(null)}/>
      </section>}
      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <label className="block max-w-xs">
          <span className="mb-2 block text-xs font-semibold text-content-secondary">{t('fields.status')}</span>
          <select className={inputClass} value={state.query.status ?? 'ALL'}
            onChange={(event) => state.setQuery((old) => ({ ...old, page: 1,
              status: event.target.value as PriceListItemStatus | 'ALL' }))}>
            <option value="ALL">{t('statuses.ALL')}</option>
            {PRICE_LIST_ITEM_STATUSES.map((status) => <option key={status} value={status}>{t(`statuses.${status}`)}</option>)}
          </select>
        </label>
      </section>
      <section className="overflow-hidden rounded-2xl border border-line bg-surface" aria-busy={state.loading}>
        {state.loading ? <p role="status" className="p-8 text-center text-sm text-content-secondary">{t('table.loading')}</p> :
          state.error ? <div className="space-y-3 p-8">
            <p role="alert" className="text-sm text-danger">{t(state.error)}</p>
            <button type="button" onClick={state.refresh} className="rounded-xl border border-line px-4 py-2 text-sm">{t('actions.retry')}</button>
          </div> : state.items.length === 0 ?
            <p className="p-8 text-center text-sm text-content-secondary">{t('table.empty')}</p> :
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] border-collapse text-sm">
                <caption className="sr-only">{t('sections.items')}</caption>
                <thead className="border-b border-line bg-surface-secondary text-xs text-content-secondary">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-start">{t('fields.product')}</th>
                    <th scope="col" className="px-4 py-3 text-start">{t('fields.unit')}</th>
                    <th scope="col" className="px-4 py-3 text-start">{t('fields.unitPrice')}</th>
                    <th scope="col" className="px-4 py-3 text-start">{t('fields.minimumQuantity')}</th>
                    <th scope="col" className="px-4 py-3 text-start">{t('fields.status')}</th>
                    <th scope="col" className="px-4 py-3 text-start">{t('fields.effectiveFrom')}</th>
                    <th scope="col" className="px-4 py-3 text-start">{t('table.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {state.items.map((row) => <tr key={row.id} className="hover:bg-surface-secondary/60">
                    <td className="px-4 py-4 align-top">
                      <p className="font-semibold text-content">{row.productName}</p>
                      <code dir="ltr" className="text-xs text-content-muted">{row.productCode}</code>
                      {row.variantName && <p className="mt-1 text-xs text-content-secondary">{row.variantName}</p>}
                    </td>
                    <td className="px-4 py-4 align-top text-content-secondary">{row.unitName}</td>
                    <td className="px-4 py-4 align-top font-semibold tabular-nums text-content">
                      <code dir="ltr">{scaledToDecimal(row.unitPriceScaled, row.unitPriceScale)} {row.currencyCode}</code>
                    </td>
                    <td className="px-4 py-4 align-top tabular-nums text-content-secondary">
                      {scaledToDecimal(row.minimumQuantityScaled, row.quantityScale)}
                    </td>
                    <td className="px-4 py-4 align-top text-content-secondary">{t(`statuses.${row.status}`)}</td>
                    <td className="px-4 py-4 align-top text-xs text-content-secondary">
                      {date(row.effectiveFrom)}{row.effectiveUntil ? ` — ${date(row.effectiveUntil)}` : ''}
                    </td>
                    <td className="px-4 py-4 align-top"><div className="flex flex-wrap gap-2">
                      {canWrite && row.status !== 'ARCHIVED' && row.status !== 'SUPERSEDED' &&
                        <button type="button" disabled={mutation.saving} onClick={() => setEditor({ mode: 'edit', row })}
                          className="min-h-9 rounded-lg border border-line px-3 text-xs disabled:opacity-50">{t('actions.edit')}</button>}
                      {canWrite && nextStatuses(row.status).filter((status) =>
                        status !== 'ACTIVE' || priceList.status === 'ACTIVE'
                      ).map((status) => <button key={status} type="button"
                        disabled={mutation.saving} onClick={() => void changeStatus(row, status)}
                        className={`min-h-9 rounded-lg border border-line px-3 text-xs disabled:opacity-50 ${status === 'ARCHIVED' ? 'text-danger' : ''}`}>
                        {t(`statuses.${status}`)}
                      </button>)}
                    </div></td>
                  </tr>)}
                </tbody>
              </table>
            </div>}
        <footer className="flex items-center justify-between gap-3 border-t border-line p-3 text-xs text-content-secondary">
          <span>{t('table.showing', { from: first, to: last, total: state.total })}</span>
          <div className="flex gap-2">
            <button type="button" disabled={state.loading || state.query.page <= 1}
              onClick={() => state.setQuery((old) => ({ ...old, page: old.page - 1 }))}
              className="rounded-lg border border-line px-3 py-2 disabled:opacity-40">{t('table.previous')}</button>
            <span className="px-2 py-2">{t('table.pageOf', { page: state.query.page, pages: totalPages })}</span>
            <button type="button" disabled={state.loading || state.query.page >= totalPages}
              onClick={() => state.setQuery((old) => ({ ...old, page: old.page + 1 }))}
              className="rounded-lg border border-line px-3 py-2 disabled:opacity-40">{t('table.next')}</button>
          </div>
        </footer>
      </section>
    </div>
  )
}

function PriceListDetailContent({ identityKey, workspace }: {
  identityKey: string; workspace: WorkspaceContextResult
}): React.JSX.Element {
  const { t } = useTranslation('pricing')
  const navigate = useNavigate()
  const { priceListId } = useParams<{ priceListId?: string }>()
  const [list, setList] = useState<PriceListRecord | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision((n) => n + 1), [])

  useEffect(() => {
    let cancelled = false
    setList(null)
    setError(null)
    if (!priceListId || !UUID.test(priceListId)) {
      setError('errors.notFound')
      setLoading(false)
      return () => { cancelled = true }
    }
    setLoading(true)
    void priceListsApi.get({ priceListId }).then((result) => {
      if (!cancelled) {
        if (result) setList(result)
        else setError('errors.notFound')
      }
    }).catch((caught: unknown) => {
      if (!cancelled) setError(pricingErrorKey(caught))
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [identityKey, priceListId, revision])

  if (loading) return <p role="status" className="rounded-xl border border-line bg-surface p-8 text-sm text-content-secondary">{t('table.loading')}</p>
  if (error || !list) return <div className="space-y-3 rounded-xl border border-line bg-surface p-6">
    <p role="alert" className="text-sm text-danger">{t(error ?? 'errors.notFound')}</p>
    <button type="button" onClick={() => navigate('/pricing/price-lists')}
      className="rounded-lg border border-line px-4 py-2 text-sm">{t('actions.back')}</button>
  </div>

  return <ItemsContent key={`${identityKey}:${list.id}`} identityKey={identityKey}
    workspace={workspace} priceList={list} reloadList={refresh}/>
}

export default function PriceListDetailsPage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    ensurePricingTranslations()
    setReady(true)
  }, [])
  if (!ready) return null
  return <WorkspaceLayout requiredPermission={{
    code: PRICING_UI_PERMISSIONS.VIEW, scope: 'TENANT'
  }}>
    {({ auth, workspace }) => <PriceListDetailContent
      key={`${auth.identity.tenantId}:${auth.identity.userId}`}
      identityKey={`${auth.identity.tenantId}:${auth.identity.userId}`}
      workspace={workspace}/>}
  </WorkspaceLayout>
}
