import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { INVENTORY_TRANSFER_STATUSES } from '../../../../../shared/contracts/inventory-transfers'
import type { InventoryTransferListRequest, InventoryTransferRecord, InventoryTransferLineListRequest } from '../../../../../shared/contracts/inventory-transfers'
import { inventoryApi, inventoryFormatScaled, inventoryUiButton, inventoryUiControl, useInventoryPage } from '../hooks/useInventoryResources'
import type { InventoryPanelProps } from '../hooks/useInventoryResources'

export interface InventoryTransfersPanelProps extends InventoryPanelProps {
  readonly canManageTransfers: boolean
  readonly onCreateTransfer?: () => void
  readonly onTransferSelect?: (record: InventoryTransferRecord) => void
}
export default function InventoryTransfersPanel({ identityKey, scope, canView, revision = 0,
  canManageTransfers, onCreateTransfer, onTransferSelect }: InventoryTransfersPanelProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  const [direction, setDirection] = useState<'OUTBOUND' | 'INBOUND'>('OUTBOUND')
  const [filter, setFilter] = useState('ALL')
  const [page, setPage] = useState(1)
  const [linePage, setLinePage] = useState(1)
  const [selected, setSelected] = useState<InventoryTransferRecord | null>(null)
  const scopeKey = JSON.stringify(scope)
  useEffect(() => { setPage(1); setLinePage(1); setSelected(null); setFilter('ALL'); setDirection('OUTBOUND') }, [scopeKey, identityKey])
  const query = useMemo<InventoryTransferListRequest | null>(() => scope && canView ? {
    ...scope, page, pageSize: 25, direction,
    ...(filter === 'ALL' ? {} : { status: filter as InventoryTransferListRequest['status'] })
  } : null, [scopeKey, canView, page, direction, filter])
  const transfers = useInventoryPage(identityKey, query, inventoryApi.transfers,
    (row, q) => row.legalEntityId === q.legalEntityId &&
      (q.direction === 'OUTBOUND' ? row.fromBranchId === q.branchId && row.fromWarehouseId === q.warehouseId :
        row.toBranchId === q.branchId && row.toWarehouseId === q.warehouseId), revision)
  const lineQuery = useMemo<InventoryTransferLineListRequest | null>(() => selected && scope && canView &&
    selected.legalEntityId === scope.legalEntityId &&
    (direction === 'OUTBOUND' ? selected.fromWarehouseId === scope.warehouseId && selected.fromBranchId === scope.branchId :
      selected.toWarehouseId === scope.warehouseId && selected.toBranchId === scope.branchId) ?
    { transferId: selected.id, page: linePage, pageSize: 25 } : null, [selected?.id, scopeKey, direction, canView, linePage])
  const lines = useInventoryPage(identityKey, lineQuery, inventoryApi.transferLines,
    (row) => !!row.id && !!row.productId && !!row.unitId, revision)
  return <section className="space-y-4 rounded-2xl border border-line bg-surface p-4" aria-label={t('sections.transfers')}>
    <header className="flex flex-wrap justify-between gap-3"><h2 className="text-lg font-bold">{t('sections.transfers')}</h2>
      <div className="flex gap-2">{canView && canManageTransfers && !!scope && onCreateTransfer && <button type="button" className={inventoryUiButton} onClick={onCreateTransfer}>{t('actions.createTransfer')}</button>}
        <button type="button" className={inventoryUiButton} disabled={!scope || !canView || transfers.loading} onClick={transfers.refresh}>{t('actions.refresh')}</button></div></header>
    {!scope ? <p role="status">{t('messages.selectWarehouse')}</p> : !canView ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> : <>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm">{t('fields.direction')}<select className={inventoryUiControl} value={direction} onChange={(e) => {
          setDirection(e.target.value as 'OUTBOUND' | 'INBOUND'); setPage(1); setSelected(null) }}>
          <option value="OUTBOUND">{t('values.outbound')}</option><option value="INBOUND">{t('values.inbound')}</option></select></label>
        <label className="text-sm">{t('fields.status')}<select className={inventoryUiControl} value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); setSelected(null) }}>
          <option value="ALL">{t('values.all')}</option>{INVENTORY_TRANSFER_STATUSES.map((v) => <option key={v} value={v}>{t(`transferStatuses.${v}`)}</option>)}
        </select></label>
      </div>
      <div className="overflow-x-auto rounded-xl border border-line"><table className="w-full min-w-[700px] text-sm"><thead className="bg-surface-secondary"><tr>
        <th className="p-3 text-start">{t('fields.code')}</th><th className="p-3 text-start">{t('fields.type')}</th>
        <th className="p-3 text-start">{t('fields.status')}</th><th className="p-3 text-start">{t('fields.lines')}</th>
        <th className="p-3 text-start">{t('fields.actions')}</th></tr></thead><tbody className="divide-y divide-line">
        {transfers.items.map((row) => <tr key={row.id}><td className="p-3" dir="ltr">{row.transferCode}</td><td className="p-3">{t(`transferTypes.${row.type}`)}</td>
          <td className="p-3">{t(`transferStatuses.${row.status}`)}</td><td className="p-3">{row.receivedLineCount} / {row.expectedLineCount}</td>
          <td className="p-3"><button type="button" className={inventoryUiButton} onClick={() => { setSelected(row); setLinePage(1); onTransferSelect?.(row) }}>{t('actions.viewLines')}</button></td></tr>)}
        {!transfers.loading && !transfers.error && transfers.items.length === 0 && <tr><td colSpan={5} className="p-5 text-center">{t('messages.empty')}</td></tr>}
      </tbody></table></div>
      {transfers.loading && <p role="status">{t('messages.loading')}</p>}{transfers.error && <p role="alert" className="text-danger">{t(transfers.error)}</p>}
      <footer className="flex justify-between text-sm"><span>{t('pagination.total', { total: transfers.total })}</span><div className="flex gap-2">
        <button type="button" className={inventoryUiButton} disabled={page <= 1 || transfers.loading} onClick={() => setPage((p) => p - 1)}>{t('actions.previous')}</button>
        <span>{page} / {Math.max(1, Math.ceil(transfers.total / 25))}</span>
        <button type="button" className={inventoryUiButton} disabled={page * 25 >= transfers.total || transfers.loading} onClick={() => setPage((p) => p + 1)}>{t('actions.next')}</button></div></footer>
      {selected && <section className="space-y-3 border-t border-line pt-4" aria-label={t('sections.transferLines')}>
        <h3 className="font-semibold">{t('sections.transferLines')}: <span dir="ltr">{selected.transferCode}</span></h3>
        <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-sm"><thead><tr><th className="p-2 text-start">{t('fields.product')}</th>
          <th className="p-2 text-start">{t('fields.requested')}</th><th className="p-2 text-start">{t('fields.shipped')}</th><th className="p-2 text-start">{t('fields.received')}</th><th className="p-2 text-start">{t('fields.status')}</th></tr></thead><tbody>
          {lines.items.map((row) => <tr key={row.id} className="border-t border-line"><td dir="ltr" className="p-2">{row.productId}</td>
            <td className="p-2" dir="ltr">{inventoryFormatScaled(row.requestedQuantityScaled, row.quantityScale)}</td>
            <td className="p-2" dir="ltr">{inventoryFormatScaled(row.shippedQuantityScaled, row.quantityScale)}</td>
            <td className="p-2" dir="ltr">{inventoryFormatScaled(row.receivedQuantityScaled, row.quantityScale)}</td>
            <td className="p-2">{row.status}</td></tr>)}</tbody></table></div>
        {lines.loading && <p role="status">{t('messages.loading')}</p>}{lines.error && <p role="alert" className="text-danger">{t(lines.error)}</p>}
        <div className="flex justify-end gap-2"><button type="button" className={inventoryUiButton} disabled={linePage <= 1 || lines.loading} onClick={() => setLinePage((p) => p - 1)}>{t('actions.previous')}</button>
          <span>{linePage} / {Math.max(1, Math.ceil(lines.total / 25))}</span><button type="button" className={inventoryUiButton} disabled={linePage * 25 >= lines.total || lines.loading} onClick={() => setLinePage((p) => p + 1)}>{t('actions.next')}</button></div>
      </section>}
    </>}
  </section>
}
