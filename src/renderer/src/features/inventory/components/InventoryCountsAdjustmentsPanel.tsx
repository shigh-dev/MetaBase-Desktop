import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { STOCK_COUNT_STATUSES, STOCK_ADJUSTMENT_STATUSES } from '../../../../../shared/contracts/stock-adjustments-counts'
import type { StockCountRecord, StockCountListRequest, StockCountLineListRequest, StockAdjustmentRecord, StockAdjustmentListRequest } from '../../../../../shared/contracts/stock-adjustments-counts'
import { inventoryApi, inventoryFormatScaled, inventoryUiButton, inventoryUiControl, useInventoryPage } from '../hooks/useInventoryResources'
import type { InventoryPanelProps } from '../hooks/useInventoryResources'

export interface InventoryCountsAdjustmentsPanelProps extends InventoryPanelProps {
  readonly canManageCounts: boolean
  readonly onCreateCount?: () => void
  readonly onCountSelect?: (record: StockCountRecord) => void
  readonly onAdjustmentSelect?: (record: StockAdjustmentRecord) => void
}
export default function InventoryCountsAdjustmentsPanel({ identityKey, scope, canView, revision = 0,
  canManageCounts, onCreateCount, onCountSelect, onAdjustmentSelect }: InventoryCountsAdjustmentsPanelProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  const [tab, setTab] = useState<'counts' | 'adjustments'>('counts')
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState('ALL')
  const [selected, setSelected] = useState<StockCountRecord | null>(null)
  const [linePage, setLinePage] = useState(1)
  const scopeKey = JSON.stringify(scope)
  useEffect(() => { setTab('counts'); setPage(1); setFilter('ALL'); setSelected(null); setLinePage(1) }, [scopeKey, identityKey])
  const cq = useMemo<StockCountListRequest | null>(() => scope && canView && tab === 'counts' ? {
    ...scope, page, pageSize: 25, ...(filter === 'ALL' ? {} : { status: filter as StockCountListRequest['status'] })
  } : null, [scopeKey, canView, tab, page, filter])
  const aq = useMemo<StockAdjustmentListRequest | null>(() => scope && canView && tab === 'adjustments' ? {
    ...scope, page, pageSize: 25, ...(filter === 'ALL' ? {} : { status: filter as StockAdjustmentListRequest['status'] })
  } : null, [scopeKey, canView, tab, page, filter])
  const counts = useInventoryPage(identityKey, cq, inventoryApi.counts,
    (row, q) => row.legalEntityId === q.legalEntityId && row.branchId === q.branchId && row.warehouseId === q.warehouseId, revision)
  const adjustments = useInventoryPage(identityKey, aq, inventoryApi.adjustments,
    (row, q) => row.legalEntityId === q.legalEntityId && row.branchId === q.branchId && row.warehouseId === q.warehouseId, revision)
  const countLineQuery = useMemo<StockCountLineListRequest | null>(() => tab === 'counts' && scope && canView && selected &&
    selected.legalEntityId === scope.legalEntityId && selected.branchId === scope.branchId && selected.warehouseId === scope.warehouseId ?
    { stockCountId: selected.id, page: linePage, pageSize: 25 } : null,
  [tab, scopeKey, canView, selected?.id, linePage])
  const lines = useInventoryPage(identityKey, countLineQuery, inventoryApi.countLines,
    (row, q) => row.stockCountId === q.stockCountId, revision)
  const data = tab === 'counts' ? counts : adjustments
  const pages = Math.max(1, Math.ceil(data.total / 25))
  return <section className="space-y-4 rounded-2xl border border-line bg-surface p-4" aria-label={t('sections.counts')}>
    <header className="flex flex-wrap justify-between gap-3"><h2 className="text-lg font-bold">{t('sections.countsAndAdjustments')}</h2>
      <div className="flex gap-2">{canManageCounts && canView && scope && onCreateCount && tab === 'counts' &&
        <button type="button" className={inventoryUiButton} onClick={onCreateCount}>{t('actions.createCount')}</button>}
        <button type="button" className={inventoryUiButton} disabled={data.loading || !scope || !canView} onClick={data.refresh}>{t('actions.refresh')}</button></div></header>
    {!scope ? <p role="status">{t('messages.selectWarehouse')}</p> : !canView ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> : <>
      <div role="tablist" aria-label={t('sections.countsAndAdjustments')} className="flex gap-2">{(['counts', 'adjustments'] as const).map((name) =>
        <button type="button" role="tab" aria-selected={name === tab} className={inventoryUiButton} key={name}
          onClick={() => { setTab(name); setPage(1); setFilter('ALL'); setSelected(null) }}>{t(`sections.${name}`)}</button>)}</div>
      <label className="block max-w-sm text-sm">{t('fields.status')}<select className={inventoryUiControl} value={filter}
        onChange={(e) => { setFilter(e.target.value); setPage(1) }}><option value="ALL">{t('values.all')}</option>
        {(tab === 'counts' ? STOCK_COUNT_STATUSES : STOCK_ADJUSTMENT_STATUSES).map((value) =>
          <option key={value} value={value}>{t(`${tab === 'counts' ? 'countStatuses' : 'adjustmentStatuses'}.${value}`)}</option>)}
      </select></label>
      <div className="overflow-x-auto rounded-xl border border-line"><table className="w-full min-w-[700px] text-sm"><thead className="bg-surface-secondary"><tr>
        <th className="p-3 text-start">{t('fields.code')}</th><th className="p-3 text-start">{t('fields.type')}</th>
        <th className="p-3 text-start">{t('fields.status')}</th><th className="p-3 text-start">{t('fields.lines')}</th><th className="p-3 text-start">{t('fields.actions')}</th>
      </tr></thead><tbody className="divide-y divide-line">
        {tab === 'counts' ? counts.items.map((row) => <tr key={row.id}><td dir="ltr" className="p-3">{row.countCode}</td><td className="p-3">{t(`countTypes.${row.type}`)}</td>
          <td className="p-3">{t(`countStatuses.${row.status}`)}</td><td className="p-3">{row.countedLineCount} / {row.expectedLineCount}</td><td className="p-3">
            <button type="button" className={inventoryUiButton} onClick={() => { setSelected(row); setLinePage(1); onCountSelect?.(row) }}>{t('actions.viewLines')}</button></td></tr>) :
          adjustments.items.map((row) => <tr key={row.id}><td dir="ltr" className="p-3">{row.adjustmentCode}</td><td className="p-3">{t(`adjustmentReasons.${row.reason}`)}</td>
            <td className="p-3">{t(`adjustmentStatuses.${row.status}`)}</td><td className="p-3">{row.postedMovementCount} / {row.expectedMovementCount}</td><td className="p-3">
              {onAdjustmentSelect && <button type="button" className={inventoryUiButton} onClick={() => onAdjustmentSelect(row)}>{t('actions.view')}</button>}</td></tr>)}
        {!data.loading && !data.error && data.items.length === 0 && <tr><td colSpan={5} className="p-5 text-center">{t('messages.empty')}</td></tr>}
      </tbody></table></div>
      {data.loading && <p role="status">{t('messages.loading')}</p>}{data.error && <p role="alert" className="text-danger">{t(data.error)}</p>}
      <footer className="flex justify-between text-sm"><span>{t('pagination.total', { total: data.total })}</span><div className="flex gap-2">
        <button type="button" className={inventoryUiButton} disabled={page <= 1 || data.loading} onClick={() => setPage((n) => n - 1)}>{t('actions.previous')}</button>
        <span>{page} / {pages}</span><button type="button" className={inventoryUiButton} disabled={page >= pages || data.loading} onClick={() => setPage((n) => n + 1)}>{t('actions.next')}</button></div></footer>
      {selected && tab === 'counts' && <section className="space-y-3 border-t border-line pt-4" aria-label={t('sections.countLines')}>
        <h3 className="font-semibold">{t('sections.countLines')}: <span dir="ltr">{selected.countCode}</span></h3>
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm"><thead><tr>
          <th className="p-2 text-start">{t('fields.product')}</th><th className="p-2 text-start">{t('fields.expected')}</th>
          <th className="p-2 text-start">{t('fields.counted')}</th><th className="p-2 text-start">{t('fields.variance')}</th>
          <th className="p-2 text-start">{t('fields.status')}</th></tr></thead><tbody>
          {lines.items.map((row) => <tr key={row.id} className="border-t border-line"><td dir="ltr" className="p-2">{row.productId}</td>
            <td dir="ltr" className="p-2">{inventoryFormatScaled(row.expectedQuantityScaled, row.quantityScale)}</td>
            <td dir="ltr" className="p-2">{inventoryFormatScaled(row.countedQuantityScaled, row.quantityScale)}</td>
            <td dir="ltr" className="p-2">{inventoryFormatScaled(row.varianceQuantityScaled, row.quantityScale)}</td>
            <td className="p-2">{t(`countLineStatuses.${row.status}`)}</td></tr>)}
          </tbody></table></div>
        {lines.loading && <p role="status">{t('messages.loading')}</p>}{lines.error && <p role="alert">{t(lines.error)}</p>}
        <div className="flex justify-end gap-2"><button type="button" className={inventoryUiButton} disabled={linePage <= 1} onClick={() => setLinePage((p) => p - 1)}>{t('actions.previous')}</button>
          <span>{linePage} / {Math.max(1, Math.ceil(lines.total / 25))}</span>
          <button type="button" className={inventoryUiButton} disabled={linePage * 25 >= lines.total} onClick={() => setLinePage((p) => p + 1)}>{t('actions.next')}</button></div>
      </section>}
    </>}
  </section>
}
