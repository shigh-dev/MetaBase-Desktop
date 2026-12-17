// src/renderer/src/features/products/components/ProductOpeningStock.tsx

import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Warehouse, TriangleAlert, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useWarehouses } from '../../warehouses/hooks/useWarehouseCore'
import { findPresetUnit } from '../../../../../shared/contracts/product-presets'
import type { PresetUnitCode, PresetLanguage } from '../../../../../shared/contracts/product-presets'
import type { InventoryBranchScope } from '../../../../../shared/contracts/inventory-validation'
import type { WarehouseListRequest } from '../../../../../shared/contracts/warehouses'
import { isZeroProductOpeningQuantity } from '../../../../../shared/contracts/products'
import { parseOpeningQuantity, parseOpeningUnitCost } from '../../../../../shared/contracts/inventory-opening'
import { productErrorKey } from '../hooks/useProducts'

interface Props {
  identityKey: string
  scope: InventoryBranchScope | null
  allowed: boolean
  disabled: boolean
  unitCode: PresetUnitCode
  unitCost: string
  costCurrencyCode: 'AFN' | 'USD'
  onUnitCost: (value: string) => void
  onCostCurrency: (value: 'AFN' | 'USD') => void
  quantity: string
  warehouseId: string
  confirmed: boolean
  onQuantity: (value: string) => void
  onWarehouse: (value: string) => void
  onConfirmed: (value: boolean) => void
}

const fieldClass = 'min-h-10 w-full rounded-app-md border border-line bg-field px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const buttonClass = 'inline-flex min-h-9 items-center gap-1 rounded-app-sm border border-line px-3 text-xs font-semibold text-content hover:bg-surface-hover disabled:opacity-50'
const pageSize = 25

