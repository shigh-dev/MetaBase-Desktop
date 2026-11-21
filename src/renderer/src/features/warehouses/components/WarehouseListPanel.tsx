import { useEffect, useMemo, useState } from 'react'
import { FilterX, Plus, RefreshCw, Warehouse as WarehouseIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  WAREHOUSE_STATUSES, WAREHOUSE_TYPES
} from '../../../../../shared/contracts/warehouses'
import type {
  WarehouseListRequest, WarehouseRecord, WarehouseStatus, WarehouseType
} from '../../../../../shared/contracts/warehouses'
import { useWarehouses } from '../hooks/useWarehouseCore'

export interface WarehouseBranchScope {
  readonly legalEntityId: string
  readonly branchId: string
}

export interface WarehouseListPanelProps {
  readonly identityKey: string
  readonly scope: WarehouseBranchScope | null
  readonly pageSize?: number
  readonly revision?: number
  readonly selectedId?: string | null
  readonly canManage: boolean
  readonly canManageStatus: boolean
  readonly onSelect: (warehouse: WarehouseRecord) => void
  readonly onCreate?: () => void
  readonly onEdit?: (warehouse: WarehouseRecord) => void
  readonly onChangeStatus?: (warehouse: WarehouseRecord) => void
}

const control = 'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand'
const button = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line px-4 text-sm font-medium text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

