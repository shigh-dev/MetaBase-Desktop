import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { STOCK_RESERVATION_STATUSES, STOCK_ALLOCATION_STATUSES } from '../../../../../shared/contracts/stock-reservations'
import type { StockReservationListRequest, StockAllocationListRequest, StockReservationRecord, StockAllocationRecord } from '../../../../../shared/contracts/stock-reservations'
import { inventoryApi, inventoryFormatScaled, inventoryUiButton, inventoryUiControl, useInventoryPage } from '../hooks/useInventoryResources'
import type { InventoryPanelProps } from '../hooks/useInventoryResources'

export interface InventoryReservationsPanelProps extends InventoryPanelProps {
  readonly onReservationSelect?: (record: StockReservationRecord) => void
  readonly onAllocationSelect?: (record: StockAllocationRecord) => void
}
export default function InventoryReservationsPanel({ identityKey, scope, canView, revision = 0, onReservationSelect, onAllocationSelect }: InventoryReservationsPanelProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  const [tab, setTab] = useState<'reservations' | 'allocations'>('reservations')
  const [status, setStatus] = useState('ALL')
  const [page, setPage] = useState(1)
  const scopeKey = JSON.stringify(scope)
  useEffect(() => { setTab('reservations'); setStatus('ALL'); setPage(1) }, [identityKey, scopeKey])
  const rq = useMemo<StockReservationListRequest | null>(() => scope && canView && tab === 'reservations' ?
    { ...scope, page, pageSize: 25, ...(status !== 'ALL' ? { status: status as StockReservationListRequest['status'] } : {}) } : null,
  [scopeKey, canView, tab, page, status])
  const aq = useMemo<StockAllocationListRequest | null>(() => scope && canView && tab === 'allocations' ?
    { ...scope, page, pageSize: 25, ...(status !== 'ALL' ? { status: status as StockAllocationListRequest['status'] } : {}) } : null,
  [scopeKey, canView, tab, page, status])
  const reservations = useInventoryPage(identityKey, rq, inventoryApi.reservations,
    (r, q) => r.legalEntityId === q.legalEntityId && r.branchId === q.branchId && r.warehouseId === q.warehouseId, revision)
  const allocations = useInventoryPage(identityKey, aq, inventoryApi.allocations,
    (r, q) => r.legalEntityId === q.legalEntityId && r.branchId === q.branchId && r.warehouseId === q.warehouseId, revision)
  const data = tab === 'reservations' ? reservations : allocations
  const pages = Math.max(1, Math.ceil(data.total / 25))
  return <section className="space-y-4 rounded-2xl border border-line bg-surface p-4" aria-label={t('sections.holds')}>
    <header className="flex flex-wrap justify-between gap-3"><h2 className="text-lg font-bold">{t('sections.holds')}</h2>
      <button type="button" className={inventoryUiButton} onClick={data.refresh} disabled={data.loading || !scope || !canView}>{t('actions.refresh')}</button></header>
    {!scope ? <p role="status">{t('messages.selectWarehouse')}</p> : !canView ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> : <>
      <div role="tablist" aria-label={t('sections.holds')} className="flex gap-2">{(['reservations', 'allocations'] as const).map((value) =>
        <button role="tab" aria-selected={value === tab} type="button" className={inventoryUiButton} key={value}
          onClick={() => { setTab(value); setStatus('ALL'); setPage(1) }}>{t(`sections.${value}`)}</button>)}</div>
      <label className="block max-w-sm text-sm">{t('fields.status')}<select className={inventoryUiControl} value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
        <option value="ALL">{t('values.all')}</option>{(tab === 'reservations' ? STOCK_RESERVATION_STATUSES : STOCK_ALLOCATION_STATUSES).map((value) =>
          <option value={value} key={value}>{t(`${tab === 'reservations' ? 'reservationStatuses' : 'allocationStatuses'}.${value}`)}</option>)}
      </select></label>
      <div className="overflow-x-auto rounded-xl border border-line"><table className="w-full min-w-[720px] text-sm"><thead className="bg-surface-secondary"><tr>
        <th className="p-3 text-start">{t('fields.identifier')}</th><th className="p-3 text-start">{t('fields.product')}</th>
        <th className="p-3 text-start">{t('fields.status')}</th><th className="p-3 text-start">{t('fields.quantity')}</th>
        <th className="p-3 text-start">{t('fields.fulfilled')}</th><th className="p-3 text-start">{t('fields.actions')}</th>
      </tr></thead><tbody className="divide-y divide-line">
        {tab === 'reservations' ? reservations.items.map((row) => <tr key={row.id}>
          <td dir="ltr" className="p-3">{row.reservationKey}</td><td dir="ltr" className="p-3">{row.productId}</td>
          <td className="p-3">{t(`reservationStatuses.${row.status}`)}</td>
          <td dir="ltr" className="p-3">{inventoryFormatScaled(row.reservedQuantityScaled, row.quantityScale)}</td>
          <td dir="ltr" className="p-3">{inventoryFormatScaled(row.fulfilledQuantityScaled, row.quantityScale)}</td>
          <td className="p-3">{onReservationSelect && <button type="button" className={inventoryUiButton} onClick={() => onReservationSelect(row)}>{t('actions.view')}</button>}</td></tr>) :
          allocations.items.map((row) => <tr key={row.id}><td dir="ltr" className="p-3">{row.allocationKey}</td>
            <td dir="ltr" className="p-3">{row.productId}</td><td className="p-3">{t(`allocationStatuses.${row.status}`)}</td>
            <td dir="ltr" className="p-3">{inventoryFormatScaled(row.quantityScaled, row.quantityScale)}</td>
            <td dir="ltr" className="p-3">{inventoryFormatScaled(row.fulfilledQuantityScaled, row.quantityScale)}</td>
            <td className="p-3">{onAllocationSelect && <button type="button" className={inventoryUiButton} onClick={() => onAllocationSelect(row)}>{t('actions.view')}</button>}</td></tr>)}
        {!data.loading && !data.error && data.items.length === 0 && <tr><td colSpan={6} className="p-5 text-center">{t('messages.empty')}</td></tr>}
      </tbody></table></div>
      {data.loading && <p role="status">{t('messages.loading')}</p>}{data.error && <p role="alert" className="text-danger">{t(data.error)}</p>}
      <footer className="flex justify-between gap-3 text-sm"><span>{t('pagination.total', { total: data.total })}</span><div className="flex gap-2">
        <button type="button" className={inventoryUiButton} disabled={page <= 1 || data.loading} onClick={() => setPage((n) => n - 1)}>{t('actions.previous')}</button>
        <span>{page} / {pages}</span><button type="button" className={inventoryUiButton} disabled={page >= pages || data.loading} onClick={() => setPage((n) => n + 1)}>{t('actions.next')}</button>
      </div></footer>
    </>}
  </section>
}
