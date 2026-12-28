// src/renderer/src/features/inventory/components/InventoryTrackingPanel.tsx
import { useEffect, useState } from 'react'
import {
  ScanBarcode,
  Layers,
  Barcode,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Eye,
  Filter,
  PackageOpen,
  AlertTriangle
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  STOCK_LOT_STATUSES,
  SERIAL_NUMBER_STATUSES
} from '../../../../../shared/contracts/stock-tracking'
import type {
  StockLotListRequest,
  SerialNumberListRequest,
  StockLotRecord,
  SerialNumberRecord
} from '../../../../../shared/contracts/stock-tracking'
import {
  inventoryApi,
  inventoryUiButton,
  inventoryUiControl,
  useInventoryPage
} from '../hooks/useInventoryResources'
import type { InventoryPanelProps } from '../hooks/useInventoryResources'

export interface InventoryTrackingPanelProps extends InventoryPanelProps {
  readonly onLotSelect?: (record: StockLotRecord) => void
  readonly onSerialSelect?: (record: SerialNumberRecord) => void
}

const PAGE_SIZE = 25
const iconButton = `${inventoryUiButton} inline-flex min-w-10 items-center justify-center`
const th = 'px-3 py-2 text-start text-xs font-semibold text-content-secondary'
const td = 'px-3 py-3 align-middle text-sm'
const badge =
  'inline-flex rounded-md border border-line bg-surface-secondary px-2 py-1 text-xs font-medium'

export default function InventoryTrackingPanel(
  props: InventoryTrackingPanelProps
): React.JSX.Element {
  return (
    <ScopedPanel
      key={JSON.stringify([props.identityKey, props.scope, props.canView])}
      {...props}
    />
  )
}