export default function WarehouseListPanel({
  identityKey, scope, pageSize = 25, revision = 0, selectedId,
  canManage, canManageStatus, onSelect, onCreate, onEdit, onChangeStatus
}: WarehouseListPanelProps): React.JSX.Element {
  const { t } = useTranslation('warehouses')
  const size = Number.isSafeInteger(pageSize) ? Math.max(1, Math.min(100, pageSize)) : 25
  const [draftSearch, setDraftSearch] = useState('')
  const [search, setSearch] = useState('')
  const [type, setType] = useState<WarehouseType | 'ALL'>('ALL')
  const [status, setStatus] = useState<WarehouseStatus | 'ALL'>('ALL')
  const [page, setPage] = useState(1)
  const branchKey = scope ? `${scope.legalEntityId}:${scope.branchId}` : ''

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const term = draftSearch.trim()
      setSearch((old) => old === term ? old : term)
      setPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [draftSearch])

  useEffect(() => { setPage(1) }, [identityKey, branchKey, size])

  const query = useMemo<WarehouseListRequest | null>(() => scope ? ({
    page, pageSize: size,
    legalEntityId: scope.legalEntityId,
    branchId: scope.branchId,
    search, type, status
  }) : null, [branchKey, page, search, size, status, type])
  const data = useWarehouses(identityKey, query, revision)
  const pages = Math.max(1, Math.ceil(data.total / size))
  const clearFilters = (): void => {
    setDraftSearch('')
    setSearch('')
    setType('ALL')
    setStatus('ALL')
    setPage(1)
  }

  return (
    <section className="space-y-4 rounded-2xl border border-line bg-surface p-4 sm:p-5" aria-label={t('sections.warehouses')}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <WarehouseIcon size={21} className="text-brand" aria-hidden="true" />
          <h2 className="text-lg font-bold text-content">{t('sections.warehouses')}</h2>
        </div>
        {canManage && onCreate && scope && (
          <button type="button" onClick={onCreate} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-brand">
            <Plus size={17} aria-hidden="true" />{t('actions.newWarehouse')}
          </button>
        )}
      </header>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="block sm:col-span-2">
          <span className="mb-1.5 block text-xs font-semibold text-content-secondary">{t('actions.search')}</span>
          <input type="search" maxLength={120} value={draftSearch}
            onChange={(event) => setDraftSearch(event.target.value)} className={control}
            placeholder={t('placeholders.searchWarehouses')} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-content-secondary">{t('fields.type')}</span>
          <select className={control} value={type} onChange={(event) => { setType(event.target.value as WarehouseType | 'ALL'); setPage(1) }}>
            <option value="ALL">{t('types.ALL')}</option>
            {WAREHOUSE_TYPES.map((item) => <option key={item} value={item}>{t(`types.${item}`)}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-content-secondary">{t('fields.status')}</span>
          <select className={control} value={status} onChange={(event) => { setStatus(event.target.value as WarehouseStatus | 'ALL'); setPage(1) }}>
            <option value="ALL">{t('statuses.ALL')}</option>
            {WAREHOUSE_STATUSES.map((item) => <option key={item} value={item}>{t(`statuses.${item}`)}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={clearFilters} className={button}><FilterX size={16} aria-hidden="true" />{t('actions.clear')}</button>
        <button type="button" onClick={data.refresh} disabled={!scope || data.loading} className={button}><RefreshCw size={16} aria-hidden="true" />{t('actions.refresh')}</button>
      </div>
      {!scope ? (
        <p role="status" className="rounded-xl bg-surface-secondary p-6 text-center text-sm text-content-secondary">{t('messages.selectBranch')}</p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-start text-sm">
              <thead className="bg-surface-secondary text-xs text-content-secondary">
                <tr>
                  <th scope="col" className="p-3 text-start">{t('fields.code')}</th>
                  <th scope="col" className="p-3 text-start">{t('fields.name')}</th>
                  <th scope="col" className="p-3 text-start">{t('fields.type')}</th>
                  <th scope="col" className="p-3 text-start">{t('fields.status')}</th>
                  <th scope="col" className="p-3 text-start">{t('fields.version')}</th>
                  <th scope="col" className="p-3 text-start">{t('table.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.items.map((row) => (
                  <tr key={row.id} className={selectedId === row.id ? 'bg-brand-soft/30' : ''}>
                    <td dir="ltr" className="p-3 text-start font-mono text-xs text-content">{row.code}</td>
                    <td className="p-3 font-medium text-content">{row.name}{row.isDefault && <span className="ms-2 rounded-lg bg-brand-soft px-2 py-1 text-xs text-brand">{t('fields.isDefault')}</span>}</td>
                    <td className="p-3 text-content-secondary">{t(`types.${row.type}`)}</td>
                    <td className="p-3 text-content-secondary">{t(`statuses.${row.status}`)}</td>
                    <td className="p-3 tabular-nums text-content-secondary">{row.version}</td>
                    <td className="p-3"><div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => onSelect(row)} className={button} aria-pressed={selectedId === row.id}>{t('actions.view')}</button>
                      {canManage && onEdit && !row.isSystemProtected && row.status !== 'ARCHIVED' && row.status !== 'CLOSED' && (
                        <button type="button" onClick={() => onEdit(row)} className={button}>{t('actions.edit')}</button>
                      )}
                      {canManageStatus && onChangeStatus && !row.isSystemProtected && row.status !== 'ARCHIVED' && (
                        <button type="button" onClick={() => onChangeStatus(row)} className={button}>{t('actions.changeStatus')}</button>
                      )}
                    </div></td>
                  </tr>
                ))}
                {!data.loading && !data.error && data.items.length === 0 && <tr><td colSpan={6} className="p-7 text-center text-content-secondary">{t('messages.emptyWarehouses')}</td></tr>}
              </tbody>
            </table>
          </div>
          {data.loading && <p role="status" className="p-4 text-sm text-content-secondary">{t('messages.loading')}</p>}
          {data.error && <p role="alert" className="p-4 text-sm text-danger">{t(data.error)}</p>}
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-3">
            <span className="text-xs text-content-secondary">{t('table.showing', { from: data.total ? (page - 1) * size + 1 : 0, to: Math.min(page * size, data.total), total: data.total })}</span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={data.loading || page <= 1} onClick={() => setPage((n) => Math.max(1, n - 1))} className={button}>{t('table.previous')}</button>
              <span className="text-xs tabular-nums text-content-secondary">{t('table.pageOf', { page, pages })}</span>
              <button type="button" disabled={data.loading || page >= pages} onClick={() => setPage((n) => Math.min(pages, n + 1))} className={button}>{t('table.next')}</button>
            </div>
          </footer>
        </div>
      )}
    </section>
  )
}
