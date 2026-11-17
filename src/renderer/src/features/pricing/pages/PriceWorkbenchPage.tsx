// src/renderer/src/features/pricing/pages/PriceWorkbenchPage.tsx
// Real product/variant/unit selectors + server-side price preview + audit history.

import { useEffect, useMemo, useState } from 'react'
import { Calculator, History, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'
import type { PriceListRecord, PriceListType, PriceQuoteRequest } from '../../../../../shared/contracts/pricing'
import { PRICE_LIST_TYPES, isPriceQuoteRequest } from '../../../../../shared/contracts/pricing'
import { PRODUCT_METHODS } from '../../../../../shared/contracts/products'
import { hasNavigationPermission } from '../../../app/navigation/registry'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { useSettings } from '../../settings/SettingsProvider'
import { ensurePricingTranslations } from '../routes'
import { PRICING_UI_PERMISSIONS } from '../navigation'
import CurrencyPicker from '../components/CurrencyPicker'
import PriceHistory from '../components/PriceHistory'
import PriceQuotePreview from '../components/PriceQuotePreview'
import { priceListsApi } from '../hooks/usePriceLists'
import { pricingErrorKey } from '../hooks/usePricing'
import { decimalToScaled } from '../hooks/usePriceItems'

type ProductChoice = {
  id: string
  name: string
  code: string
  status: string
}
type VariantChoice = {
  id: string
  name: string | null
  displayName: string | null
  variantKey: string
  status: string
}
type UnitChoice = {
  id: string
  unitId: string
  unitOwnerKey: string
  unitName: string
  unitSymbol: string | null
  quantityScale: number
  productVariantId: string | null
  status: string
}

const fieldClass = 'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const labelClass = 'mb-2 block text-xs font-semibold text-content-secondary'

function nowLocalDateTime(): string {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString().slice(0, 16)
}

function PricingWorkbenchContent({
  identityKey, workspace
}: {
  readonly identityKey: string
  readonly workspace: WorkspaceContextResult
}): React.JSX.Element {
  const { t } = useTranslation('pricing')
  const { snapshot } = useSettings()
  const configuredSize = snapshot?.preferences.defaultPageSize ?? 20
  const historyPageSize = Number.isSafeInteger(configuredSize)
    ? Math.max(1, Math.min(100, configuredSize)) : 20
  const canQuote = hasNavigationPermission(workspace, {
    code: PRICING_UI_PERMISSIONS.QUOTE, scope: 'TENANT'
  })
  const canHistory = hasNavigationPermission(workspace, {
    code: PRICING_UI_PERMISSIONS.CHANGES_VIEW, scope: 'TENANT'
  })
  const canCurrencies = hasNavigationPermission(workspace, {
    code: PRICING_UI_PERMISSIONS.CURRENCIES_VIEW, scope: 'TENANT'
  })
  const canLists = hasNavigationPermission(workspace, {
    code: PRICING_UI_PERMISSIONS.VIEW, scope: 'TENANT'
  })

  const [productSearch, setProductSearch] = useState('')
  const [products, setProducts] = useState<readonly ProductChoice[]>([])
  const [product, setProduct] = useState<ProductChoice | null>(null)
  const [productLoading, setProductLoading] = useState(false)
  const [referencesLoading, setReferencesLoading] = useState(false)
  const [referencesError, setReferencesError] = useState<string | null>(null)
  const [variants, setVariants] = useState<readonly VariantChoice[]>([])
  const [units, setUnits] = useState<readonly UnitChoice[]>([])
  const [variantId, setVariantId] = useState('')
  const [unitKey, setUnitKey] = useState('')
  const [currencyCode, setCurrencyCode] = useState<string | null>(null)
  const [priceLists, setPriceLists] = useState<readonly PriceListRecord[]>([])
  const [priceListId, setPriceListId] = useState('')
  const [priceListType, setPriceListType] = useState<PriceListType>('RETAIL')
  const [quantity, setQuantity] = useState('1')
  const [atLocal, setAtLocal] = useState(nowLocalDateTime)
  const [revision, setRevision] = useState(0)

  // Search uses the exact same product RPC as Product Management, not a mock list.
  useEffect(() => {
    let cancelled = false
    setProductLoading(true)
    const timeout = window.setTimeout(() => {
      void window.api.rpc.invoke<{ items: ProductChoice[] }>(
        PRODUCT_METHODS.LIST,
        { page: 1, pageSize: 100, search: productSearch.trim(), status: 'ACTIVE', kind: 'ALL' }
      ).then((data) => {
        if (!cancelled) { setProducts(data.items); setReferencesError(null) }
      }).catch(() => {
        if (!cancelled) { setProducts([]); setReferencesError('errors.accessDenied') }
      }).finally(() => { if (!cancelled) setProductLoading(false) })
    }, 250)
    return () => { cancelled = true; window.clearTimeout(timeout) }
  }, [identityKey, productSearch, revision])

  // Variant and unit selections are always resolved for the selected product.
  useEffect(() => {
    let cancelled = false
    setVariants([])
    setUnits([])
    setReferencesError(null)
    if (!product) { setReferencesLoading(false); return () => { cancelled = true } }
    setReferencesLoading(true)
    void (async () => {
      try {
        const foundVariants: VariantChoice[] = []
        const foundUnits: UnitChoice[] = []
        for (let page = 1; page <= 10; page++) {
          const response = await window.api.rpc.invoke<{ items: VariantChoice[]; total: number }>(
            PRODUCT_METHODS.VARIANTS_LIST,
            { productId: product.id, page, pageSize: 100 }
          )
          foundVariants.push(...response.items)
          if (!response.items.length || foundVariants.length >= response.total) break
        }
        for (let page = 1; page <= 10; page++) {
          const response = await window.api.rpc.invoke<{ items: UnitChoice[]; total: number }>(
            PRODUCT_METHODS.UNITS_LIST,
            { productId: product.id, page, pageSize: 100 }
          )
          foundUnits.push(...response.items)
          if (!response.items.length || foundUnits.length >= response.total) break
        }
        if (!cancelled) { setVariants(foundVariants); setUnits(foundUnits) }
      } catch (cause: unknown) {
        if (!cancelled) setReferencesError(pricingErrorKey(cause))
      } finally { if (!cancelled) setReferencesLoading(false) }
    })()
    return () => { cancelled = true }
  }, [identityKey, product?.id, revision])

  // Price lists are looked up in the selected currency and can be omitted
  // to let the server choose the best eligible list.
  useEffect(() => {
    let cancelled = false
    setPriceLists([])
    if (!currencyCode || !canLists) return () => { cancelled = true }
    void (async () => {
      try {
        const rows: PriceListRecord[] = []
        for (let page = 1; page <= 10; page++) {
          const response = await priceListsApi.list({
            page, pageSize: 100, status: 'ACTIVE', type: 'ALL', currencyCode
          })
          rows.push(...response.items)
          if (!response.items.length || rows.length >= response.total) break
        }
        if (!cancelled) setPriceLists(rows)
      } catch (cause: unknown) {
        if (!cancelled) setReferencesError(pricingErrorKey(cause))
      }
    })()
    return () => { cancelled = true }
  }, [identityKey, currencyCode, canLists, revision])

  const selectedVariant = variants.find((row) => row.id === variantId) ?? null
  const activeVariants = variants.filter((row) => row.status === 'ACTIVE')
  const availableUnits = units.filter((row) =>
    row.status === 'ACTIVE' &&
    (row.productVariantId === null || row.productVariantId === (variantId || null))
  ).filter((row, index, all) =>
    all.findIndex((other) => other.unitId === row.unitId &&
      other.unitOwnerKey === row.unitOwnerKey) === index
  )
  const optionKey = (unit: UnitChoice) => `${unit.unitOwnerKey}\u001f${unit.unitId}`
  const selectedUnit = availableUnits.find((row) => optionKey(row) === unitKey) ?? null
  const selectedList = priceLists.find((row) => row.id === priceListId) ?? null

  const requestedQuote = useMemo<PriceQuoteRequest | null>(() => {
    if (!canQuote || !product || !selectedUnit || !currencyCode) return null
    if (variantId && (!selectedVariant || selectedVariant.status !== 'ACTIVE')) return null
    if (priceListId && !selectedList) return null
    const quantityScaled = decimalToScaled(quantity, selectedUnit.quantityScale)
    if (quantityScaled === null || BigInt(quantityScaled) <= 0n) return null
    const date = new Date(atLocal)
    if (!Number.isFinite(date.getTime())) return null
    const candidate: PriceQuoteRequest = {
      productId: product.id,
      productVariantId: variantId || null,
      unitId: selectedUnit.unitId,
      unitOwnerKey: selectedUnit.unitOwnerKey,
      currencyCode,
      quantityScaled,
      quantityScale: selectedUnit.quantityScale,
      at: date.toISOString(),
      priceListId: selectedList?.id ?? null,
      legalEntityId: selectedList?.legalEntityId ?? null,
      type: selectedList?.type ?? priceListType
    }
    return isPriceQuoteRequest(candidate) ? candidate : null
  }, [canQuote, product, selectedUnit, currencyCode, variantId,
      selectedVariant, quantity, atLocal, selectedList, priceListType])

  const selectProduct = (id: string): void => {
    setProduct(products.find((row) => row.id === id) ?? null)
    setVariantId('')
    setUnitKey('')
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Calculator size={23} aria-hidden="true"/>
          </div>
          <div>
            <h1 className="text-2xl font-bold text-content">{t('sections.workbench')}</h1>
            <p className="mt-2 text-sm text-content-secondary">{t('messages.quoteInformational')}</p>
          </div>
        </div>
        <button type="button" onClick={() => setRevision((old) => old + 1)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm">
          <RefreshCw size={16} aria-hidden="true"/>{t('actions.refresh')}
        </button>
      </header>

      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
        <h2 className="mb-5 text-base font-bold text-content">{t('sections.quote')}</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <label className="block md:col-span-2 xl:col-span-3">
            <span className={labelClass}>{t('actions.search')} — {t('fields.product')}</span>
            <input type="search" maxLength={120} value={productSearch}
              onChange={(event) => setProductSearch(event.target.value)}
              placeholder={t('fields.product')} className={fieldClass}/>
          </label>
          <label className="block">
            <span className={labelClass}>{t('fields.product')}</span>
            <select value={product?.id ?? ''} disabled={productLoading && products.length === 0}
              onChange={(event) => selectProduct(event.target.value)} className={fieldClass}>
              <option value="">{t('actions.select')} — {t('fields.product')}</option>
              {product && !products.some((row) => row.id === product.id) && (
                <option key={product.id} value={product.id}>{product.name} ({product.code})</option>
              )}
              {products.filter((row) => row.status === 'ACTIVE').map((row) => (
                <option key={row.id} value={row.id}>{row.name} ({row.code})</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>{t('fields.variant')}</span>
            <select value={variantId} disabled={!product || referencesLoading}
              onChange={(event) => { setVariantId(event.target.value); setUnitKey('') }}
              className={fieldClass}>
              <option value="">—</option>
              {activeVariants.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.displayName ?? row.name ?? row.variantKey}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>{t('fields.unit')}</span>
            <select value={unitKey} disabled={!product || referencesLoading}
              onChange={(event) => setUnitKey(event.target.value)} className={fieldClass}>
              <option value="">{t('actions.select')} — {t('fields.unit')}</option>
              {availableUnits.map((row) => (
                <option key={row.id} value={optionKey(row)}>
                  {row.unitName}{row.unitSymbol ? ` (${row.unitSymbol})` : ''}
                </option>
              ))}
            </select>
          </label>
          <div>
            {canCurrencies ? <CurrencyPicker identityKey={identityKey}
              value={currencyCode} onChange={(code) => { setCurrencyCode(code); setPriceListId('') }}
              onlyActive clearable required label={t('fields.currency')}/> :
              <label className="block"><span className={labelClass}>{t('fields.currencyCode')}</span>
                <input value={currencyCode ?? ''} maxLength={3} onChange={(event) => {
                  setCurrencyCode(event.target.value.toUpperCase() || null); setPriceListId('')
                }} className={fieldClass}/></label>}
          </div>
          <label className="block">
            <span className={labelClass}>{t('fields.priceList')}</span>
            <select value={priceListId} disabled={!currencyCode || !canLists}
              onChange={(event) => setPriceListId(event.target.value)} className={fieldClass}>
              <option value="">— ({t('actions.select')})</option>
              {priceLists.map((list) => (
                <option key={list.id} value={list.id}>
                  {list.name} · {list.code}{list.legalEntityId ? ' · Entity' : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>{t('fields.type')}</span>
            <select value={selectedList?.type ?? priceListType} disabled={!!selectedList}
              onChange={(event) => setPriceListType(event.target.value as PriceListType)}
              className={fieldClass}>
              {PRICE_LIST_TYPES.map((type) => <option key={type} value={type}>{t(`types.${type}`)}</option>)}
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>{t('fields.quantity')}</span>
            <input type="text" dir="ltr" inputMode="decimal" value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder="1" className={fieldClass}/>
          </label>
          <label className="block">
            <span className={labelClass}>{t('fields.effectiveAt')}</span>
            <input type="datetime-local" value={atLocal}
              onChange={(event) => setAtLocal(event.target.value)}
              className={fieldClass}/>
          </label>
        </div>
        {referencesError && <p role="alert" className="mt-4 text-sm text-danger">{t(referencesError)}</p>}
        <p className="mt-4 text-xs text-content-secondary">{t('messages.noBranchOverride')}</p>
      </section>

      <PriceQuotePreview identityKey={identityKey} request={requestedQuote} canCalculate={canQuote}/>
      <div className="flex items-center gap-2 text-sm font-semibold text-content">
        <History size={18} aria-hidden="true"/>{t('sections.history')}
      </div>
      <PriceHistory identityKey={identityKey} productId={product?.id ?? null}
        canView={canHistory} pageSize={historyPageSize}/>
    </div>
  )
}

export default function PriceWorkbenchPage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  useEffect(() => { ensurePricingTranslations(); setReady(true) }, [])
  if (!ready) return null
  return <WorkspaceLayout requiredPermission={{
    code: PRICING_UI_PERMISSIONS.VIEW, scope: 'TENANT'
  }}>
    {({ auth, workspace }) => <PricingWorkbenchContent
      key={`${auth.identity.tenantId}:${auth.identity.userId}`}
      identityKey={`${auth.identity.tenantId}:${auth.identity.userId}`}
      workspace={workspace}/>}
  </WorkspaceLayout>
}
