import { useEffect, useMemo, useState } from 'react'
import { MapPin, Plus, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  STORAGE_LOCATION_STATUSES, STORAGE_LOCATION_TYPES
} from '../../../../../shared/contracts/storage-locations'
import type {
  StorageLocationListRequest, StorageLocationRecord,
  StorageLocationStatus, StorageLocationType
} from '../../../../../shared/contracts/storage-locations'
import type { WarehouseRecord } from '../../../../../shared/contracts/warehouses'
import { useWarehouseLocations } from '../hooks/useWarehouseLocations'

export interface StorageLocationListPanelProps {
  readonly identityKey: string
  readonly warehouse: WarehouseRecord | null
  readonly selectedId?: string | null
  readonly pageSize?: number
  readonly revision?: number
  readonly canView: boolean
  readonly canManage: boolean
  readonly canManageStatus: boolean
  readonly onSelect: (location: StorageLocationRecord) => void
  readonly onCreate?: () => void
  readonly onEdit?: (location: StorageLocationRecord) => void
  readonly onChangeStatus?: (location: StorageLocationRecord) => void
}

const fieldClass = 'min-h-10 w-full rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand'
const actionClass = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-md border border-line px-3 text-xs font-semibold text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

export default function StorageLocationListPanel({
  identityKey, warehouse, selectedId, pageSize = 25, revision = 0,
  canView, canManage, canManageStatus, onSelect, onCreate, onEdit, onChangeStatus
}: StorageLocationListPanelProps): React.JSX.Element {
  const { t } = useTranslation('warehouses')
  const size = Number.isSafeInteger(pageSize) ? Math.max(1, Math.min(100, pageSize)) : 25
  const [draftSearch, setDraftSearch] = useState('')
  const [search, setSearch] = useState('')
  const [zone, setZone] = useState('')
  const [type, setType] = useState<StorageLocationType | 'ALL'>('ALL')
  const [status, setStatus] = useState<StorageLocationStatus | 'ALL'>('ALL')
  const [page, setPage] = useState(1)
  const warehouseId = warehouse?.id ?? ''

  useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(draftSearch.trim()); setPage(1) }, 300)
    return () => window.clearTimeout(timer)
  }, [draftSearch])
  useEffect(() => {
    setPage(1); setDraftSearch(''); setSearch(''); setZone(''); setType('ALL'); setStatus('ALL')
  }, [identityKey, warehouseId])

  const query = useMemo<StorageLocationListRequest | null>(() => warehouse && canView ? ({
    warehouseId: warehouse.id, page, pageSize: size, search, type, status,
    ...(zone.trim() ? { zoneCode: zone.trim() } : {})
  }) : null, [warehouseId, canView, page, size, search, type, status, zone])
  const data = useWarehouseLocations(identityKey, query, revision)
  const pages = Math.max(1, Math.ceil(data.total / size))
  const parentWritable = warehouse !== null && !['CLOSED', 'ARCHIVED'].includes(warehouse.status)

  return (
    <section className="mb-panel mb-pro-surface space-y-2.5 rounded-app-lg border border-line bg-surface p-4 sm:p-4" aria-label={t('sections.locations')}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <MapPin size={20} aria-hidden="true" className="text-brand" />
          <div><h2 className="text-lg font-bold text-content">{t('sections.locations')}</h2>
            {warehouse && <p className="mt-1 text-xs text-content-secondary">{warehouse.code} · {warehouse.name}</p>}
          </div>
        </div>
        {canManage && canView && parentWritable && onCreate && (
          <button type="button" onClick={onCreate} className="inline-flex min-h-10 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand focus-visible:outline-2 focus-visible:outline-brand">
            <Plus size={17} aria-hidden="true" />{t('actions.newLocation')}
          </button>
        )}
      </header>
      {!warehouse ? <p className="rounded-app-md bg-surface-secondary p-4 text-sm text-content-secondary">{t('messages.selectWarehouse')}</p> :
        !canView ? <p role="alert" className="rounded-app-md bg-surface-secondary p-4 text-sm text-content-secondary">{t('errors.ACCESS_DENIED')}</p> : <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-content-secondary">{t('actions.search')}</span>
              <input type="search" maxLength={120} value={draftSearch} onChange={(e) => setDraftSearch(e.target.value)} className={fieldClass} placeholder={t('placeholders.searchLocations')} />
            </label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-content-secondary">{t('fields.zoneCode')}</span>
              <input maxLength={40} value={zone} onChange={(e) => { setZone(e.target.value); setPage(1) }} className={fieldClass} />
            </label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-content-secondary">{t('fields.type')}</span>
              <select value={type} onChange={(e) => { setType(e.target.value as StorageLocationType | 'ALL'); setPage(1) }} className={fieldClass}>
                <option value="ALL">{t('locationTypes.ALL')}</option>
                {STORAGE_LOCATION_TYPES.map((value) => <option key={value} value={value}>{t(`locationTypes.${value}`)}</option>)}
              </select>
            </label>
            <label className="block"><span className="mb-1.5 block text-xs font-semibold text-content-secondary">{t('fields.status')}</span>
              <select value={status} onChange={(e) => { setStatus(e.target.value as StorageLocationStatus | 'ALL'); setPage(1) }} className={fieldClass}>
                <option value="ALL">{t('locationStatuses.ALL')}</option>
                {STORAGE_LOCATION_STATUSES.map((value) => <option key={value} value={value}>{t(`locationStatuses.${value}`)}</option>)}
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className={actionClass} onClick={() => { setDraftSearch(''); setSearch(''); setZone(''); setType('ALL'); setStatus('ALL'); setPage(1) }}>{t('actions.clear')}</button>
            <button type="button" disabled={data.loading} onClick={data.refresh} className={actionClass}><RefreshCw size={16} aria-hidden="true" />{t('actions.refresh')}</button>
          </div>
          <div className="overflow-hidden rounded-app-md border border-line">
            <div className="mb-pro-table-scroll ">
              <table className="mb-pro-table w-full min-w-[760px] text-start" data-density="compact">
                <thead className="bg-surface-secondary text-xs text-content-secondary"><tr>
                  <th scope="col" className="whitespace-nowrap font-semibold text-xs px-3 py-2 text-start">{t('fields.code')}</th>
                  <th scope="col" className="whitespace-nowrap font-semibold text-xs px-3 py-2 text-start">{t('fields.name')}</th>
                  <th scope="col" className="whitespace-nowrap font-semibold text-xs px-3 py-2 text-start">{t('fields.locationPath')}</th>
                  <th scope="col" className="whitespace-nowrap font-semibold text-xs px-3 py-2 text-start">{t('fields.type')}</th>
                  <th scope="col" className="whitespace-nowrap font-semibold text-xs px-3 py-2 text-start">{t('fields.status')}</th>
                  <th scope="col" className="whitespace-nowrap font-semibold text-xs px-3 py-2 text-start">{t('fields.hasBins')}</th>
                  <th scope="col" className="whitespace-nowrap font-semibold text-xs px-3 py-2 text-start">{t('table.actions')}</th>
                </tr></thead>
                <tbody className="[&_tr:hover]:bg-surface-secondary/50 divide-y divide-line">
                  {data.items.map((row) => <tr key={row.id} data-selected={selectedId===row.id} className={selectedId === row.id ? 'bg-brand-soft/30' : ''}>
                    <td dir="ltr" className="px-3 py-2 text-start font-mono text-xs text-content">{row.code}</td>
                    <td className="px-3 py-2 font-medium text-content">{row.name}{row.isDefault && <span className="ms-2 rounded-app-sm bg-brand-soft px-2 py-1 text-xs text-brand">{t('fields.isDefault')}</span>}</td>
                    <td dir="ltr" className="px-3 py-2 text-start font-mono text-xs text-content-secondary">{row.locationPath ?? '—'}</td>
                    <td className="px-3 py-2 text-content-secondary">{t(`locationTypes.${row.type}`)}</td>
                    <td className="px-3 py-2 text-content-secondary">{t(`locationStatuses.${row.status}`)}</td>
                    <td className="px-3 py-2 text-content-secondary">{row.hasBins ? t('values.yes') : t('values.no')}</td>
                    <td className="px-3 py-2"><div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => onSelect(row)} aria-pressed={selectedId === row.id} className={actionClass}>{t('actions.viewBins')}</button>
                      {canManage && parentWritable && onEdit && !row.isSystemProtected && row.status !== 'ARCHIVED' && <button type="button" onClick={() => onEdit(row)} className={actionClass}>{t('actions.edit')}</button>}
                      {canManage && canManageStatus && parentWritable && onChangeStatus && !row.isSystemProtected && row.status !== 'ARCHIVED' && <button type="button" onClick={() => onChangeStatus(row)} className={actionClass}>{t('actions.changeStatus')}</button>}
                    </div></td>
                  </tr>)}
                  {!data.loading && !data.error && data.items.length === 0 && <tr><td colSpan={7} className="p-5 text-center text-content-secondary">{t('messages.emptyLocations')}</td></tr>}
                </tbody>
              </table>
            </div>
            {data.loading && <p role="status" className="p-4 text-sm text-content-secondary">{t('messages.loading')}</p>}
            {data.error && <p role="alert" className="p-4 text-sm text-danger">{t(data.error)}</p>}
            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-3">
              <span className="text-xs text-content-secondary">{t('table.showing', { from: data.total ? (page - 1) * size + 1 : 0, to: Math.min(page * size, data.total), total: data.total })}</span>
              <div className="flex items-center gap-2">
                <button type="button" className={actionClass} disabled={data.loading || page <= 1} onClick={() => setPage((v) => Math.max(1, v - 1))}>{t('table.previous')}</button>
                <span className="text-xs text-content-secondary">{t('table.pageOf', { page, pages })}</span>
                <button type="button" className={actionClass} disabled={data.loading || page >= pages} onClick={() => setPage((v) => Math.min(pages, v + 1))}>{t('table.next')}</button>
              </div>
            </footer>
          </div>
        </>}
    </section>
  )
}
