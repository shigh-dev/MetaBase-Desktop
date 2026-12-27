// src/renderer/src/features/products/components/ProductForm.tsx

import { Link } from 'react-router'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { PackagePlus, Save, X } from 'lucide-react'
import { toast } from 'sonner'
import { isCreateProductRequest, isUpdateProductRequest, isProductText, isProductMultilineText, isProductNullableText, isZeroProductOpeningQuantity, isProductOpeningStockRequest } from '../../../../../shared/contracts/products'
import type { ProductRecord, ProductBasicValues, ProductReference, ProductOpeningStockRequest, ProductOpeningStockResult } from '../../../../../shared/contracts/products'
import { CATALOG_METHODS, type CatalogUnit, type CatalogUnitListRequest } from '../../../../../shared/contracts/catalog'
import { useCatalogList } from '../../catalog/hooks/useCatalog'
import type { PresetLanguage } from '../../../../../shared/contracts/product-presets'
import { productsApi, useProductMutation, productErrorKey } from '../hooks/useProducts'
import { productUnitLabel } from '../product-presentation'
import ProductCategoryPicker from './ProductCategoryPicker'
import { useOpeningCurrencies } from '../../inventory/components/OpeningCostCurrencyField'
import { makeOpeningFx, calculateOpeningFx } from '../../../../../shared/contracts/inventory-opening-fx'
import ProductStockFields from './ProductStockFields'
import ProductPriceFields, { emptyPriceDraft, initialPriceFromDraft, type PriceDraft } from './ProductPriceFields'
import { createCenterProduct } from '../hooks/useProductCenter'
import { isProductCenterCreateRequest, type ProductCenterCreateRequest } from '../../../../../shared/contracts/product-center'
import type { InventoryBranchScope } from '../../../../../shared/contracts/inventory-validation'
import { parseOpeningQuantity, parseOpeningUnitCost } from '../../../../../shared/contracts/inventory-opening'

export interface ProductFormProps {
  product?: ProductRecord | null
  identityKey: string
  canManage: boolean
  openingScope?: InventoryBranchScope | null
  canOpenStock?: boolean
  canPrice?: boolean
  initialWarehouseId?:string
  onSaved: (product: ProductRecord, opening?: ProductOpeningStockResult | null) => void
  onCancel: () => void
}

const fieldClass = 'min-h-10 w-full rounded-app-md border border-line bg-field px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const labelClass = 'mb-2 block text-xs font-semibold text-content-secondary'

