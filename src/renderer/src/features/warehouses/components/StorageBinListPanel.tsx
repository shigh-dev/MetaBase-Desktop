import { useEffect, useMemo, useState } from 'react'
import { Layers, Plus, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { STORAGE_BIN_STATUSES, STORAGE_BIN_TYPES } from '../../../../../shared/contracts/storage-bins'
import type {
  StorageBinListRequest, StorageBinRecord, StorageBinStatus, StorageBinType
} from '../../../../../shared/contracts/storage-bins'
import type { StorageLocationRecord } from '../../../../../shared/contracts/storage-locations'
import type { WarehouseRecord } from '../../../../../shared/contracts/warehouses'
import { useWarehouseBins } from '../hooks/useWarehouseBins'

export interface StorageBinListPanelProps {
  readonly identityKey: string
  readonly warehouse: WarehouseRecord | null
  readonly location: StorageLocationRecord | null
  readonly pageSize?: number
  readonly revision?: number
  readonly selectedId?: string | null
  readonly canView: boolean
  readonly canManage: boolean
  readonly canManageStatus: boolean
  readonly onSelect: (bin: StorageBinRecord) => void
  readonly onCreate?: () => void
  readonly onEdit?: (bin: StorageBinRecord) => void
  readonly onChangeStatus?: (bin: StorageBinRecord) => void
}

const control = 'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand'
const button = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line px-3 text-xs font-semibold text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

export default function StorageBinListPanel({
  identityKey, warehouse, location, pageSize = 25, revision = 0,
  selectedId, canView, canManage, canManageStatus, onSelect, onCreate, onEdit, onChangeStatus
}: StorageBinListPanelProps): React.JSX.Element {
  const { t } = useTranslation('warehouses')
  const size = Number.isSafeInteger(pageSize) ? Math.max(1, Math.min(100, pageSize)) : 25
  const [draftSearch, setDraftSearch] = useState('')
  const [search, setSearch] = useState('')
  const [type, setType] = useState<StorageBinType | 'ALL'>('ALL')
  const [status, setStatus] = useState<StorageBinStatus | 'ALL'>('ALL')
  const [page, setPage] = useState(1)
  const parentValid = Boolean(warehouse && location && location.warehouseId === warehouse.id &&
    location.tenantId === warehouse.tenantId && location.branchId === warehouse.branchId)
  const locationId = parentValid ? location!.id : ''

  useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(draftSearch.trim()); setPage(1) }, 300)
    return () => window.clearTimeout(timer)
  }, [draftSearch])
  useEffect(() => {
    setPage(1); setDraftSearch(''); setSearch(''); setType('ALL'); setStatus('ALL')
  }, [identityKey, locationId])

  const query = useMemo<StorageBinListRequest | null>(() => canView && parentValid && warehouse && location ? ({
    warehouseId: warehouse.id, storageLocationId: location.id,
    page, pageSize: size, search, type, status
  }) : null, [canView, parentValid, locationId, page, size, search, type, status])
  const data = useWarehouseBins(identityKey, query, revision)
  const pages = Math.max(1, Math.ceil(data.total / size))
  const parentWritable = Boolean(parentValid && warehouse && location &&
    !['CLOSED', 'ARCHIVED'].includes(warehouse.status) && location.status === 'ACTIVE')

  return (
    <section className="mb-panel mb-pro-surface space-y-2.5 rounded-app-lg border border-line bg-surface p-4 sm:p-4" aria-label={t('sections.bins')}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><Layers size={20} className="text-brand" aria-hidden="true" />
          <div><h2 className="text-lg font-bold text-content">{t('sections.bins')}</h2>
            {parentValid && location && <p className="mt-1 text-xs text-content-secondary">{location.code} · {location.name}</p>}
          </div>
        </div>
        {canManage && canView && parentWritable && onCreate && <button type="button" onClick={onCreate}
          className="inline-flex min-h-10 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand focus-visible:outline-2 focus-visible:outline-brand">
          <Plus size={17} aria-hidden="true" />{t('actions.newBin')}
        </button>}
      </header>
      {!parentValid ? <p role="status" className="rounded-app-md bg-surface-secondary p-4 text-sm text-content-secondary">{t('messages.selectLocation')}</p> :
        !canView ? <p role="alert" className="rounded-app-md bg-surface-secondary p-4 text-sm text-content-secondary">{t('errors.ACCESS_DENIED')}</p> : <>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-content-secondary">{t('actions.search')}</span>
              <input type="search" maxLength={120} value={draftSearch} onChange={(e) => setDraftSearch(e.target.value)} className={control} placeholder={t('placeholders.searchBins')} />
            </label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-content-secondary">{t('fields.type')}</span>
              <select value={type} onChange={(e) => { setType(e.target.value as StorageBinType | 'ALL'); setPage(1) }} className={control}>
                <option value="ALL">{t('binTypes.ALL')}</option>
                {STORAGE_BIN_TYPES.map((value) => <option key={value} value={value}>{t(`binTypes.${value}`)}</option>)}
              </select>
            </label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-content-secondary">{t('fields.status')}</span>
              <select value={status} onChange={(e) => { setStatus(e.target.value as StorageBinStatus | 'ALL'); setPage(1) }} className={control}>
                <option value="ALL">{t('binStatuses.ALL')}</option>
                {STORAGE_BIN_STATUSES.map((value) => <option key={value} value={value}>{t(`binStatuses.${value}`)}</option>)}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => { setDraftSearch(''); setSearch(''); setType('ALL'); setStatus('ALL'); setPage(1) }} className={button}>{t('actions.clear')}</button>
            <button type="button" onClick={data.refresh} disabled={data.loading} className={button}><RefreshCw size={16} aria-hidden="true" />{t('actions.refresh')}</button>
          </div>
          <div className="overflow-hidden rounded-app-md border border-line">
            <div className="mb-pro-table-scroll ">
              <table className="mb-pro-table w-full min-w-[760px] text-start" data-density="compact">
                <thead className="bg-surface-secondary text-xs text-content-secondary"><tr>
                  <th scope="col" className="whitespace-nowrap font-semibold text-xs px-3 py-2 text-start">{t('fields.code')}</th>
                  <th scope="col" className="whitespace-nowrap font-semibold text-xs px-3 py-2 text-start">{t('fields.name')}</th>
                  <th scope="col" className="whitespace-nowrap font-semibold text-xs px-3 py-2 text-start">{t('fields.type')}</th>
                  <th scope="col" className="whitespace-nowrap font-semibold text-xs px-3 py-2 text-start">{t('fields.barcode')}</th>
                  <th scope="col" className="whitespace-nowrap font-semibold text-xs px-3 py-2 text-start">{t('fields.status')}</th>
                  <th scope="col" className="whitespace-nowrap font-semibold text-xs px-3 py-2 text-start">{t('fields.positionLabel')}</th>
                  <th scope="col" className="whitespace-nowrap font-semibold text-xs px-3 py-2 text-start">{t('table.actions')}</th>
                </tr></thead>
                <tbody className="[&_tr:hover]:bg-surface-secondary/50 divide-y divide-line">
                  {data.items.map((row) => <tr key={row.id} data-selected={selectedId===row.id} className={selectedId === row.id ? 'bg-brand-soft/30' : ''}>
                    <td dir="ltr" className="px-3 py-2 text-start font-mono text-xs text-content">{row.code}</td>
                    <td className="px-3 py-2 font-medium text-content">{row.name || '—'}{row.isDefault && <span className="ms-2 rounded-app-sm bg-brand-soft px-2 py-1 text-xs text-brand">{t('fields.isDefault')}</span>}</td>
                    <td className="px-3 py-2 text-content-secondary">{t(`binTypes.${row.type}`)}</td>
                    <td dir="ltr" className="px-3 py-2 text-start font-mono text-xs text-content-secondary">{row.barcode || '—'}</td>
                    <td className="px-3 py-2 text-content-secondary">{t(`binStatuses.${row.status}`)}</td>
                    <td className="px-3 py-2 text-content-secondary">{row.positionLabel || '—'}</td>
                    <td className="px-3 py-2"><div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => onSelect(row)} aria-pressed={selectedId === row.id} className={button}>{t('actions.view')}</button>
                      {canManage && parentWritable && onEdit && !row.isSystemProtected && row.status !== 'ARCHIVED' && <button type="button" onClick={() => onEdit(row)} className={button}>{t('actions.edit')}</button>}
                      {canManage && canManageStatus && parentWritable && onChangeStatus && !row.isSystemProtected && row.status !== 'ARCHIVED' && <button type="button" onClick={() => onChangeStatus(row)} className={button}>{t('actions.changeStatus')}</button>}
                    </div></td>
                  </tr>)}
                  {!data.loading && !data.error && data.items.length === 0 && <tr><td colSpan={7} className="p-5 text-center text-content-secondary">{t('messages.emptyBins')}</td></tr>}
                </tbody>
              </table>
            </div>
            {data.loading && <p role="status" className="p-4 text-sm text-content-secondary">{t('messages.loading')}</p>}
            {data.error && <p role="alert" className="p-4 text-sm text-danger">{t(data.error)}</p>}
            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-3">
              <span className="text-xs text-content-secondary">{t('table.showing', { from: data.total ? (page - 1) * size + 1 : 0, to: Math.min(page * size, data.total), total: data.total })}</span>
              <div className="flex items-center gap-2">
                <button type="button" disabled={data.loading || page <= 1} onClick={() => setPage((v) => Math.max(1, v - 1))} className={button}>{t('table.previous')}</button>
                <span className="text-xs text-content-secondary">{t('table.pageOf', { page, pages })}</span>
                <button type="button" disabled={data.loading || page >= pages} onClick={() => setPage((v) => Math.min(pages, v + 1))} className={button}>{t('table.next')}</button>
              </div>
            </footer>
          </div>
        </>}
    </section>
  )
}
