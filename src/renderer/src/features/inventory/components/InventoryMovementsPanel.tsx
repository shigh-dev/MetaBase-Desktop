import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isInventoryUuid } from '../../../../../shared/contracts/inventory-validation'
import { STOCK_MOVEMENT_TYPES } from '../../../../../shared/contracts/stock-movements'
import type { StockMovementRecord, StockMovementListRequest } from '../../../../../shared/contracts/stock-movements'
import { inventoryApi, inventoryFormatScaled, inventoryUiButton, inventoryUiControl, useInventoryPage } from '../hooks/useInventoryResources'
import type { InventoryPanelProps } from '../hooks/useInventoryResources'

export interface InventoryMovementsPanelProps extends InventoryPanelProps {
  readonly onSelect?: (record: StockMovementRecord) => void
}
export default function InventoryMovementsPanel({ identityKey, scope, canView, revision = 0, onSelect }: InventoryMovementsPanelProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState('ALL')
  const [productId, setProductId] = useState('')
  const scopeKey = JSON.stringify(scope)
  const validProductId = !productId.trim() || isInventoryUuid(productId.trim())
  useEffect(() => { setPage(1); setFilter('ALL'); setProductId('') }, [scopeKey, identityKey])
  const request = useMemo<StockMovementListRequest | null>(() => {
    if (!canView || !scope || !validProductId) return null
    const q = { ...scope, page, pageSize: 25 } as StockMovementListRequest
    return { ...q, ...(filter !== 'ALL' ? { movementType: filter } : {}),
      ...(productId.trim() ? { productId: productId.trim() } : {}) } as StockMovementListRequest
  }, [scopeKey, canView, page, filter, productId, validProductId])
  const state = useInventoryPage(identityKey, request, inventoryApi.movements,
    (row, q) => row.legalEntityId === q.legalEntityId && row.branchId === q.branchId &&
      row.warehouseId === q.warehouseId && (!q.productId || row.productId === q.productId), revision)
  const pages = Math.max(1, Math.ceil(state.total / 25))
  return <section className="space-y-4 rounded-2xl border border-line bg-surface p-4" aria-label={t('sections.movements')}>
    <header className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">{t('sections.movements')}</h2>
      <button type="button" className={inventoryUiButton} disabled={state.loading || !canView || !scope} onClick={state.refresh}>{t('actions.refresh')}</button></header>
    {!scope ? <p role="status">{t('messages.selectWarehouse')}</p> : !canView ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> : <>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm">{t('filters.movementType')}
          <select className={inventoryUiControl} value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1) }}>
            <option value="ALL">{t('values.all')}</option>
            {STOCK_MOVEMENT_TYPES.map((value) => <option key={value} value={value}>{t('movementTypes.'.concat(value))}</option>)}
          </select></label>
        <label className="text-sm">{t('fields.productId')}
          <input className={inventoryUiControl} value={productId} maxLength={36} onChange={(event) => { setProductId(event.target.value); setPage(1) }} dir="ltr" placeholder={t('placeholders.productUuid')} />
        </label>
      </div>
      {!validProductId && <p role="alert" className="text-danger">{t('errors.invalidForm')}</p>}
      <div className="overflow-x-auto rounded-xl border border-line"><table className="w-full min-w-[750px] text-sm">
        <thead className="bg-surface-secondary"><tr><th scope="col" className="p-3 text-start">{t('fields.type')}</th><th scope="col" className="p-3 text-start">{t('fields.source')}</th><th scope="col" className="p-3 text-start">{t('fields.product')}</th><th scope="col" className="p-3 text-start">{t('fields.quantity')}</th><th scope="col" className="p-3 text-start">{t('fields.date')}</th></tr></thead><tbody className="divide-y divide-line">
          {state.items.map((row) => <tr key={row.id} className="hover:bg-surface-secondary"><td className="p-3 text-start" >{t(`movementTypes.${row.movementType}`)}</td><td className="p-3 text-start" >{t(`sourceTypes.${row.sourceType}`)}</td><td className="p-3 text-start" dir="ltr">{row.productId}</td><td className="p-3 text-start" dir="ltr">{inventoryFormatScaled(row.quantityDeltaScaled, row.quantityScale)}</td><td className="p-3 text-start" >{new Date(row.occurredAt).toLocaleString()}</td>{onSelect && <td className="p-2"><button type="button" className={inventoryUiButton} onClick={() => onSelect(row)}>{t('actions.view')}</button></td>}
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
