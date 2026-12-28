import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/inventory/components/InventoryTransfersPanel.tsx
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Plus,
  RefreshCw,
  Truck
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { transferText } from '../ui-policy'
import { INVENTORY_TRANSFER_STATUSES } from '../../../../../shared/contracts/inventory-transfers'
import type {
  InventoryTransferListRequest,
  InventoryTransferRecord,
  InventoryTransferLineListRequest
} from '../../../../../shared/contracts/inventory-transfers'
import {
  inventoryApi,
  inventoryUiButton,
  inventoryUiControl,
  useInventoryPage
} from '../hooks/useInventoryResources'
import type { InventoryPanelProps } from '../hooks/useInventoryResources'

export interface InventoryTransfersPanelProps extends InventoryPanelProps {
  readonly canManageTransfers: boolean
  readonly initialDirection?: 'OUTBOUND' | 'INBOUND'
  readonly onDirectionChange?: (direction: 'OUTBOUND' | 'INBOUND') => void
  readonly onCreateTransfer?: () => void
  readonly onTransferSelect?: (record: InventoryTransferRecord) => void
}
export default function InventoryTransfersPanel({
  identityKey,
  scope,
  canView,
  revision = 0,
  canManageTransfers,
  initialDirection = 'OUTBOUND',
  onDirectionChange,
  onCreateTransfer,
  onTransferSelect
}: InventoryTransfersPanelProps): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')
  const text = transferText(i18n.language)
  const [direction, setDirection] = useState<'OUTBOUND' | 'INBOUND'>(
    initialDirection
  )
  const [filter, setFilter] = useState('ALL')
  const [page, setPage] = useState(1)
  const [linePage, setLinePage] = useState(1)
  const [selected, setSelected] = useState<InventoryTransferRecord | null>(null)
  const scopeKey = JSON.stringify(scope)
  useEffect(() => {
    setPage(1)
    setLinePage(1)
    setSelected(null)
    setFilter('ALL')
    setDirection(initialDirection)
  }, [scopeKey, identityKey, initialDirection])
  const query = useMemo<InventoryTransferListRequest | null>(
    () =>
      scope && canView
        ? {
            ...scope,
            page,
            pageSize: 25,
            direction,
            ...(filter === 'ALL'
              ? {}
              : { status: filter as InventoryTransferListRequest['status'] })
          }
        : null,
    [scopeKey, canView, page, direction, filter]
  )
  const transfers = useInventoryPage(
    identityKey,
    query,
    inventoryApi.transfers,
    (row, q) =>
      row.legalEntityId === q.legalEntityId &&
      (q.direction === 'OUTBOUND'
        ? row.fromBranchId === q.branchId &&
          row.fromWarehouseId === q.warehouseId
        : row.toBranchId === q.branchId && row.toWarehouseId === q.warehouseId),
    revision,
    true
  )
  useEffect(() => {
    const max = Math.max(1, Math.ceil(transfers.total / 25))
    if (!transfers.loading && !transfers.error && page > max) setPage(max)
  }, [transfers.total, transfers.loading, transfers.error, page])
  const currentSelection =
    selected && transfers.items.find((row) => row.id === selected.id)
  const lineQuery = useMemo<InventoryTransferLineListRequest | null>(
    () =>
      !onTransferSelect &&
      currentSelection &&
      selected &&
      scope &&
      canView &&
      !transfers.loading &&
      !transfers.error &&
      selected.legalEntityId === scope.legalEntityId &&
      (direction === 'OUTBOUND'
        ? selected.fromWarehouseId === scope.warehouseId &&
          selected.fromBranchId === scope.branchId
        : selected.toWarehouseId === scope.warehouseId &&
          selected.toBranchId === scope.branchId)
        ? { transferId: selected.id, page: linePage, pageSize: 25 }
        : null,
    [
      selected?.id,
      currentSelection,
      scopeKey,
      direction,
      canView,
      linePage,
      onTransferSelect,
      transfers.loading,
      transfers.error
    ]
  )
  const lines = useInventoryPage(
    identityKey,
    lineQuery,
    inventoryApi.transferLines,
    (row) => !!row.id && !!row.productId && !!row.unitId,
    revision
  )
  useEffect(() => {
    const max = Math.max(1, Math.ceil(lines.total / 25))
    if (lineQuery && !lines.loading && !lines.error && linePage > max)
      setLinePage(max)
  }, [lineQuery, lines.total, lines.loading, lines.error, linePage])
  return (
    <section
      className="mb-panel mb-pro-surface space-y-2.5 rounded-app-md border border-line bg-surface p-3"
      aria-busy={transfers.loading}
      aria-label={t('sections.transfers')}
    >
      <header className="flex flex-wrap justify-between gap-3">
        <h2 className="text-lg font-bold flex flex-wrap items-center gap-2">
          <Truck
            size={20}
            aria-hidden="true"
            className="text-content-secondary"
          />
          {t('sections.transfers')}
        </h2>
        <div className="flex gap-2">
          {canView && canManageTransfers && !!scope && onCreateTransfer && (
            <button
              type="button"
              className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
              onClick={onCreateTransfer}
            >
              <Plus size={16} aria-hidden="true" />
              {t('actions.createTransfer')}
            </button>
          )}
          <button
            type="button"
            className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
            disabled={!scope || !canView || transfers.loading}
            onClick={transfers.refresh}
            aria-label={t('actions.refresh')}
            title={t('actions.refresh')}
          >
            <RefreshCw size={16} aria-hidden="true" />
          </button>
        </div>
      </header>
      {!scope ? (
        <p role="status">{t('messages.selectWarehouse')}</p>
      ) : !canView ? (
        <p role="alert">{t('errors.ACCESS_DENIED')}</p>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-sm">
              {t('fields.direction')}
              <select
                className={inventoryUiControl}
                value={direction}
                onChange={(e) => {
                  const value =
                    e.target.value === 'INBOUND' ? 'INBOUND' : 'OUTBOUND'
                  setDirection(value)
                  onDirectionChange?.(value)
                  setPage(1)
                  setSelected(null)
                }}
              >
                <option value="OUTBOUND">{text.outgoing}</option>
                <option value="INBOUND">{text.incoming}</option>
              </select>
            </label>
            <label className="text-sm">
              {t('fields.status')}
              <select
                className={inventoryUiControl}
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value)
                  setPage(1)
                  setSelected(null)
                }}
              >
                <option value="ALL">{t('values.all')}</option>
                {INVENTORY_TRANSFER_STATUSES.map((v) => (
                  <option key={v} value={v}>
                    {t(`transferStatuses.${v}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="mb-pro-table-scroll rounded-app-md border border-line">
            <table className="mb-pro-table text-start w-full min-w-[700px]" data-density="compact">
              <thead className="text-content-secondary bg-surface-secondary">
                <tr>
                  <th className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-content-secondary">
                    {t('fields.code')}
                  </th>
                  <th className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-content-secondary">
                    {text.source} / {text.destination}
                  </th>
                  <th className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-content-secondary">
                    {t('fields.status')}
                  </th>
                  <th className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-content-secondary">
                    {t('fields.lines')}
                  </th>
                  <th className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-content-secondary">
                    {t('fields.actions')}
                  </th>
                </tr>
              </thead>
              <tbody className="[&_tr:hover]:bg-surface-secondary/50 divide-y divide-line">
                {transfers.items.map((row) => (
                  <tr key={row.id}>
                    <td className="px-3 py-2" dir="ltr">
                      {row.transferCode}
                    </td>
                    <td className="px-3 py-2">
                      <span>{row.fromWarehouseName ?? text.unknown}</span>
                      <span className="text-content-secondary"> → </span>
                      <span>{row.toWarehouseName ?? text.unknown}</span>
                      <p className="text-xs text-content-secondary">
                        {row.fromBranchName ?? ''}
                        {row.fromBranchName && row.toBranchName ? ' / ' : ''}
                        {row.toBranchName ?? ''}
                      </p>
                    </td>
                    <td className="px-3 py-2">
                      <span className="inline-flex rounded-full bg-surface-secondary px-2 py-1 text-xs font-medium">
                        {t(`transferStatuses.${row.status}`)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                      {row.receivedLineCount} / {row.expectedLineCount}
                    </td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                        disabled={transfers.loading || !!transfers.error}
                        onClick={() => {
                          if (onTransferSelect) onTransferSelect(row)
                          else {
                            setSelected(row)
                            setLinePage(1)
                          }
                        }}
                        aria-label={t('actions.viewLines')}
                        title={t('actions.viewLines')}
                      >
                        <Eye size={16} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
                {!transfers.loading &&
                  !transfers.error &&
                  transfers.items.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-2 text-center">
                        {t('messages.empty')}
                      </td>
                    </tr>
                  )}
              </tbody>
            </table>
          </div>
          {transfers.loading && <p role="status">{t('messages.loading')}</p>}
          {transfers.error && (
            <p role="alert" className="text-danger">
              {t(transfers.error)}
            </p>
          )}
          <footer className="flex justify-between text-sm">
            <span>{t('pagination.total', { total: transfers.total })}</span>
            <div className="flex gap-2">
              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={page <= 1 || transfers.loading}
                onClick={() => setPage((p) => p - 1)}
                aria-label={t('actions.previous')}
                title={t('actions.previous')}
              >
                <ChevronLeft
                  size={16}
                  aria-hidden="true"
                  className="rtl:rotate-180"
                />
              </button>
              <span>
                {page} / {Math.max(1, Math.ceil(transfers.total / 25))}
              </span>
              <button
                type="button"
                className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                disabled={page * 25 >= transfers.total || transfers.loading}
                onClick={() => setPage((p) => p + 1)}
                aria-label={t('actions.next')}
                title={t('actions.next')}
              >
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  className="rtl:rotate-180"
                />
              </button>
            </div>
          </footer>
          {!onTransferSelect && currentSelection && selected && lineQuery && (
            <section
              className="space-y-3 border-t border-line pt-3"
              aria-label={t('sections.transferLines')}
            >
              <h3 className="font-semibold">
                {t('sections.transferLines')}:{' '}
                <span dir="ltr">{selected.transferCode}</span>
              </h3>
              <div className="mb-pro-table-scroll ">
                <table className="mb-pro-table text-start w-full min-w-[700px]" data-density="compact">
                  <thead>
                    <tr>
                      <th className="whitespace-nowrap font-semibold text-xs p-2 text-start">{t('fields.product')}</th>
                      <th className="whitespace-nowrap font-semibold text-xs p-2 text-start">
                        {t('fields.requested')}
                      </th>
                      <th className="whitespace-nowrap font-semibold text-xs p-2 text-start">{t('fields.shipped')}</th>
                      <th className="whitespace-nowrap font-semibold text-xs p-2 text-start">{t('fields.received')}</th>
                      <th className="whitespace-nowrap font-semibold text-xs p-2 text-start">{t('fields.status')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.items.map((row) => (
                      <tr key={row.id} className="border-t border-line">
                        <td dir="ltr" className="p-2">
                          {row.productName ?? text.unknown} {row.unitCode ?? ''}
                        </td>
                        <td className="p-2" dir="ltr">
                          {formatDisplayScaled(
                            row.requestedQuantityScaled,
                            row.quantityScale
                          )}
                        </td>
                        <td className="p-2" dir="ltr">
                          {formatDisplayScaled(
                            row.shippedQuantityScaled,
                            row.quantityScale
                          )}
                        </td>
                        <td className="p-2" dir="ltr">
                          {formatDisplayScaled(
                            row.receivedQuantityScaled,
                            row.quantityScale
                          )}
                        </td>
                        <td className="p-2">{row.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {lines.loading && <p role="status">{t('messages.loading')}</p>}
              {lines.error && (
                <p role="alert" className="text-danger">
                  {t(lines.error)}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                  disabled={linePage <= 1 || lines.loading}
                  onClick={() => setLinePage((p) => p - 1)}
                  aria-label={t('actions.previous')}
                  title={t('actions.previous')}
                >
                  <ChevronLeft
                    size={16}
                    aria-hidden="true"
                    className="rtl:rotate-180"
                  />
                </button>
                <span>
                  {linePage} / {Math.max(1, Math.ceil(lines.total / 25))}
                </span>
                <button
                  type="button"
                  className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
                  disabled={linePage * 25 >= lines.total || lines.loading}
                  onClick={() => setLinePage((p) => p + 1)}
                  aria-label={t('actions.next')}
                  title={t('actions.next')}
                >
                  <ChevronRight
                    size={16}
                    aria-hidden="true"
                    className="rtl:rotate-180"
                  />
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </section>
  )
}