export default function ProductOpeningStock({ identityKey, scope, allowed, disabled, unitCode, unitCost, costCurrencyCode, onUnitCost, onCostCurrency, quantity, warehouseId, confirmed, onQuantity, onWarehouse, onConfirmed }: Props): React.JSX.Element {
  const { t, i18n } = useTranslation('products')
  const language: PresetLanguage = i18n.language.startsWith('en') ? 'en' : i18n.language.startsWith('ps') ? 'ps' : 'fa'
  const [page, setPage] = useState(1)
  const unit = findPresetUnit(unitCode)
  const zero = isZeroProductOpeningQuantity(quantity)
  const valid = zero || (!!unit && parseOpeningQuantity(quantity, unit.fractional ? 6 : 0) !== null)
  const query: WarehouseListRequest | null = scope && allowed && !zero && valid ? { ...scope, page, pageSize, status: 'ACTIVE' } : null
  const warehouses = useWarehouses(identityKey, query)
  const eligible = warehouses.items.filter(row => row.status === 'ACTIVE' && row.allowReceiving && !row.isVirtualWarehouse && !row.isQuarantineWarehouse && !row.requireLocationTracking && !row.requireBinTracking)
  const selected = eligible.some(row => row.id === warehouseId)
  const ready = !!query && !warehouses.loading && !warehouses.error && selected && parseOpeningUnitCost(unitCost) !== null

  useEffect(() => {
    if (confirmed && !ready) onConfirmed(false)
  }, [confirmed, ready, onConfirmed])

  function changePage(next: number): void {
    onWarehouse('')
    setPage(next)
  }

  return <section className="space-y-3 rounded-app-md border border-line bg-surface-secondary p-4" aria-label={t('opening.title')}>
    <header className="flex items-center gap-2"><Warehouse size={18} aria-hidden="true" className="text-content-secondary"/><h3 className="text-sm font-semibold text-content">{t('opening.title')}</h3></header>
    <label className="block"><span className="mb-2 block text-xs font-semibold text-content-secondary">{t('opening.quantity')} {unit ? `(${unit.names[language]})` : ''}</span>
      <input className={fieldClass} inputMode={unit?.fractional ? 'decimal' : 'numeric'} dir="ltr" maxLength={48} value={quantity} disabled={disabled || !allowed || !scope} aria-invalid={!valid} onChange={event => { onQuantity(event.target.value); onWarehouse(''); setPage(1) }}/>
      <span className="mt-1 block text-xs text-content-muted">{t(unit?.fractional ? 'opening.decimalHint' : 'opening.integerHint')}</span>
    </label>
    {(!scope || !allowed) && <p className="text-xs text-content-secondary">{t(!scope ? 'opening.branchRequired' : 'opening.permission')}</p>}
    {!valid && <p role="alert" className="text-xs text-danger">{t('opening.quantityInvalid')}</p>}
    {query && <>
      <label className="block"><span className="mb-2 block text-xs font-semibold text-content-secondary">{t('opening.unitCost')} *</span>
        <input className={fieldClass} inputMode="decimal" dir="ltr" maxLength={48} value={unitCost} disabled={disabled}
          aria-invalid={parseOpeningUnitCost(unitCost) === null} onChange={event => onUnitCost(event.target.value)} />
        {unitCost && parseOpeningUnitCost(unitCost) === null && <span role="alert" className="mt-1 block text-xs text-danger">{t('opening.costInvalid')}</span>}
      </label>
      <label className="block"><span className="mb-2 block text-xs font-semibold text-content-secondary">{t('opening.costCurrency')} *</span>
        <select className={fieldClass} value={costCurrencyCode} disabled={disabled} onChange={event => onCostCurrency(event.target.value === 'USD' ? 'USD' : 'AFN')}>
          <option value="AFN">AFN</option><option value="USD">USD</option>
        </select>
      </label>
      <label className="block"><span className="mb-2 block text-xs font-semibold text-content-secondary">{t('opening.warehouse')} *</span>
        <select className={fieldClass} value={selected ? warehouseId : ''} disabled={disabled || warehouses.loading || !!warehouses.error} onChange={event => onWarehouse(event.target.value)}>
          <option value="">{t('opening.selectWarehouse')}</option>
          {eligible.map(row => <option key={row.id} value={row.id}>{row.name} · {row.code}</option>)}
        </select>
      </label>
      {warehouses.loading && <p role="status" className="text-xs text-content-muted">{t('table.loading')}</p>}
      {warehouses.error && <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-danger"><span>{t(productErrorKey(warehouses.error.replace(/^errors\./, '')))}</span><button type="button" className={buttonClass} disabled={disabled} onClick={() => { onWarehouse(''); warehouses.refresh() }}><RefreshCw size={14}/>{t('actions.retry')}</button></div>}
      {!warehouses.loading && !warehouses.error && eligible.length === 0 && <p role="status" className="text-xs text-content-muted">{t('opening.noWarehouses')}</p>}
      {(page > 1 || warehouses.total > pageSize) && <div className="flex items-center justify-between gap-2">
        <button type="button" className={buttonClass} disabled={disabled || warehouses.loading || page === 1} onClick={() => changePage(page - 1)}><ChevronLeft size={14} className="rtl:rotate-180"/>{t('opening.previous')}</button>
        <span className="text-xs text-content-muted tabular-nums">{page}</span>
        <button type="button" className={buttonClass} disabled={disabled || warehouses.loading || !!warehouses.error || page * pageSize >= warehouses.total} onClick={() => changePage(page + 1)}>{t('opening.next')}<ChevronRight size={14} className="rtl:rotate-180"/></button>
      </div>}
      <div className="flex items-start gap-2 rounded-app-sm border border-line bg-surface p-3 text-xs text-content-secondary"><TriangleAlert size={17} aria-hidden="true" className="shrink-0 text-warning"/><p>{t('opening.policy')}</p></div>
      <label className="flex items-start gap-2 text-xs text-content"><input type="checkbox" checked={confirmed && ready} disabled={disabled || !ready} className="mt-0.5 size-4 accent-brand" onChange={event => onConfirmed(event.target.checked)}/><span>{t('opening.confirm')}</span></label>
    </>}
  </section>
}
