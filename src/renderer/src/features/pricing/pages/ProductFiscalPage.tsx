import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Calculator, RefreshCw, Save, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PRODUCT_METHODS } from '../../../../../shared/contracts/products'
import {
  PRICE_LIST_TYPES,
  isPriceQuoteRequest
} from '../../../../../shared/contracts/pricing'
import type {
  PriceListRecord,
  PriceListType,
  PriceQuoteRequest
} from '../../../../../shared/contracts/pricing'
import {
  PRODUCT_FISCAL_METHODS,
  isProductFiscalPreviewRequest
} from '../../../../../shared/contracts/product-fiscal'
import type {
  ProductFiscalRecord,
  ProductFiscalPreviewResult,
  ProductFiscalPreviewRequest
} from '../../../../../shared/contracts/product-fiscal'
import type { TaxCategoryRecord, TaxMovement } from '../../../../../shared/contracts/tax'
import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'
import { hasNavigationPermission } from '../../../app/navigation/registry'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import CurrencyPicker from '../components/CurrencyPicker'
import { priceListsApi } from '../hooks/usePriceLists'
import { decimalToScaled } from '../hooks/usePriceItems'
import { pricingErrorKey } from '../hooks/usePricing'
import { taxApi } from '../../tax/hooks/useTax'
import { ensurePricingTranslations } from '../routes'
import { PRICING_UI_PERMISSIONS } from '../navigation'

interface ProductChoice {
  readonly id: string
  readonly name: string
  readonly code: string
  readonly status: string
}

interface VariantChoice {
  readonly id: string
  readonly name: string | null
  readonly displayName: string | null
  readonly variantKey: string
  readonly status: string
}

interface UnitChoice {
  readonly id: string
  readonly unitId: string
  readonly unitOwnerKey: string
  readonly unitName: string
  readonly unitSymbol: string | null
  readonly quantityScale: number
  readonly productVariantId: string | null
  readonly status: string
}

const field = 'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const label = 'mb-2 block text-xs font-semibold text-content-secondary'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function localNow(): string {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString().slice(0, 16)
}

function money(minorText: string, digits: number): string {
  const minor = BigInt(minorText)
  const sign = minor < 0n ? '-' : ''
  const value = minor < 0n ? -minor : minor
  const factor = 10n ** BigInt(digits)
  const fraction = digits > 0 ? `.${(value % factor).toString().padStart(digits, '0')}` : ''
  return `${sign}${(value / factor).toString()}${fraction}`
}

function unitKey(item: UnitChoice): string {
  return `${item.unitOwnerKey}\u001f${item.unitId}`
}

