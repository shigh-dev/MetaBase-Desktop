import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { STOCK_LOT_STATUSES, SERIAL_NUMBER_STATUSES } from '../../../../../shared/contracts/stock-tracking'
import type { StockLotListRequest, SerialNumberListRequest, StockLotRecord, SerialNumberRecord } from '../../../../../shared/contracts/stock-tracking'
import { inventoryApi, inventoryUiButton, inventoryUiControl, useInventoryPage } from '../hooks/useInventoryResources'
import type { InventoryPanelProps } from '../hooks/useInventoryResources'

export interface InventoryTrackingPanelProps extends InventoryPanelProps {
  readonly onLotSelect?: (lot: StockLotRecord) => void
  readonly onSerialSelect?: (serial: SerialNumberRecord) => void
}
export default function InventoryTrackingPanel({ identityKey, scope, canView, revision = 0, onLotSelect, onSerialSelect }: InventoryTrackingPanelProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  const [tab, setTab] = useState<'lots' | 'serials'>('lots')
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('ALL')
  const scopeKey = JSON.stringify(scope)
  useEffect(() => { setTab('lots'); setPage(1); setStatus('ALL') }, [scopeKey, identityKey])
  const shared = scope && canView ? { ...scope, page, pageSize: 25 } : null
  const lotRequest = useMemo<StockLotListRequest | null>(() => tab === 'lots' && shared ? {
    ...shared, ...(status !== 'ALL' ? { status: status as StockLotListRequest['status'] } : {})
  } : null, [tab, scopeKey, canView, page, status])
  const serialRequest = useMemo<SerialNumberListRequest | null>(() => tab === 'serials' && shared ? {
    ...shared, ...(status !== 'ALL' ? { status: status as SerialNumberListRequest['status'] } : {})
  } : null, [tab, scopeKey, canView, page, status])
  const lots = useInventoryPage(identityKey, lotRequest, inventoryApi.lots,
    (r, q) => r.legalEntityId === q.legalEntityId && r.branchId === q.branchId && r.warehouseId === q.warehouseId, revision)
  const serials = useInventoryPage(identityKey, serialRequest, inventoryApi.serials,
    (r, q) => r.legalEntityId === q.legalEntityId && r.branchId === q.branchId && r.warehouseId === q.warehouseId, revision)
  const data = tab === 'lots' ? lots : serials
  const pages = Math.max(1, Math.ceil(data.total / 25))
  return <section className="space-y-4 rounded-2xl border border-line bg-surface p-4" aria-label={t('sections.tracking')}>
    <header className="flex flex-wrap justify-between gap-3"><h2 className="text-lg font-bold">{t('sections.tracking')}</h2>
      <button className={inventoryUiButton} type="button" disabled={data.loading || !canView || !scope} onClick={data.refresh}>{t('actions.refresh')}</button></header>
    {!scope ? <p role="status">{t('messages.selectWarehouse')}</p> : !canView ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> : <>
      <div className="flex gap-2" role="tablist" aria-label={t('sections.tracking')}>
        {(['lots', 'serials'] as const).map((name) => <button role="tab" type="button" key={name} aria-selected={name === tab}
          className={inventoryUiButton} onClick={() => { setTab(name); setPage(1); setStatus('ALL') }}>{t(`sections.${name}`)}</button>)}
      </div>
      <label className="block max-w-sm text-sm">{t('fields.status')}<select className={inventoryUiControl} value={status}
        onChange={(e) => { setStatus(e.target.value); setPage(1) }}><option value="ALL">{t('values.all')}</option>
        {(tab === 'lots' ? STOCK_LOT_STATUSES : SERIAL_NUMBER_STATUSES).map((s) => <option key={s} value={s}>{t(`${tab === 'lots' ? 'lotStatuses' : 'serialStatuses'}.${s}`)}</option>)}
      </select></label>
      <div className="overflow-x-auto rounded-xl border border-line"><table className="min-w-[700px] w-full text-sm">
        <thead className="bg-surface-secondary"><tr><th className="p-3 text-start">{t('fields.identifier')}</th>
          <th className="p-3 text-start">{t('fields.product')}</th><th className="p-3 text-start">{t('fields.status')}</th>
          <th className="p-3 text-start">{t('fields.lot')}</th><th className="p-3 text-start">{t('fields.actions')}</th></tr></thead>
        <tbody className="divide-y divide-line">
          {tab === 'lots' ? lots.items.map((row) => <tr key={row.id}><td dir="ltr" className="p-3">{row.lotNumber}</td>
            <td dir="ltr" className="p-3">{row.productId}</td><td className="p-3">{t(`lotStatuses.${row.status}`)}</td>
            <td className="p-3">{t(`qualityStatuses.${row.qualityStatus}`)}{row.isRecallAffected ? ` · ${t('messages.recalled')}` : ''}</td>
            <td className="p-3">{onLotSelect && <button type="button" className={inventoryUiButton} onClick={() => onLotSelect(row)}>{t('actions.view')}</button>}</td></tr>) :
            serials.items.map((row) => <tr key={row.id}><td dir="ltr" className="p-3">{row.serialNumber}</td>
              <td dir="ltr" className="p-3">{row.productId}</td><td className="p-3">{t(`serialStatuses.${row.status}`)}</td>
              <td dir="ltr" className="p-3">{row.lotId ?? '—'}</td>
              <td className="p-3">{onSerialSelect && <button type="button" className={inventoryUiButton} onClick={() => onSerialSelect(row)}>{t('actions.view')}</button>}</td></tr>)}
          {!data.loading && !data.error && data.items.length === 0 && <tr><td colSpan={5} className="p-5 text-center">{t('messages.empty')}</td></tr>}
        </tbody></table></div>
      {data.loading && <p role="status">{t('messages.loading')}</p>}{data.error && <p role="alert" className="text-danger">{t(data.error)}</p>}
      <footer className="flex justify-between gap-3 text-sm"><span>{t('pagination.total', { total: data.total })}</span>
        <div className="flex gap-2"><button type="button" className={inventoryUiButton} disabled={page <= 1 || data.loading} onClick={() => setPage((v) => v - 1)}>{t('actions.previous')}</button>
          <span>{page} / {pages}</span><button type="button" className={inventoryUiButton} disabled={page >= pages || data.loading} onClick={() => setPage((v) => v + 1)}>{t('actions.next')}</button></div></footer>
    </>}
  </section>
}