function ScopedPanel({
  identityKey,
  scope,
  canView,
  revision = 0,
  onLotSelect,
  onSerialSelect
}: InventoryTrackingPanelProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  const [tab, setTab] = useState<'lots' | 'serials'>('lots')
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('ALL')
  const lotTab = tab === 'lots'
  const shared =
    scope && canView ? { ...scope, page, pageSize: PAGE_SIZE } : null
  const firstStatus = STOCK_LOT_STATUSES.find((value) => value === status)
  const secondStatus = SERIAL_NUMBER_STATUSES.find((value) => value === status)
  const firstRequest: StockLotListRequest | null =
    lotTab && shared
      ? { ...shared, ...(firstStatus ? { status: firstStatus } : {}) }
      : null
  const secondRequest: SerialNumberListRequest | null =
    !lotTab && shared
      ? { ...shared, ...(secondStatus ? { status: secondStatus } : {}) }
      : null
  const lots = useInventoryPage(
    identityKey,
    firstRequest,
    inventoryApi.lots,
    (row, query) =>
      row.legalEntityId === query.legalEntityId &&
      row.branchId === query.branchId &&
      row.warehouseId === query.warehouseId,
    revision,
    true
  )
  const serials = useInventoryPage(
    identityKey,
    secondRequest,
    inventoryApi.serials,
    (row, query) =>
      row.legalEntityId === query.legalEntityId &&
      row.branchId === query.branchId &&
      row.warehouseId === query.warehouseId,
    revision,
    true
  )
  const data = lotTab ? lots : serials
  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE))
  const hasActions = Boolean(lotTab ? onLotSelect : onSerialSelect)
  const columnCount = 5 + Number(hasActions)
  useEffect(() => {
    if (scope && canView && !data.loading && !data.error && page > pages)
      setPage(pages)
  }, [scope, canView, data.loading, data.error, page, pages])

  return (
    <section
      className="mb-panel mb-pro-surface space-y-2.5 rounded-app-md border border-line bg-surface p-3"
      aria-label={t('sections.tracking')}
      aria-busy={data.loading}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-lg">
          <ScanBarcode
            size={20}
            className="text-content-secondary"
            aria-hidden="true"
          />
          {t('sections.tracking')}
        </h2>
        <button
          className={iconButton}
          type="button"
          disabled={data.loading || !canView || !scope}
          onClick={data.refresh}
          title={t('actions.refresh')}
          aria-label={t('actions.refresh')}
        >
          <RefreshCw size={16} aria-hidden="true" />
        </button>
      </header>
      {!scope ? (
        <p role="status" className="text-sm text-content-secondary">
          {t('messages.selectWarehouse')}
        </p>
      ) : !canView ? (
        <p role="alert" className="text-sm text-danger">
          {t('errors.ACCESS_DENIED')}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div
              className="flex flex-wrap gap-1 rounded-app-md border border-line p-1"
              role="group"
              aria-label={t('sections.tracking')}
            >
              {(
                [
                  ['lots', Layers],
                  ['serials', Barcode]
                ] as const
              ).map(([value, Icon]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={tab === value}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-app-sm px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand ${tab === value ? 'bg-brand-soft text-brand' : 'text-content-secondary hover:bg-surface-secondary'}`}
                  onClick={() => {
                    if (tab !== value) {
                      setTab(value)
                      setPage(1)
                      setStatus('ALL')
                    }
                  }}
                >
                  <Icon size={16} aria-hidden="true" />
                  {t(`sections.${value}`)}
                </button>
              ))}
            </div>
            <label className="flex min-w-44 flex-col gap-1 text-sm">
              <span className="flex items-center gap-1 text-xs text-content-secondary">
                <Filter size={14} aria-hidden="true" />
                {t('fields.status')}
              </span>
              <select
                className={inventoryUiControl}
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value)
                  setPage(1)
                }}
              >
                <option value="ALL">{t('values.all')}</option>
                {(lotTab ? STOCK_LOT_STATUSES : SERIAL_NUMBER_STATUSES).map(
                  (value) => (
                    <option key={value} value={value}>
                      {t(
                        `${lotTab ? 'lotStatuses' : 'serialStatuses'}.${value}`
                      )}
                    </option>
                  )
                )}
              </select>
            </label>
          </div>
          {data.error && (
            <p
              role="alert"
              className="rounded-app-sm border border-line p-3 text-sm text-danger"
            >
              {t(data.error)}
            </p>
          )}
          {data.loading && (
            <p role="status" className="text-sm text-content-secondary">
              {t('messages.loading')}
            </p>
          )}
          <div className="mb-pro-table-scroll rounded-app-md border border-line">
            <table className="mb-pro-table text-start w-full min-w-[650px]" data-density="compact">
              <thead className="text-content-secondary bg-surface-secondary">
                <tr>
                  <th scope="col" className={th}>
                    {t('fields.identifier')}
                  </th>
                  <th scope="col" className={th}>
                    {t('fields.productId')}
                  </th>
                  <th scope="col" className={th}>
                    {t('fields.status')}
                  </th>
                  <th scope="col" className={th}>
                    {lotTab ? t('fields.quality') : t('fields.verification')}
                  </th>
                  <th scope="col" className={th}>
                    {lotTab ? t('fields.expiryDate') : t('fields.lotId')}
                  </th>
                  {hasActions && (
                    <th scope="col" className={th}>
                      {t('fields.actions')}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="[&_tr:hover]:bg-surface-secondary/50 divide-y divide-line">
                {lotTab
                  ? lots.items.map((row) => (
                      <tr
                        key={row.id}
                        className="hover:bg-surface-secondary/40"
                      >
                        <td className={td}>
                          <bdi className="font-medium">{row.lotNumber}</bdi>
                        </td>
                        <td className={td}>
                          <bdi className="font-mono text-xs break-all">
                            {row.productId}
                          </bdi>
                        </td>
                        <td className={td}>
                          <span className={badge}>
                            {t(`lotStatuses.${row.status}`)}
                          </span>
                        </td>
                        <td className={td}>
                          <span className={badge}>
                            {t(`qualityStatuses.${row.qualityStatus}`)}
                          </span>
                          {row.isRecallAffected && (
                            <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-danger">
                              <AlertTriangle size={14} aria-hidden="true" />
                              {t('messages.recalled')}
                            </span>
                          )}
                        </td>
                        <td className={td}>
                          <bdi className="tabular-nums">
                            {row.expiresOn?.slice(0, 10) ?? '—'}
                          </bdi>
                        </td>
                        {onLotSelect && (
                          <td className={td}>
                            <button
                              type="button"
                              className={iconButton}
                              disabled={data.loading || !!data.error}
                              onClick={() => onLotSelect(row)}
                              title={t('actions.view')}
                              aria-label={t('actions.view')}
                            >
                              <Eye size={16} aria-hidden="true" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  : serials.items.map((row) => (
                      <tr
                        key={row.id}
                        className="hover:bg-surface-secondary/40"
                      >
                        <td className={td}>
                          <bdi className="font-medium">{row.serialNumber}</bdi>
                        </td>
                        <td className={td}>
                          <bdi className="font-mono text-xs break-all">
                            {row.productId}
                          </bdi>
                        </td>
                        <td className={td}>
                          <span className={badge}>
                            {t(`serialStatuses.${row.status}`)}
                          </span>
                        </td>
                        <td className={td}>
                          {row.isVerified
                            ? t('verification.verified')
                            : row.requiresVerification
                              ? t('verification.pending')
                              : t('verification.notRequired')}
                        </td>
                        <td className={td}>
                          <bdi className="font-mono text-xs break-all">
                            {row.lotId ?? '—'}
                          </bdi>
                        </td>
                        {onSerialSelect && (
                          <td className={td}>
                            <button
                              type="button"
                              className={iconButton}
                              disabled={data.loading || !!data.error}
                              onClick={() => onSerialSelect(row)}
                              title={t('actions.view')}
                              aria-label={t('actions.view')}
                            >
                              <Eye size={16} aria-hidden="true" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                {!data.loading && !data.error && data.items.length === 0 && (
                  <tr>
                    <td
                      colSpan={columnCount}
                      className="p-5 text-center text-content-secondary"
                    >
                      <PackageOpen
                        size={24}
                        className="mx-auto mb-2"
                        aria-hidden="true"
                      />
                      {t('messages.empty')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <footer className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-content-secondary">
              {t('pagination.total', { total: data.total })}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={iconButton}
                disabled={page <= 1 || data.loading || !!data.error}
                onClick={() => setPage((n) => n - 1)}
                aria-label={t('actions.previous')}
                title={t('actions.previous')}
              >
                <ChevronLeft
                  size={16}
                  className="rtl:rotate-180"
                  aria-hidden="true"
                />
              </button>
              <bdi className="min-w-16 text-center tabular-nums">
                {page} / {data.loading && data.total === 0 ? '—' : pages}
              </bdi>
              <button
                type="button"
                className={iconButton}
                disabled={page >= pages || data.loading || !!data.error}
                onClick={() => setPage((n) => n + 1)}
                aria-label={t('actions.next')}
                title={t('actions.next')}
              >
                <ChevronRight
                  size={16}
                  className="rtl:rotate-180"
                  aria-hidden="true"
                />
              </button>
            </div>
          </footer>
        </>
      )}
    </section>
  )
}