function ProductFiscalContent({
  identityKey,
  workspace
}: {
  readonly identityKey: string
  readonly workspace: WorkspaceContextResult
}): React.JSX.Element {
  const { t } = useTranslation('pricing')
  const canEdit = hasNavigationPermission(workspace, {
    code: 'catalog.products.manage', scope: 'TENANT'
  })
  const canQuote = hasNavigationPermission(workspace, {
    code: PRICING_UI_PERMISSIONS.QUOTE, scope: 'TENANT'
  }) && hasNavigationPermission(workspace, {
    code: 'tax.calculate', scope: 'TENANT'
  })
  const canListPrices = hasNavigationPermission(workspace, {
    code: PRICING_UI_PERMISSIONS.VIEW, scope: 'TENANT'
  })

  const [search, setSearch] = useState('')
  const [products, setProducts] = useState<readonly ProductChoice[]>([])
  const [productId, setProductId] = useState('')
  const [product, setProduct] = useState<ProductFiscalRecord | null>(null)
  const [categorySearch, setCategorySearch] = useState('')
  const [categories, setCategories] = useState<readonly TaxCategoryRecord[]>([])
  const [taxCategoryId, setTaxCategoryId] = useState('')
  const [variants, setVariants] = useState<readonly VariantChoice[]>([])
  const [units, setUnits] = useState<readonly UnitChoice[]>([])
  const [variantId, setVariantId] = useState('')
  const [selectedUnitKey, setSelectedUnitKey] = useState('')
  const [currencyCode, setCurrencyCode] = useState<string | null>(null)
  const [priceLists, setPriceLists] = useState<readonly PriceListRecord[]>([])
  const [priceListId, setPriceListId] = useState('')
  const [priceListType, setPriceListType] = useState<PriceListType>('RETAIL')
  const [quantity, setQuantity] = useState('1')
  const [effectiveAt, setEffectiveAt] = useState(localNow)
  const [transactionType, setTransactionType] = useState<'SALE' | 'PURCHASE'>('SALE')
  const [movement, setMovement] = useState<TaxMovement>('DOMESTIC')
  const [countryCode, setCountryCode] = useState('')
  const [regionCode, setRegionCode] = useState('')
  const [cityCode, setCityCode] = useState('')
  const [jurisdictionCode, setJurisdictionCode] = useState('')
  const [partyId, setPartyId] = useState('')
  const [pending, setPending] = useState(false)
  const [loadingProduct, setLoadingProduct] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [preview, setPreview] = useState<ProductFiscalPreviewResult | null>(null)
  const [revision, setRevision] = useState(0)

  const refresh = useCallback((): void => setRevision((current) => current + 1), [])

  useEffect(() => {
    let active = true
    const timeout = window.setTimeout(() => {
      void window.api.rpc.invoke<{ items: ProductChoice[] }>(
        PRODUCT_METHODS.LIST,
        { page: 1, pageSize: 100, search: search.trim(), status: 'ALL', kind: 'ALL' }
      ).then((result) => {
        if (active) setProducts(result.items)
      }).catch((cause: unknown) => {
        if (active) setError(pricingErrorKey(cause))
      })
    }, 250)
    return () => { active = false; window.clearTimeout(timeout) }
  }, [identityKey, search, revision])

  useEffect(() => {
    let active = true
    setCategories([])
    const timeout = window.setTimeout(() => {
      void taxApi.categories.list({
        page: 1, pageSize: 100, search: categorySearch.trim(), status: 'ACTIVE'
      }).then((result) => {
        if (active) setCategories(result.items)
      }).catch((cause: unknown) => {
        if (active) setError(pricingErrorKey(cause))
      })
    }, 250)
    return () => { active = false; window.clearTimeout(timeout) }
  }, [identityKey, categorySearch, revision])

  useEffect(() => {
    let active = true
    setProduct(null)
    setTaxCategoryId('')
    setPreview(null)
    setVariants([])
    setUnits([])
    setVariantId('')
    setSelectedUnitKey('')
    if (!productId) return () => { active = false }
    setLoadingProduct(true)

    void (async () => {
      try {
        const [record, variantResult, unitResult] = await Promise.all([
          window.api.rpc.invoke<ProductFiscalRecord | null>(
            PRODUCT_FISCAL_METHODS.GET, { productId }
          ),
          window.api.rpc.invoke<{ items: VariantChoice[] }>(
            PRODUCT_METHODS.VARIANTS_LIST, { productId, page: 1, pageSize: 100 }
          ),
          window.api.rpc.invoke<{ items: UnitChoice[] }>(
            PRODUCT_METHODS.UNITS_LIST, { productId, page: 1, pageSize: 100 }
          )
        ])
        if (!active) return
        setProduct(record)
        setTaxCategoryId(record?.taxCategoryId ?? '')
        setVariants(variantResult.items)
        setUnits(unitResult.items)
      } catch (cause: unknown) {
        if (active) setError(pricingErrorKey(cause))
      } finally {
        if (active) setLoadingProduct(false)
      }
    })()
    return () => { active = false }
  }, [identityKey, productId, revision])

  useEffect(() => {
    let active = true
    setPriceLists([])
    setPriceListId('')
    if (!currencyCode || !canListPrices) return () => { active = false }
    void priceListsApi.list({
      page: 1, pageSize: 100, status: 'ACTIVE', type: 'ALL', currencyCode
    }).then((result) => {
      if (active) setPriceLists(result.items)
    }).catch((cause: unknown) => {
      if (active) setError(pricingErrorKey(cause))
    })
    return () => { active = false }
  }, [identityKey, currencyCode, revision, canListPrices])

  const availableUnits = useMemo(() => units.filter((item) =>
    item.status === 'ACTIVE' &&
    (item.productVariantId === null || item.productVariantId === (variantId || null))
  ).filter((item, index, all) =>
    all.findIndex((other) => unitKey(other) === unitKey(item)) === index
  ), [units, variantId])

  const unit = availableUnits.find((item) => unitKey(item) === selectedUnitKey) ?? null
  const selectedList = priceLists.find((item) => item.id === priceListId) ?? null
  const selectedCategory = categories.find((item) => item.id === taxCategoryId) ?? null
  const validSelectedCategory = taxCategoryId === '' || selectedCategory !== null ||
    product?.taxCategoryId === taxCategoryId

  const request = useMemo<ProductFiscalPreviewRequest | null>(() => {
    if (!product || product.status !== 'ACTIVE' || !unit || !currencyCode ||
        countryCode.trim().length !== 2 || !canQuote) return null
    if (variantId && !variants.some((item) => item.id === variantId && item.status === 'ACTIVE')) return null
    if (partyId.trim() && !UUID.test(partyId.trim())) return null
    const scaled = decimalToScaled(quantity, unit.quantityScale)
    if (scaled === null || BigInt(scaled) <= 0n) return null
    const date = new Date(effectiveAt)
    if (!Number.isFinite(date.getTime())) return null
    const quote: PriceQuoteRequest = {
      productId: product.id,
      productVariantId: variantId || null,
      unitId: unit.unitId,
      unitOwnerKey: unit.unitOwnerKey,
      currencyCode,
      quantityScaled: scaled,
      quantityScale: unit.quantityScale,
      at: date.toISOString(),
      priceListId: selectedList?.id ?? null,
      legalEntityId: selectedList?.legalEntityId ?? null,
      type: selectedList?.type ?? priceListType
    }
    if (!isPriceQuoteRequest(quote)) return null
    const candidate: ProductFiscalPreviewRequest = {
      quote,
      tax: {
        partyId: partyId.trim() || null,
        transactionType,
        movement,
        countryCode: countryCode.trim().toUpperCase(),
        regionCode: regionCode.trim() || null,
        cityCode: cityCode.trim() || null,
        jurisdictionCode: jurisdictionCode.trim() || null
      }
    }
    return isProductFiscalPreviewRequest(candidate) ? candidate : null
  }, [product, unit, currencyCode, countryCode, canQuote, variantId, variants,
      partyId, quantity, effectiveAt, selectedList, priceListType, transactionType,
      movement, regionCode, cityCode, jurisdictionCode])

  useEffect(() => { setPreview(null) }, [request, taxCategoryId, identityKey])

  const saveCategory = async (): Promise<void> => {
    if (!product || !canEdit || pending || !validSelectedCategory || product.isSystemProtected) return
    setPending(true)
    setError(null)
    setNotice(null)
    setPreview(null)
    try {
      const next = await window.api.rpc.invoke<ProductFiscalRecord>(
        PRODUCT_FISCAL_METHODS.SET,
        { productId: product.id, version: product.version, taxCategoryId: taxCategoryId || null }
      )
      setProduct(next)
      setTaxCategoryId(next.taxCategoryId ?? '')
      setNotice(t('fiscal.categorySaved'))
    } catch (cause: unknown) {
      setError(pricingErrorKey(cause))
    } finally {
      setPending(false)
    }
  }

  const calculate = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!request || pending) return
    setPending(true)
    setError(null)
    setNotice(null)
    setPreview(null)
    try {
      const result = await window.api.rpc.invoke<ProductFiscalPreviewResult>(
        PRODUCT_FISCAL_METHODS.PREVIEW,
        request
      )
      setPreview(result)
    } catch (cause: unknown) {
      setError(pricingErrorKey(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="flex size-12 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <ShieldCheck size={22}/>
          </span>
          <div>
            <h1 className="text-2xl font-bold text-content">{t('fiscal.title')}</h1>
            <p className="mt-1 text-sm text-content-secondary">{t('fiscal.subtitle')}</p>
          </div>
        </div>
        <button type="button" onClick={refresh} disabled={pending}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm">
          <RefreshCw size={16}/>{t('actions.refresh')}
        </button>
      </header>

      {error && <p role="alert" className="rounded-xl border border-danger p-3 text-sm text-danger">{t(error)}</p>}
      {notice && <p role="status" className="rounded-xl border border-line p-3 text-sm text-content">{notice}</p>}

      <section className="space-y-4 rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-bold text-content">{t('fiscal.classification')}</h2>
        <label className="block"><span className={label}>{t('fiscal.searchProduct')}</span>
          <input className={field} type="search" maxLength={120} value={search}
            onChange={(event) => setSearch(event.target.value)}/>
        </label>
        <label className="block"><span className={label}>{t('fields.product')}</span>
          <select className={field} value={productId} disabled={pending} onChange={(event) => setProductId(event.target.value)}>
            <option value="">{t('actions.select')}</option>
            {product && !products.some((row) => row.id === product.id) &&
              <option value={product.id}>{product.name} ({product.code})</option>}
            {products.map((row) =>
              <option key={row.id} value={row.id}>{row.name} ({row.code})</option>)}
          </select>
        </label>
        {product && <div className="space-y-3">
          <div className="text-xs text-content-secondary">{t('fiscal.productVersion')}: {product.version} · {product.status}</div>
          <label className="block"><span className={label}>{t('fiscal.searchCategory')}</span>
            <input className={field} value={categorySearch} maxLength={120}
              onChange={(event) => setCategorySearch(event.target.value)}/>
          </label>
          <label className="block"><span className={label}>{t('fiscal.taxCategory')}</span>
            <select className={field} value={taxCategoryId}
              disabled={!canEdit || pending || product.isSystemProtected || product.status === 'ARCHIVED'}
              onChange={(event) => { setTaxCategoryId(event.target.value); setPreview(null) }}>
              <option value="">{t('fiscal.unassigned')}</option>
              {taxCategoryId && !selectedCategory && product.taxCategoryId === taxCategoryId &&
                <option value={taxCategoryId}>{product.taxCategoryName ?? product.taxCategoryCode ?? taxCategoryId}</option>}
              {categories.map((row) =>
                <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)}
            </select>
          </label>
          {product.taxCategoryId !== (taxCategoryId || null) &&
            <button type="button" onClick={() => void saveCategory()}
              disabled={!canEdit || pending || !validSelectedCategory || product.isSystemProtected || product.status === 'ARCHIVED'}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-40">
              <Save size={16}/>{t('fiscal.saveCategory')}
            </button>}
          {product.taxCategoryId !== (taxCategoryId || null) &&
            <p className="text-xs text-danger">{t('fiscal.unsavedCategory')}</p>}
        </div>}
        {loadingProduct && <p className="text-xs text-content-secondary">{t('table.loading')}</p>}
      </section>

      <form onSubmit={(event) => void calculate(event)} className="space-y-5 rounded-2xl border border-line bg-surface p-5">
        <h2 className="flex items-center gap-2 font-bold text-content"><Calculator size={18}/>{t('fiscal.previewTitle')}</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <label className="block"><span className={label}>{t('fields.variant')}</span>
            <select className={field} disabled={!product} value={variantId}
              onChange={(event) => { setVariantId(event.target.value); setSelectedUnitKey('') }}>
              <option value="">—</option>
              {variants.filter((row) => row.status === 'ACTIVE').map((row) =>
                <option key={row.id} value={row.id}>{row.displayName ?? row.name ?? row.variantKey}</option>)}
            </select>
          </label>
          <label className="block"><span className={label}>{t('fields.unit')}</span>
            <select className={field} disabled={!product} value={selectedUnitKey}
              onChange={(event) => setSelectedUnitKey(event.target.value)}>
              <option value="">{t('actions.select')}</option>
              {availableUnits.map((item) =>
                <option key={item.id} value={unitKey(item)}>
                  {item.unitName} {item.unitSymbol ? `(${item.unitSymbol})` : ''}
                </option>)}
            </select>
          </label>
          <CurrencyPicker identityKey={identityKey} value={currencyCode}
            onChange={setCurrencyCode} onlyActive required label={t('fields.currency')}/>
          <label className="block"><span className={label}>{t('fields.priceList')}</span>
            <select className={field} value={priceListId} disabled={!currencyCode || !canListPrices}
              onChange={(event) => setPriceListId(event.target.value)}>
              <option value="">{t('fiscal.automaticList')}</option>
              {priceLists.map((row) =>
                <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)}
            </select>
          </label>
          <label className="block"><span className={label}>{t('fields.type')}</span>
            <select className={field} value={selectedList?.type ?? priceListType}
              disabled={!!selectedList}
              onChange={(event) => setPriceListType(event.target.value as PriceListType)}>
              {PRICE_LIST_TYPES.map((type) =>
                <option key={type} value={type}>{t(`types.${type}`)}</option>)}
            </select>
          </label>
          <label className="block"><span className={label}>{t('fields.quantity')}</span>
            <input className={field} inputMode="decimal" value={quantity}
              onChange={(event) => setQuantity(event.target.value)}/>
          </label>
          <label className="block"><span className={label}>{t('fiscal.date')}</span>
            <input className={field} type="datetime-local" value={effectiveAt}
              onChange={(event) => setEffectiveAt(event.target.value)}/>
          </label>
          <label className="block"><span className={label}>{t('fiscal.country')}</span>
            <input className={field} value={countryCode} maxLength={2} placeholder="AF"
              onChange={(event) => setCountryCode(event.target.value.toUpperCase())}/>
          </label>
          <label className="block"><span className={label}>{t('fiscal.transaction')}</span>
            <select className={field} value={transactionType}
              onChange={(event) => setTransactionType(event.target.value as 'SALE' | 'PURCHASE')}>
              <option value="SALE">{t('fiscal.sale')}</option>
              <option value="PURCHASE">{t('fiscal.purchase')}</option>
            </select>
          </label>
          <label className="block"><span className={label}>{t('fiscal.movement')}</span>
            <select className={field} value={movement}
              onChange={(event) => setMovement(event.target.value as TaxMovement)}>
              <option value="DOMESTIC">{t('fiscal.domestic')}</option>
              <option value="IMPORT">{t('fiscal.import')}</option>
              <option value="EXPORT">{t('fiscal.export')}</option>
            </select>
          </label>
          <label className="block"><span className={label}>{t('fiscal.party')}</span>
            <input className={field} value={partyId} placeholder={t('fiscal.optionalUuid')}
              onChange={(event) => setPartyId(event.target.value.trim())}/>
          </label>
          <label className="block"><span className={label}>{t('fiscal.region')}</span>
            <input className={field} value={regionCode}
              onChange={(event) => setRegionCode(event.target.value)}/>
          </label>
          <label className="block"><span className={label}>{t('fiscal.city')}</span>
            <input className={field} value={cityCode}
              onChange={(event) => setCityCode(event.target.value)}/>
          </label>
          <label className="block"><span className={label}>{t('fiscal.jurisdiction')}</span>
            <input className={field} value={jurisdictionCode}
              onChange={(event) => setJurisdictionCode(event.target.value)}/>
          </label>
        </div>
        <button type="submit" disabled={!request || pending || product?.taxCategoryId !== (taxCategoryId || null)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-40">
          <Calculator size={16}/>{pending ? t('actions.saving') : t('fiscal.calculate')}
        </button>
        {!request && <p className="text-xs text-content-secondary">{t('fiscal.requiredFields')}</p>}
      </form>

      {preview && <section className="space-y-4 rounded-2xl border border-line bg-surface p-5" aria-live="polite">
        <h2 className="font-bold text-content">{t('fiscal.previewResult')}</h2>
        <p className="text-sm text-content-secondary">{t(`fiscal.status.${preview.status}`)}</p>
        {preview.price && <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl bg-surface-secondary p-4">
            <p className="text-xs text-content-secondary">{t('fiscal.lineTotal')}</p>
            <p className="mt-1 text-lg font-bold tabular-nums">
              {money(preview.price.subtotalMinor, preview.price.currencyMinorUnits)} {preview.price.currencyCode}
            </p>
          </div>
          {preview.tax && <>
            <div className="rounded-xl bg-surface-secondary p-4">
              <p className="text-xs text-content-secondary">{t('fiscal.taxTotal')}</p>
              <p className="mt-1 text-lg font-bold tabular-nums">
                {money(preview.tax.totalTaxMinor, preview.tax.currencyMinorUnits)} {preview.tax.currencyCode}
              </p>
            </div>
            <div className="rounded-xl bg-surface-secondary p-4">
              <p className="text-xs text-content-secondary">{t('fiscal.withholding')}</p>
              <p className="mt-1 text-lg font-bold tabular-nums">
                {money(preview.tax.totalWithholdingMinor, preview.tax.currencyMinorUnits)} {preview.tax.currencyCode}
              </p>
            </div>
            <div className="rounded-xl bg-surface-secondary p-4">
              <p className="text-xs text-content-secondary">{t('fiscal.payable')}</p>
              <p className="mt-1 text-lg font-bold tabular-nums">
                {money(preview.tax.payableAmountMinor, preview.tax.currencyMinorUnits)} {preview.tax.currencyCode}
              </p>
            </div>
          </>}
        </div>}
        {preview.tax && preview.tax.lines.length > 0 &&
          <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm">
            <thead><tr className="border-b border-line text-start text-content-secondary">
              <th className="p-3 text-start">{t('fiscal.taxRule')}</th>
              <th className="p-3 text-start">{t('fiscal.taxMechanism')}</th>
              <th className="p-3 text-start">{t('fiscal.taxAmount')}</th>
            </tr></thead>
            <tbody>{preview.tax.lines.map((line, index) =>
              <tr className="border-b border-line" key={`${line.taxRuleId}-${line.taxRateId ?? 'none'}-${index}`}>
                <td className="p-3">{line.taxRuleCode}</td>
                <td className="p-3">{line.mechanism}</td>
                <td className="p-3 tabular-nums">{money(line.taxMinor, preview.tax?.currencyMinorUnits ?? 0)}</td>
              </tr>)}</tbody>
          </table></div>}
        <p className="text-xs font-medium text-content-secondary">{t('fiscal.disclaimer')}</p>
      </section>}
    </div>
  )
}

export default function ProductFiscalPage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  useEffect(() => { ensurePricingTranslations(); setReady(true) }, [])
  if (!ready) return null
  return (
    <WorkspaceLayout requiredPermission={{ code: PRICING_UI_PERMISSIONS.VIEW, scope: 'TENANT' }}>
      {({ auth, workspace }) => (
        <ProductFiscalContent
          identityKey={`${auth.identity.tenantId}:${auth.identity.userId}`}
          workspace={workspace}
        />
      )}
    </WorkspaceLayout>
  )
}
