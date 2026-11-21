import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isInventoryUuid } from '../../../../../shared/contracts/inventory-validation'
import { STOCK_BALANCE_STATUSES } from '../../../../../shared/contracts/stock-balances'
import type { StockBalanceRecord, StockBalanceListRequest } from '../../../../../shared/contracts/stock-balances'
import { inventoryApi, inventoryFormatScaled, inventoryUiButton, inventoryUiControl, useInventoryPage } from '../hooks/useInventoryResources'
import type { InventoryPanelProps } from '../hooks/useInventoryResources'

export interface InventoryBalancesPanelProps extends InventoryPanelProps {
  readonly onSelect?: (record: StockBalanceRecord) => void
}
export default function InventoryBalancesPanel({ identityKey, scope, canView, revision = 0, onSelect }: InventoryBalancesPanelProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState('ALL')
  const [productId, setProductId] = useState('')
  const scopeKey = JSON.stringify(scope)
  const validProductId = !productId.trim() || isInventoryUuid(productId.trim())
  useEffect(() => { setPage(1); setFilter('ALL'); setProductId('') }, [scopeKey, identityKey])
  const request = useMemo<StockBalanceListRequest | null>(() => {
    if (!canView || !scope || !validProductId) return null
    const q = { ...scope, page, pageSize: 25 } as StockBalanceListRequest
    return { ...q, ...(filter !== 'ALL' ? { status: filter } : {}),
      ...(productId.trim() ? { productId: productId.trim() } : {}) } as StockBalanceListRequest
  }, [scopeKey, canView, page, filter, productId, validProductId])
  const state = useInventoryPage(identityKey, request, inventoryApi.balances,
    (row, q) => row.legalEntityId === q.legalEntityId && row.branchId === q.branchId &&
      row.warehouseId === q.warehouseId && (!q.productId || row.productId === q.productId), revision)
  const pages = Math.max(1, Math.ceil(state.total / 25))
  return <section className="space-y-4 rounded-2xl border border-line bg-surface p-4" aria-label={t('sections.balances')}>
    <header className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">{t('sections.balances')}</h2>
      <button type="button" className={inventoryUiButton} disabled={state.loading || !canView || !scope} onClick={state.refresh}>{t('actions.refresh')}</button></header>
    {!scope ? <p role="status">{t('messages.selectWarehouse')}</p> : !canView ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> : <>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm">{t('filters.status')}
          <select className={inventoryUiControl} value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1) }}>
            <option value="ALL">{t('values.all')}</option>
            {STOCK_BALANCE_STATUSES.map((value) => <option key={value} value={value}>{t('balanceStatuses.'.concat(value))}</option>)}
          </select></label>
        <label className="text-sm">{t('fields.productId')}
          <input className={inventoryUiControl} value={productId} maxLength={36} onChange={(event) => { setProductId(event.target.value); setPage(1) }} dir="ltr" placeholder={t('placeholders.productUuid')} />
        </label>
      </div>
      {!validProductId && <p role="alert" className="text-danger">{t('errors.invalidForm')}</p>}
      <div className="overflow-x-auto rounded-xl border border-line"><table className="w-full min-w-[750px] text-sm">
        <thead className="bg-surface-secondary"><tr><th scope="col" className="p-3 text-start">{t('fields.product')}</th><th scope="col" className="p-3 text-start">{t('fields.status')}</th><th scope="col" className="p-3 text-start">{t('fields.onHand')}</th><th scope="col" className="p-3 text-start">{t('fields.reserved')}</th><th scope="col" className="p-3 text-start">{t('fields.available')}</th><th scope="col" className="p-3 text-start">{t('fields.events')}</th></tr></thead><tbody className="divide-y divide-line">
          {state.items.map((row) => <tr key={row.id} className="hover:bg-surface-secondary"><td className="p-3 text-start" dir="ltr">{row.productId}</td><td className="p-3 text-start" >{t(`balanceStatuses.${row.status}`)}</td><td className="p-3 text-start" dir="ltr">{inventoryFormatScaled(row.onHandQuantityScaled, row.quantityScale)}</td><td className="p-3 text-start" dir="ltr">{inventoryFormatScaled(row.reservedQuantityScaled, row.quantityScale)}</td><td className="p-3 text-start" dir="ltr">{inventoryFormatScaled(row.availableQuantityScaled, row.quantityScale)}</td><td className="p-3 text-start" dir="ltr">{row.sourceMovementCount}</td>{onSelect && <td className="p-2"><button type="button" className={inventoryUiButton} onClick={() => onSelect(row)}>{t('actions.view')}</button></td>}
          </tr>)}
          {!state.loading && !state.error && state.items.length === 0 && <tr><td className="p-5 text-center" colSpan={9}>{t('messages.empty')}</td></tr>}
        </tbody></table></div>
      {state.loading && <p role="status">{t('messages.loading')}</p>}
      {state.error && <p role="alert" className="text-danger">{t(state.error)}</p>}
      <footer className="flex items-center justify-between gap-3 text-sm"><span>{t('pagination.total', { total: state.total })}</span>
        <div className="flex items-center gap-3"><button type="button" className={inventoryUiButton} disabled={page <= 1 || state.loading} onClick={() => setPage((v) => v - 1)}>{t('actions.previous')}</button>
          <span>{page} / {pages}</span><button type="button" className={inventoryUiButton} disabled={page >= pages || state.loading} onClick={() => setPage((v) => v + 1)}>{t('actions.next')}</button></div></footer>
      </>}
  </section>
}
