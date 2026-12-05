// src/renderer/src/features/warehouses/components/WarehouseListPanel.tsx
import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, LockKeyhole, Pencil, Plus, RefreshCw, Search, Star, Trash2, Warehouse, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { WarehouseListRequest, WarehouseRecord } from '../../../../../shared/contracts/warehouses'
import { useWarehouses } from '../hooks/useWarehouseCore'

export interface WarehouseBranchScope {
  readonly legalEntityId: string
  readonly branchId: string
}

export interface WarehouseListPanelProps {
  readonly identityKey: string
  readonly scope: WarehouseBranchScope
  readonly pageSize: number
  readonly revision: number
  readonly selectedId: string | null
  readonly canCreate: boolean
  readonly canManage: boolean
  readonly canDelete: boolean
  readonly interactionLocked: boolean
  readonly onSelect: (row: WarehouseRecord) => void
  readonly onRefresh: () => void
  readonly onCreate: () => void
  readonly onEdit: (row: WarehouseRecord) => void
  readonly onDelete: (row: WarehouseRecord) => void
}

const iconButton = 'inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-content-secondary hover:bg-surface-hover hover:text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40 disabled:pointer-events-none'

function Content({
  identityKey, scope, pageSize, revision, selectedId, canCreate, canManage, canDelete,
  interactionLocked, onSelect, onRefresh, onCreate, onEdit, onDelete
}: WarehouseListPanelProps): React.JSX.Element {
  const { t, i18n } = useTranslation('warehouses')
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const size = Number.isSafeInteger(pageSize) ? Math.max(1, Math.min(100, pageSize)) : 25

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(draft.trim())
      setPage(1)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [draft])

  const query: WarehouseListRequest = { ...scope, page, pageSize: size, search }
  const data = useWarehouses(identityKey, query, revision)
  const pages = Math.max(1, Math.ceil(data.total / size))
  const pending = data.loading || draft.trim() !== search
  const blocked = pending || !!data.error || interactionLocked
  const rtl = i18n.dir() === 'rtl'
  const Previous = rtl ? ArrowRight : ArrowLeft
  const Next = rtl ? ArrowLeft : ArrowRight

  useEffect(() => {
    if (!data.loading && !data.error && page > pages) setPage(pages)
  }, [data.loading, data.error, page, pages])

  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface" aria-label={t('sections.warehouses')}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
        <div className="flex min-w-0 items-center gap-2">
          <Warehouse size={19} className="shrink-0 text-content-secondary" aria-hidden="true" />
          <h2 className="font-semibold">{t('sections.warehouses')}</h2>
          {!pending && !data.error && <span className="rounded-md bg-surface-secondary px-2 py-0.5 text-xs tabular-nums text-content-secondary">{data.total}</span>}
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" title={t('actions.refresh')} aria-label={t('actions.refresh')}
            disabled={interactionLocked || pending} className={iconButton}
            onClick={() => { data.refresh(); onRefresh() }}>
            <RefreshCw size={17} aria-hidden="true" className={pending ? 'motion-safe:animate-spin' : ''} />
          </button>
          {canCreate && (
            <button type="button" onClick={onCreate} disabled={interactionLocked}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-brand px-3 text-sm font-semibold text-on-brand hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50">
              <Plus size={17} aria-hidden="true" /> {t('actions.newWarehouse')}
            </button>
          )}
        </div>
      </header>
      <div className="p-3">
        <div className="flex min-h-10 items-center gap-2 rounded-lg border border-line bg-field px-3 focus-within:border-line-strong">
          <Search size={17} className="shrink-0 text-content-muted" aria-hidden="true" />
          <input type="search" aria-label={t('actions.search')} placeholder={t('placeholders.searchWarehouses')}
            value={draft} maxLength={120} disabled={interactionLocked}
            onChange={event => setDraft(event.target.value)}
            className="min-w-0 flex-1 bg-transparent py-2 text-sm text-content outline-none placeholder:text-content-muted disabled:opacity-50" />
          {draft.length > 0 && (
            <button type="button" title={t('actions.clear')} aria-label={t('actions.clear')} className={iconButton}
              disabled={interactionLocked} onClick={() => { setDraft(''); setSearch(''); setPage(1) }}>
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      <div aria-busy={pending}>
        {data.error ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 px-4 py-6 text-sm text-danger">
            {t(data.error)}
            <button type="button" className={iconButton} disabled={interactionLocked}
              title={t('actions.refresh')} aria-label={t('actions.refresh')} onClick={data.refresh}><RefreshCw size={17} aria-hidden="true" /></button>
          </div>
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {data.items.map(row => (
              <li key={row.id} className={`flex min-w-0 items-center gap-1 px-2 py-1.5 ${selectedId === row.id ? 'bg-brand-soft/60' : 'hover:bg-surface-secondary/60'}`}>
                <button type="button" disabled={blocked} aria-pressed={selectedId === row.id} onClick={() => onSelect(row)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-start focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-default">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-content-secondary"><Warehouse size={19} aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold" title={row.name}>{row.name}</span>
                      {row.isDefault && <span title={t('ui.defaultWarehouse')}><Star size={14} className="shrink-0 text-brand" aria-label={t('ui.defaultWarehouse')} /></span>}
                      {row.isSystemProtected && <span title={t('ui.protected')}><LockKeyhole size={14} className="shrink-0 text-content-muted" aria-label={t('ui.protected')} /></span>}
                    </span>
                    <bdi className="block truncate text-xs text-content-muted">{row.code}</bdi>
                  </span>
                </button>
                <div className="flex shrink-0 items-center gap-0.5">
                  {canManage && !row.isSystemProtected && ['DRAFT', 'ACTIVE', 'PAUSED'].includes(row.status) && (
                    <button type="button" className={iconButton} disabled={blocked}
                      aria-label={t('ui.editWarehouse', { name: row.name })} title={t('actions.edit')} onClick={() => onEdit(row)}>
                      <Pencil size={16} aria-hidden="true" />
                    </button>
                  )}
                  {canDelete && !row.isSystemProtected && (
                    <button type="button" className={iconButton + ' hover:text-danger'} disabled={blocked}
                      aria-label={t('ui.deleteWarehouse', { name: row.name })} title={t('ui.delete')} onClick={() => onDelete(row)}>
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {!pending && !data.error && data.items.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-content-secondary">
            <Warehouse size={32} strokeWidth={1.3} aria-hidden="true" /><span>{t('messages.emptyWarehouses')}</span>
          </div>
        )}
        {pending && <p role="status" className="px-4 py-3 text-xs text-content-muted">{t('messages.loading')}</p>}
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2 text-xs text-content-secondary">
        <span>{t('table.showing', { from: data.items.length ? (page - 1) * size + 1 : 0, to: data.items.length ? (page - 1) * size + data.items.length : 0, total: data.total })}</span>
        <div className="flex items-center gap-1">
          <button type="button" title={t('table.previous')} aria-label={t('table.previous')} className={iconButton}
            disabled={blocked || page <= 1} onClick={() => setPage(n => n - 1)}><Previous size={16} aria-hidden="true" /></button>
          <span className="tabular-nums">{t('table.pageOf', { page, pages })}</span>
          <button type="button" title={t('table.next')} aria-label={t('table.next')} className={iconButton}
            disabled={blocked || page >= pages} onClick={() => setPage(n => n + 1)}><Next size={16} aria-hidden="true" /></button>
        </div>
      </footer>
    </section>
  )
}

export default function WarehouseListPanel(props: WarehouseListPanelProps): React.JSX.Element {
  return <Content key={JSON.stringify([props.identityKey, props.scope.legalEntityId, props.scope.branchId, props.pageSize])} {...props} />
}