export default function ProductForm({ product = null, identityKey, canManage, openingScope = null, canOpenStock = false, canPrice = false, initialWarehouseId='', onSaved, onCancel }: ProductFormProps): React.JSX.Element {
  const { t, i18n } = useTranslation('products')
  const language: PresetLanguage = i18n.language.startsWith('en') ? 'en' : i18n.language.startsWith('ps') ? 'ps' : 'fa'
  const mutation = useProductMutation()
  const [requestId] = useState(() => crypto.randomUUID())
  const [attempt, setAttempt] = useState<ProductCenterCreateRequest | null>(null)
  const [sale,setSale] = useState<PriceDraft[]>([emptyPriceDraft])
  const [purchase,setPurchase] = useState<PriceDraft>(emptyPriceDraft)
  const [minimum,setMinimum] = useState('')
  const [name, setName] = useState(product?.name ?? '')
  const [category, setCategory] = useState<ProductReference | null>(product?.category ?? null)
  const [description, setDescription] = useState(product?.description ?? '')
  const [model, setModel] = useState(product?.modelName ?? '')
  const units = useCatalogList<CatalogUnit, CatalogUnitListRequest>(CATALOG_METHODS.UNITS_LIST, { page: 1, pageSize: 100, status: 'ACTIVE' }, identityKey)
  const [unit, setUnit] = useState<CatalogUnit | null>(null)
  const selectedUnit = unit
  useEffect(() => {
    if (!unit && !units.loading && !units.error && !units.query.search && units.query.page === 1) {
      const defaultUnit = units.items.find(row => row.code === 'AF-PCS')
      if (defaultUnit) setUnit(defaultUnit)
    }
  }, [unit, units.items, units.loading, units.error, units.query.search, units.query.page])
  const [localError, setLocalError] = useState<string | null>(null)
  const [baseVersion, setBaseVersion] = useState(product?.version ?? null)
  const [dirty, setDirty] = useState(false)
  const [quantity, setQuantity] = useState('0')
  const [unitCost, setUnitCost] = useState('')
  const [costCurrencyCode, setCostCurrencyCode] = useState('')
  const currencyResource = useOpeningCurrencies(identityKey, openingScope, !product && canOpenStock && !isZeroProductOpeningQuantity(quantity))
  const selectedCurrency = costCurrencyCode || currencyResource.config?.baseCurrencyCode || ''
  const openingFx = makeOpeningFx(currencyResource.config, selectedCurrency)
  const [warehouseId, setWarehouseId] = useState(initialWarehouseId)
  const [openingConfirmed, setOpeningConfirmed] = useState(false)
  const readOnly = !canManage || product?.isSystemProtected === true || product?.status === 'ARCHIVED'
  const stale = product !== null && baseVersion !== product.version

  function reset(): void {
    setName(product?.name ?? '')
    setCategory(product?.category ?? null)
    setDescription(product?.description ?? '')
    setModel(product?.modelName ?? '')
    setBaseVersion(product?.version ?? null)
    setDirty(false)
    setLocalError(null)
    mutation.clearError()
  }

  useEffect(() => {
    if (!dirty && stale) reset()
  }, [product?.version, dirty, stale])

  function changed(): void {
    setDirty(true)
    setLocalError(null)
    mutation.clearError()
  }

  function fail(key: string): void {
    setLocalError(key)
    toast.error(t(key))
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (readOnly || mutation.saving) return
    if (stale) { fail('errors.conflict'); return }
    const values: ProductBasicValues = { name: name.trim(), categoryId: category?.id ?? null, description: description.trim() || null, modelName: model.trim() || null }
    if (!isProductText(values.name, 2, 160)) { fail('simpleForm.invalidName'); return }
    if (!isProductMultilineText(values.description, 4000)) { fail('simpleForm.invalidDescription'); return }
    if (!isProductNullableText(values.modelName, 160)) { fail('simpleForm.invalidModel'); return }
    try {
      let saved: ProductRecord
      let openingResult: ProductOpeningStockResult | null = null
      if (product) {
        const request = { ...values, productId: product.id, version: product.version }
        if (!isUpdateProductRequest(request)) { fail('errors.invalidRequest'); return }
        saved = await mutation.execute(() => productsApi.update(request))
      } else {
        if (!selectedUnit || units.loading || units.error) { fail("errors.invalidRequest"); return }
        let openingStock: ProductOpeningStockRequest | undefined
        if (!isZeroProductOpeningQuantity(quantity)) {
          const scale = selectedUnit.quantityScale
          if (parseOpeningQuantity(quantity, scale) === null) { fail('opening.quantityInvalid'); return }
          if (!openingScope || !canOpenStock) { fail('opening.permission'); return }
          if (!warehouseId) { fail('opening.warehouseRequired'); return }
          if (!openingFx) { fail('opening.currencyInvalid'); return }
          const unitCostMinor = parseOpeningUnitCost(unitCost, openingFx.sourceScale)
          if (unitCostMinor === null || !calculateOpeningFx(BigInt(unitCostMinor), BigInt(parseOpeningQuantity(quantity, scale)!), scale, openingFx)) { fail('opening.costInvalid'); return }
          if (!openingConfirmed) { fail('opening.confirmRequired'); return }
          openingStock = { ...openingScope, warehouseId, quantity: quantity.trim(), unitCostMinor, costCurrencyCode: selectedCurrency, fx: openingFx, confirmed: true }
          if (!isProductOpeningStockRequest(openingStock, selectedUnit.quantityScale)) { fail('opening.quantityInvalid'); return }
        }
        const request = { ...values, baseUnitId: selectedUnit.id, defaultLocale: language === 'en' ? 'en-US' as const : language === 'ps' ? 'ps-AF' as const : 'fa-AF' as const, ...(openingStock ? { openingStock } : {}) }
        if (!isCreateProductRequest(request)) { fail('errors.invalidRequest'); return }
        const salePrices=sale.map(initialPriceFromDraft), purchasePrice=initialPriceFromDraft(purchase)
        if(salePrices.some(price=>price===undefined) || purchasePrice===undefined ||
          ((salePrices.some(Boolean)||purchasePrice)&&(!canPrice||!openingScope))) {fail('center.invalidPrice');return}
        const selectedSales=salePrices.filter((price): price is NonNullable<typeof price>=>price!=null)
        const [salePrice=null,...additionalSales]=selectedSales
        const threshold=minimum.trim()||null
        if(threshold!==null && parseOpeningQuantity(threshold,selectedUnit.quantityScale)===null) {fail('center.invalidMinimum');return}
        const payload:ProductCenterCreateRequest={requestId,product:request,scope:openingScope,sale:salePrice,additionalSales,purchase:purchasePrice,minimum:threshold}
        if (!isProductCenterCreateRequest(payload)) {fail('center.invalidPrice');return}
        // Keep the operation UUID stable; a retry after uncertain IPC completion cannot duplicate the product.
        setAttempt(payload)
        const created = await mutation.execute(() => createCenterProduct(identityKey,payload))
        saved = created.product
        openingResult = created.product.openingStock
      }
      if (!saved || saved.tenantId !== identityKey.split(':')[0] || (product && saved.id !== product.id) || !Number.isSafeInteger(saved.version)) throw new Error('PRODUCT_INVALID_RESPONSE')
      setName(saved.name)
      setCategory(saved.category)
      setDescription(saved.description ?? '')
      setModel(saved.modelName ?? '')
      setBaseVersion(saved.version)
      setDirty(false)
      onSaved(saved, openingResult)
    } catch (error: unknown) {
      const key = productErrorKey(error)
      if (key === 'opening.currencyInvalid') {
        setOpeningConfirmed(false)
        currencyResource.retry()
      }
      fail(key)
    }
  }

  return <form onSubmit={event => void save(event)} noValidate className="mb-panel space-y-3 rounded-app-lg border border-line bg-surface p-4">
    <header className="flex items-center gap-3 border-b border-line pb-3">
      <span className="flex size-11 items-center justify-center rounded-app-md bg-surface-secondary text-content-secondary"><PackagePlus size={22} aria-hidden="true"/></span>
      <div><h2 className="font-semibold text-content">{t(product ? 'editProduct' : 'newProduct')}</h2><p className="text-xs text-content-muted">{product ? product.code : t('simpleForm.codeHint')}</p></div>
    </header>
    <fieldset disabled={readOnly || mutation.saving} className="space-y-3">
      <label className="block"><span className={labelClass}>{t('fields.name')} *</span><input required maxLength={160} value={name} placeholder={t('simpleForm.nameExample')} onChange={event => { setName(event.target.value); changed() }} className={fieldClass}/></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <ProductCategoryPicker identityKey={identityKey} value={category} label={t('fields.category')} emptyLabel={t('simpleForm.none')} disabled={readOnly || mutation.saving} onChange={item => { setCategory(item); changed() }}/>
        <label><span className={labelClass}>{t('fields.baseUnit')} *</span>{product ? <><input readOnly value={productUnitLabel(product, i18n.language)} className={fieldClass}/><span className="mt-1 block text-xs text-content-muted">{t('simpleForm.unitLocked')}</span></> : <><input type="search" className={fieldClass} aria-label={t('fields.baseUnit')} placeholder={t('fields.baseUnit')} value={units.query.search ?? ''} onChange={event => units.setQuery(q => ({...q, page: 1, search: event.target.value}))}/>
        <select value={selectedUnit?.id ?? ''} className={fieldClass} disabled={units.loading || !!units.error} onChange={event => { setUnit(units.items.find(row => row.id === event.target.value) ?? null); setOpeningConfirmed(false); changed() }}>
          <option value="">—</option>
          {selectedUnit && !units.items.some(row => row.id === selectedUnit.id) && <option value={selectedUnit.id}>{selectedUnit.name}</option>}
          {units.items.map(row => <option key={row.id} value={row.id}>{row.name} ({row.code})</option>)}
        </select>{units.error && <button type="button" onClick={units.refresh}>{t('actions.retry')}</button>}
        {units.total > units.query.pageSize && <div className="flex gap-2"><button type="button" disabled={units.query.page === 1} onClick={() => units.setQuery(q => ({...q,page:q.page-1}))}>‹</button><span>{units.query.page}</span><button type="button" disabled={units.query.page*units.query.pageSize >= units.total} onClick={() => units.setQuery(q => ({...q,page:q.page+1}))}>›</button></div>}</>}</label>
        <label><span className={labelClass}>{t('fields.modelName')} <span className="font-normal">({t('simpleForm.optional')})</span></span><input maxLength={160} value={model} placeholder={t('simpleForm.modelExample')} onChange={event => { setModel(event.target.value); changed() }} className={fieldClass}/></label>
      </div>
      {!product && <label className="block"><span className={labelClass}>{t('center.minimum')} ({t('simpleForm.optional')})</span><input className={fieldClass} value={minimum} inputMode="decimal" maxLength={48} onChange={event=>{setMinimum(event.target.value);changed()}}/></label>}
      {!product && canPrice && openingScope && <ProductPriceFields identity={identityKey} entityId={openingScope.legalEntityId} sale={sale} purchase={purchase} onSale={draft=>{setSale(draft);changed()}} onPurchase={draft=>{setPurchase(draft);changed()}} disabled={readOnly||mutation.saving}/>}
      {!product && <ProductStockFields identityKey={identityKey} scope={openingScope} allowed={canOpenStock} disabled={readOnly || mutation.saving}
        unit={selectedUnit} unitCost={unitCost} costCurrencyCode={selectedCurrency} currencyResource={currencyResource}
        onUnitCost={value => { setUnitCost(value); setOpeningConfirmed(false); changed() }}
        onCostCurrency={value => { setCostCurrencyCode(value); setOpeningConfirmed(false); changed() }} quantity={quantity} warehouseId={warehouseId} confirmed={openingConfirmed}
        onQuantity={value => { setQuantity(value); setOpeningConfirmed(false); changed() }}
        onWarehouse={value => { setWarehouseId(value); setOpeningConfirmed(false); changed() }}
        onConfirmed={value => { setOpeningConfirmed(value); changed() }}/>}
      <label className="block"><span className={labelClass}>{t('fields.description')} <span className="font-normal">({t('simpleForm.optional')})</span></span><textarea rows={3} maxLength={4000} value={description} placeholder={t('simpleForm.descriptionExample')} onChange={event => { setDescription(event.target.value); changed() }} className={`${fieldClass} py-3`}/></label>
    </fieldset>
    {stale && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-danger">{t('errors.conflict')}<button type="button" onClick={reset} className="underline">{t('actions.refresh')}</button></div>}
    {!product && attempt && (localError || mutation.error) && <Link className="text-sm text-brand underline" to={`/products/${requestId}`}>{t('center.checkRegistration')}</Link>}
    {(localError || mutation.error) && <p role="alert" className="text-sm text-danger">{t(localError ?? mutation.error ?? 'errors.unknown')}</p>}
    <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
      <button type="submit" disabled={readOnly || mutation.saving || stale} className="inline-flex min-h-10 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-50"><Save size={17} aria-hidden="true"/>{t(mutation.saving ? 'actions.saving' : 'actions.save')}</button>
      <button type="button" disabled={mutation.saving} onClick={onCancel} className="hover:bg-surface-secondary inline-flex min-h-10 items-center gap-2 rounded-app-md border border-line px-4 text-sm text-content hover:bg-surface-hover"><X size={17} aria-hidden="true"/>{t('actions.cancel')}</button>
    </footer>
  </form>
}
