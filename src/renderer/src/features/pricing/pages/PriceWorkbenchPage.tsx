// src/renderer/src/features/pricing/pages/PriceWorkbenchPage.tsx

import { useEffect, useState } from 'react'

import { Calculator, ChevronLeft, ChevronRight, Package, RefreshCw, Search } from 'lucide-react'

import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'

import { PRODUCT_METHODS } from '../../../../../shared/contracts/products'

import type { ProductRecord } from '../../../../../shared/contracts/products'

import type { ProductUnitRecord } from '../../../../../shared/contracts/product-details'

import type { ProductVariantRecord } from '../../../../../shared/contracts/product-variants'

import { PRICE_LIST_TYPES, isPriceQuoteRequest } from '../../../../../shared/contracts/pricing'

import type {
  PriceListRecord,
  PriceListType,
  PriceQuoteRequest
} from '../../../../../shared/contracts/pricing'

import { isCurrencyCode, isMoneyScale } from '../../../../../shared/contracts/money'

import { selectDefaultPriceUnit } from '../../../../../shared/contracts/price-item-entry'

import { isPricingId, isWorkbenchQuantity } from '../../../../../shared/contracts/price-workbench'

import { findPresetUnit } from '../../../../../shared/contracts/product-presets'

import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'

import { hasNavigationPermission } from '../../../app/navigation/registry'

import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { useSettings } from '../../settings/SettingsProvider'

import { ensurePricingTranslations } from '../routes'
import { PRICING_UI_PERMISSIONS } from '../navigation'

import { priceListsApi, isExpectedPriceList } from '../hooks/usePriceLists'

import { decimalToScaled } from '../hooks/usePriceItems'

import { usePricingRead, readPricingPage, readAllPricingReferences } from '../hooks/usePricingRead'

import PriceQuotePreview from '../components/PriceQuotePreview'
import PriceHistory from '../components/PriceHistory'
import PriceWorkbenchEntries from '../components/PriceWorkbenchEntries'

ensurePricingTranslations()

const pageSize = 25

const inputClass =
  'min-h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const buttonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line px-3 text-xs font-medium text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'

const labelClass = 'mb-2 block text-xs font-semibold text-content-secondary'

function preferredEntity(workspace: WorkspaceContextResult): string {
  const branch = workspace.branches.find((row) => row.id === workspace.activeBranchId)

  const candidate = branch?.legalEntityId ?? workspace.device.legalEntityId

  if (candidate && workspace.legalEntities.some((row) => row.id === candidate)) {
    return candidate
  }

  return workspace.legalEntities.length === 1 ? workspace.legalEntities[0].id : ''
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function validProduct(value: unknown, tenantId: string): value is ProductRecord {
  return (
    object(value) &&
    value.tenantId === tenantId &&
    value.status === 'ACTIVE' &&
    isPricingId(value.id) &&
    typeof value.name === 'string' &&
    typeof value.code === 'string' &&
    typeof value.hasVariants === 'boolean' &&
    typeof value.isSellable === 'boolean' &&
    typeof value.isPurchasable === 'boolean' &&
    typeof value.version === 'number' &&
    Number.isSafeInteger(value.version) &&
    value.version > 0
  )
}

function validUnit(value: unknown, productId: string): value is ProductUnitRecord {
  return (
    object(value) &&
    isPricingId(value.id) &&
    value.productId === productId &&
    isPricingId(value.unitId) &&
    (value.productVariantId === null || isPricingId(value.productVariantId)) &&
    typeof value.unitOwnerKey === 'string' &&
    typeof value.unitName === 'string' &&
    typeof value.isSalesUnit === 'boolean' &&
    typeof value.isPurchaseUnit === 'boolean' &&
    typeof value.isDefaultSalesUnit === 'boolean' &&
    typeof value.isDefaultPurchaseUnit === 'boolean' &&
    typeof value.allowFractionalQuantity === 'boolean' &&
    typeof value.status === 'string' &&
    isMoneyScale(value.quantityScale) &&
    typeof value.version === 'number' &&
    Number.isSafeInteger(value.version) &&
    value.version > 0
  )
}

function validVariant(
  value: unknown,
  tenantId: string,
  productId: string
): value is ProductVariantRecord {
  return (
    object(value) &&
    value.tenantId === tenantId &&
    value.productId === productId &&
    isPricingId(value.id) &&
    typeof value.variantKey === 'string' &&
    typeof value.status === 'string' &&
    typeof value.isSellable === 'boolean' &&
    typeof value.isPurchasable === 'boolean'
  )
}

function WorkbenchContent({
  identityKey,
  workspace
}: {
  readonly identityKey: string
  readonly workspace: WorkspaceContextResult
}): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')
  const settings = useSettings()

  const tenantId = workspace.tenant.id

  const snapshot =
    settings.snapshot?.tenant.id === tenantId && settings.snapshot.userId === workspace.user.id
      ? settings.snapshot
      : null

  const canQuote = hasNavigationPermission(workspace, {
    code: PRICING_UI_PERMISSIONS.QUOTE,
    scope: 'TENANT'
  })

  const canHistory = hasNavigationPermission(workspace, {
    code: PRICING_UI_PERMISSIONS.CHANGES_VIEW,
    scope: 'TENANT'
  })

  const canManage = hasNavigationPermission(workspace, {
    code: PRICING_UI_PERMISSIONS.ITEMS_MANAGE,
    scope: 'TENANT'
  })

  const scope = JSON.stringify([
    identityKey,
    tenantId,
    canQuote,
    canHistory,
    canManage,
    workspace.legalEntities.map((row) => row.id).sort(),
    workspace.activeBranchId
  ])

  const [search, setSearch] = useState('')
  const [productPage, setProductPage] = useState(1)

  const [product, setProduct] = useState<ProductRecord | null>(null)

  const [variantId, setVariantId] = useState('')

  const [entity, setEntity] = useState(() => preferredEntity(workspace))

  const [type, setType] = useState<PriceListType>('RETAIL')

  const [currencySelection, setCurrencySelection] = useState<string | null>(null)

  const [listId, setListId] = useState('')
  const [listPage, setListPage] = useState(1)

  const [quantity, setQuantity] = useState('1')
  const [atLocal, setAtLocal] = useState('')

  const [currentTime] = useState(() => new Date().toISOString())

  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)

  const [quoteUnitId, setQuoteUnitId] = useState('')

  const currencies = Array.from(
    new Set((snapshot?.activeCurrencies ?? []).filter(isCurrencyCode))
  ).sort()

  const entityValid = entity === '' || workspace.legalEntities.some((row) => row.id === entity)

  const configuredCurrency =
    entity === ''
      ? snapshot?.configuration.defaultCurrencyCode
      : snapshot?.legalEntity?.id === entity
        ? snapshot.legalEntityConfiguration?.defaultCurrencyCode
        : undefined

  const suggestedCurrency =
    configuredCurrency && currencies.includes(configuredCurrency)
      ? configuredCurrency
      : currencies.length === 1
        ? currencies[0]
        : ''

  const currency =
    currencySelection !== null && currencies.includes(currencySelection)
      ? currencySelection
      : suggestedCurrency

  const purchase = type === 'PURCHASE_REFERENCE'

  const products = usePricingRead(
    product === null ? JSON.stringify([scope, search.trim(), productPage]) : null,

    async () =>
      readPricingPage(
        await window.api.rpc.invoke<unknown>(PRODUCT_METHODS.LIST, {
          page: productPage,
          pageSize,
          search: search.trim(),
          status: 'ACTIVE',
          kind: 'ALL'
        }),
        productPage,
        pageSize,
        (row): row is ProductRecord => validProduct(row, tenantId)
      ),

    250
  )

  const references = usePricingRead(
    product ? JSON.stringify([scope, product.id, product.version]) : null,

    async (current) => {
      if (!product) throw new Error('INVALID_REQUEST')

      const productId = product.id

      const [units, variants] = await Promise.all([
        readAllPricingReferences(
          PRODUCT_METHODS.UNITS_LIST,
          productId,
          (row): row is ProductUnitRecord => validUnit(row, productId),
          current
        ),

        product.hasVariants
          ? readAllPricingReferences(
              PRODUCT_METHODS.VARIANTS_LIST,
              productId,
              (row): row is ProductVariantRecord => validVariant(row, tenantId, productId),
              current
            )
          : Promise.resolve([] as readonly ProductVariantRecord[])
      ])

      return { units, variants }
    }
  )

  const lists = usePricingRead(
    currency && entityValid ? JSON.stringify([scope, currency, entity, type, listPage]) : null,

    async () =>
      readPricingPage(
        await priceListsApi.list({
          page: listPage,
          pageSize,
          currencyCode: currency,
          type,
          status: 'ACTIVE',
          legalEntityId: entity || null
        }),
        listPage,
        pageSize,

        (row): row is PriceListRecord =>
          isExpectedPriceList(row, tenantId) &&
          row.currencyCode === currency &&
          row.type === type &&
          row.status === 'ACTIVE' &&
          row.legalEntityId === (entity || null)
      )
  )

  const productPages = Math.max(1, Math.ceil((products.value?.total ?? 0) / pageSize))

  const listPages = Math.max(1, Math.ceil((lists.value?.total ?? 0) / pageSize))

  useEffect(() => {
    if (
      products.value &&
      !products.loading &&
      !products.refreshing &&
      !products.error &&
      productPage > productPages
    ) {
      setProductPage(productPages)
    }
  }, [
    products.value,
    products.loading,
    products.refreshing,
    products.error,
    productPage,
    productPages
  ])

  useEffect(() => {
    if (
      lists.value &&
      !lists.loading &&
      !lists.refreshing &&
      !lists.error &&
      listPage > listPages
    ) {
      setListPage(listPages)
      setListId('')
    }
  }, [lists.value, lists.loading, lists.refreshing, lists.error, listPage, listPages])

  const listRows = lists.value?.items ?? []

  const selectedList = listRows.find((row) => row.id === listId) ?? null

  const variants = (references.value?.variants ?? []).filter(
    (row) => row.status === 'ACTIVE' && (purchase ? row.isPurchasable : row.isSellable)
  )

  const variant = product?.hasVariants
    ? (variants.find((row) => row.id === variantId) ?? (variants.length === 1 ? variants[0] : null))
    : null

  const productEligible =
    product !== null &&
    (purchase ? product.isPurchasable : product.isSellable) &&
    (!product.hasVariants || variant !== null)

  const referencesReady =
    references.value !== null &&
    !references.loading &&
    !references.refreshing &&
    !references.error &&
    productEligible

  const defaultUnit = referencesReady
    ? selectDefaultPriceUnit(references.value!.units, variant?.id ?? null, purchase)
    : null

  const quoteUnits = referencesReady
    ? references.value!.units.filter(
        (row) =>
          row.status === 'ACTIVE' &&
          (purchase ? row.isPurchaseUnit : row.isSalesUnit) &&
          (row.productVariantId === null || row.productVariantId === variant?.id)
      )
    : []

  const selectedQuoteUnit =
    quoteUnitId === '' ? defaultUnit : (quoteUnits.find((row) => row.id === quoteUnitId) ?? null)

  const quantityScaled = selectedQuoteUnit
    ? decimalToScaled(quantity, selectedQuoteUnit.quantityScale)
    : null

  const quantityValid =
    selectedQuoteUnit !== null &&
    quantityScaled !== null &&
    isWorkbenchQuantity(quantityScaled, selectedQuoteUnit, purchase)

  const live = atLocal === ''

  let quoteRequest: PriceQuoteRequest | null = null

  if (
    canQuote &&
    !busy &&
    product &&
    referencesReady &&
    selectedQuoteUnit &&
    quantityValid &&
    quantityScaled !== null &&
    currency &&
    entityValid &&
    (listId === '' ||
      (selectedList !== null && !lists.loading && !lists.refreshing && !lists.error))
  ) {
    const time = live ? new Date(currentTime) : new Date(atLocal)

    if (Number.isFinite(time.getTime())) {
      const request: PriceQuoteRequest = {
        productId: product.id,
        productVariantId: variant?.id ?? null,
        unitId: selectedQuoteUnit.unitId,
        unitOwnerKey: selectedQuoteUnit.unitOwnerKey,
        currencyCode: currency,
        quantityScaled,
        quantityScale: selectedQuoteUnit.quantityScale,
        at: time.toISOString(),
        priceListId: selectedList?.id ?? null,
        legalEntityId: entity || null,
        type
      }

      if (isPriceQuoteRequest(request)) {
        quoteRequest = request
      }
    }
  }

  const language = i18n.language.startsWith('en')
    ? 'en'
    : i18n.language.startsWith('ps')
      ? 'ps'
      : 'fa'

  const labels = {
    fa: {
      search: 'جستجوی نام یا کد جنس...',
      company: 'شرکت',
      tenant: 'لیست‌های عمومی کسب‌وکار',
      change: 'تغییر جنس',
      automatic: 'انتخاب خودکار لیست برای محاسبه',
      chooseList: 'برای ثبت یا ویرایش مستقیم قیمت، یک لیست مشخص انتخاب کنید.',
      noUnit: 'واحد پیش‌فرض معتبر برای این جنس وجود ندارد.',
      noVariant: 'نوع فعال و قابل استفاده وجود ندارد.',
      advanced: 'تنظیمات تکمیلی محاسبه',
      current: 'خالی = زمان فعلی',
      defaultUnit: 'واحد پیش‌فرض',
      ineligible: 'این جنس برای نوع قیمت انتخاب‌شده قابل استفاده نیست.',
      createList: 'مدیریت لیست‌های قیمت',
      missingSettings: 'تنظیمات ارز در دسترس نیست.',
      invalidQuantity: 'مقدار با دقت، حداقل، حداکثر یا گام واحد انتخاب‌شده سازگار نیست.',
      scopeHint:
        'برای مدیریت لیست عمومی، محدوده عمومی را انتخاب کنید. محاسبه خودکار شرکت می‌تواند از لیست عمومی نیز استفاده کند.'
    },
    ps: {
      search: 'د جنس نوم یا کوډ ولټوئ...',
      company: 'شرکت',
      tenant: 'د سوداګرۍ عمومي لېستونه',
      change: 'جنس بدل کړئ',
      automatic: 'د محاسبې لپاره اتومات لېست',
      chooseList: 'د بیې د ثبت یا سمون لپاره یو مشخص لېست وټاکئ.',
      noUnit: 'د دې جنس معتبر اصلي واحد نشته.',
      noVariant: 'فعال او د کار وړ ډول نشته.',
      advanced: 'د محاسبې اضافي تنظیمات',
      current: 'تش = اوسنی وخت',
      defaultUnit: 'اصلي واحد',
      ineligible: 'دا جنس د ټاکل شوې بیې لپاره د کار وړ نه دی.',
      createList: 'د بیو لېستونو مدیریت',
      missingSettings: 'د اسعارو تنظیمات نشته.',
      invalidQuantity: 'مقدار د ټاکل شوي واحد له دقت او حدودو سره برابر نه دی.',
      scopeHint: 'د عمومي لېستونو لپاره عمومي ساحه وټاکئ. اتومات محاسبه عمومي لېست هم کارولی شي.'
    },
    en: {
      search: 'Search product name or code...',
      company: 'Company',
      tenant: 'Tenant-wide price lists',
      change: 'Change product',
      automatic: 'Automatically resolve a price list',
      chooseList: 'Select a specific price list to register or edit prices directly.',
      noUnit: 'No valid default unit is configured for this product.',
      noVariant: 'No eligible active variant is available.',
      advanced: 'Additional calculation settings',
      current: 'Blank = current time',
      defaultUnit: 'Default unit',
      ineligible: 'This product is not eligible for the selected price type.',
      createList: 'Manage price lists',
      missingSettings: 'Currency settings are unavailable.',
      invalidQuantity: 'The quantity does not match the selected unit precision, limits or step.',
      scopeHint:
        'Choose the tenant-wide scope to manage general lists. Automatic company quotes may also use general lists.'
    }
  }[language]

  const Previous = language === 'en' ? ChevronLeft : ChevronRight

  const Next = language === 'en' ? ChevronRight : ChevronLeft

  function unitName(row: ProductUnitRecord): string {
    const base = product?.baseUnit

    if (base && base.id === row.unitId && base.ownerKey === row.unitOwnerKey) {
      return findPresetUnit(base.code)?.names[language] ?? row.unitName
    }

    return row.unitName
  }

  function resetList(): void {
    setListId('')
    setListPage(1)
  }

  function chooseProduct(row: ProductRecord): void {
    if (busy || row.tenantId !== tenantId) return

    setProduct(row)
    setVariantId('')
    setQuoteUnitId('')
    setQuantity('1')
  }

  function changeProduct(): void {
    if (busy) return

    setProduct(null)
    setVariantId('')
    setQuoteUnitId('')
    setQuantity('1')
    setSearch('')
    setProductPage(1)
  }

  const historySize = snapshot?.preferences.defaultPageSize ?? 20

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Calculator size={24} aria-hidden="true" />
          </div>

          <div>
            <h1 className="text-2xl font-bold tracking-tight text-content">
              {t('sections.workbench')}
            </h1>

            <p className="mt-1 text-sm text-content-secondary">{t('subtitle')}</p>
          </div>
        </div>

        {!busy && (
          <Link to="/pricing/price-lists" className={buttonClass}>
            {labels.createList}
          </Link>
        )}
      </header>

      <section className="space-y-4 rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <fieldset disabled={busy} className="space-y-4">
          <div>
            <span className={labelClass}>{t('fields.product')}</span>

            {product ? (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3">
                <div className="flex size-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
                  <Package size={21} aria-hidden="true" />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold text-content">{product.name}</p>

                  <bdi className="mt-1 block text-xs text-content-secondary">{product.code}</bdi>
                </div>

                <button type="button" onClick={changeProduct} className={buttonClass}>
                  {labels.change}
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search
                    size={17}
                    className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-muted"
                    aria-hidden="true"
                  />

                  <input
                    type="search"
                    maxLength={120}
                    value={search}
                    placeholder={labels.search}
                    aria-label={labels.search}
                    className={`${inputClass} ps-10`}
                    onChange={(event) => {
                      setSearch(event.target.value)
                      setProductPage(1)
                    }}
                  />
                </div>

                <div className="max-h-56 min-h-28 space-y-1 overflow-y-auto rounded-xl border border-line p-2">
                  {products.error ? (
                    <div role="alert" className="space-y-2 p-3">
                      <p className="text-xs text-danger">{t(products.error)}</p>

                      <button type="button" className={buttonClass} onClick={products.refresh}>
                        {t('actions.retry')}
                      </button>
                    </div>
                  ) : products.loading ? (
                    <p role="status" className="p-4 text-sm text-content-secondary">
                      {t('table.loading')}
                    </p>
                  ) : (products.value?.items ?? []).length === 0 ? (
                    <p className="p-4 text-sm text-content-secondary">{t('table.empty')}</p>
                  ) : (
                    products.value?.items.map((row) => (
                      <button
                        key={row.id}
                        type="button"
                        disabled={products.refreshing}
                        onClick={() => chooseProduct(row)}
                        className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-start hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand"
                      >
                        <Package
                          size={18}
                          className="shrink-0 text-content-secondary"
                          aria-hidden="true"
                        />

                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-sm font-medium text-content">
                            {row.name}
                          </span>

                          <bdi className="block text-xs text-content-secondary">{row.code}</bdi>
                        </span>

                        <span className="text-xs text-brand">{t('actions.select')}</span>
                      </button>
                    ))
                  )}
                </div>

                {productPages > 1 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-content-secondary">
                      {productPage} / {productPages}
                    </span>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={products.loading || productPage <= 1}
                        onClick={() => setProductPage((page) => page - 1)}
                        aria-label={t('table.previous')}
                        className={buttonClass}
                      >
                        <Previous size={15} aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        disabled={products.loading || productPage >= productPages}
                        onClick={() => setProductPage((page) => page + 1)}
                        aria-label={t('table.next')}
                        className={buttonClass}
                      >
                        <Next size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block">
              <span className={labelClass}>{labels.company}</span>

              <select
                value={entity}
                className={inputClass}
                onChange={(event) => {
                  setEntity(event.target.value)
                  setCurrencySelection(null)
                  resetList()
                }}
              >
                <option value="">{labels.tenant}</option>

                {workspace.legalEntities.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className={labelClass}>{t('fields.currency')}</span>

              <select
                value={currency}
                className={inputClass}
                disabled={!snapshot}
                onChange={(event) => {
                  setCurrencySelection(event.target.value || null)
                  resetList()
                }}
              >
                <option value="">{t('actions.select')}</option>

                {currencies.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className={labelClass}>{t('fields.type')}</span>

              <select
                value={type}
                className={inputClass}
                onChange={(event) => {
                  setType(event.target.value as PriceListType)
                  setVariantId('')
                  setQuoteUnitId('')
                  resetList()
                }}
              >
                {PRICE_LIST_TYPES.map((item) => (
                  <option key={item} value={item}>
                    {t(`types.${item}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {!snapshot && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3"
            >
              <p className="text-xs text-content-secondary">{labels.missingSettings}</p>

              <button
                type="button"
                disabled={settings.state === 'loading'}
                onClick={() => void settings.reload()}
                className={buttonClass}
              >
                {t('actions.retry')}
              </button>
            </div>
          )}

          <div>
            <label className="block">
              <span className={labelClass}>{t('fields.priceList')}</span>

              <select
                value={listId}
                disabled={!currency || lists.loading || lists.refreshing || Boolean(lists.error)}
                className={inputClass}
                onChange={(event) => setListId(event.target.value)}
              >
                <option value="">{labels.automatic}</option>

                {listRows.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name} · {row.code}
                  </option>
                ))}
              </select>
            </label>

            <p className="mt-2 text-xs leading-6 text-content-secondary">{labels.scopeHint}</p>

            {lists.error && (
              <div role="alert" className="mt-2 flex flex-wrap items-center gap-3">
                <p className="text-xs text-danger">{t(lists.error)}</p>

                <button type="button" onClick={lists.refresh} className={buttonClass}>
                  {t('actions.retry')}
                </button>
              </div>
            )}

            {listPages > 1 && (
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-xs text-content-secondary">
                  {listPage} / {listPages}
                </span>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={lists.loading || listPage <= 1}
                    onClick={() => {
                      setListId('')
                      setListPage((page) => page - 1)
                    }}
                    aria-label={t('table.previous')}
                    className={buttonClass}
                  >
                    <Previous size={15} aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    disabled={lists.loading || listPage >= listPages}
                    onClick={() => {
                      setListId('')
                      setListPage((page) => page + 1)
                    }}
                    aria-label={t('table.next')}
                    className={buttonClass}
                  >
                    <Next size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {references.loading && (
            <p
              role="status"
              className="rounded-lg border border-line p-3 text-xs text-content-secondary"
            >
              {t('table.loading')}
            </p>
          )}

          {references.error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3"
            >
              <p className="text-xs text-danger">{t(references.error)}</p>

              <button type="button" onClick={references.refresh} className={buttonClass}>
                <RefreshCw size={14} aria-hidden="true" />
                {t('actions.retry')}
              </button>
            </div>
          )}

          {product && !(purchase ? product.isPurchasable : product.isSellable) && (
            <p className="text-xs text-danger">{labels.ineligible}</p>
          )}

          {product?.hasVariants && references.value && !references.error && (
            <label className="block">
              <span className={labelClass}>{t('fields.variant')}</span>

              <select
                value={variant?.id ?? ''}
                disabled={references.refreshing}
                className={inputClass}
                onChange={(event) => {
                  setVariantId(event.target.value)
                  setQuoteUnitId('')
                  setQuantity('1')
                }}
              >
                <option value="">{t('actions.select')}</option>

                {variants.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.displayName ?? row.name ?? row.variantKey}
                  </option>
                ))}
              </select>

              {variants.length === 0 && (
                <p className="mt-2 text-xs text-danger">{labels.noVariant}</p>
              )}
            </label>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={labelClass}>{labels.defaultUnit}</span>

              <input
                readOnly
                value={defaultUnit ? unitName(defaultUnit) : '—'}
                className={`${inputClass} bg-surface-secondary`}
              />

              {referencesReady && !defaultUnit && (
                <p className="mt-2 text-xs text-danger">{labels.noUnit}</p>
              )}
            </label>

            <label className="block">
              <span className={labelClass}>{t('fields.quantity')}</span>

              <input
                type="text"
                dir="ltr"
                inputMode="decimal"
                maxLength={48}
                value={quantity}
                className={inputClass}
                onChange={(event) => setQuantity(event.target.value)}
              />

              {selectedQuoteUnit && !quantityValid && (
                <p className="mt-2 text-xs leading-6 text-danger">{labels.invalidQuantity}</p>
              )}
            </label>
          </div>

          <details className="rounded-xl border border-line p-3">
            <summary className="cursor-pointer text-sm font-medium text-content">
              {labels.advanced}
            </summary>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className={labelClass}>
                  {t('fields.unit')} — {t('sections.quote')}
                </span>

                <select
                  value={quoteUnitId}
                  disabled={!referencesReady}
                  className={inputClass}
                  onChange={(event) => {
                    setQuoteUnitId(event.target.value)
                    setQuantity('1')
                  }}
                >
                  <option value="">{labels.defaultUnit}</option>

                  {quoteUnits.map((row) => (
                    <option key={row.id} value={row.id}>
                      {unitName(row)}
                      {row.displayName ? ` · ${row.displayName}` : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className={labelClass}>{t('fields.effectiveAt')}</span>

                <input
                  type="datetime-local"
                  value={atLocal}
                  className={inputClass}
                  onChange={(event) => setAtLocal(event.target.value)}
                />

                <span className="mt-2 block text-xs text-content-secondary">{labels.current}</span>
              </label>
            </div>
          </details>
        </fieldset>
      </section>

      {product && selectedList && !lists.error && (
        <PriceWorkbenchEntries
          key={JSON.stringify([
            scope,
            selectedList.id,
            selectedList.version,
            product.id,
            variant?.id ?? null,
            defaultUnit?.id ?? null,
            defaultUnit?.version ?? null
          ])}
          identityKey={identityKey}
          priceList={selectedList}
          product={product}
          variant={variant}
          unit={defaultUnit}
          referencesReady={referencesReady && !lists.loading && !lists.refreshing}
          canManage={canManage}
          onChanged={() => setRevision((value) => value + 1)}
          onBusyChange={setBusy}
        />
      )}

      {product && listId === '' && (
        <p className="rounded-xl border border-line bg-surface p-4 text-sm leading-6 text-content-secondary">
          {labels.chooseList}
        </p>
      )}

      <PriceQuotePreview
        identityKey={scope}
        request={quoteRequest}
        canCalculate={canQuote}
        priceLists={listRows}
        live={live}
        revision={revision}
      />

      <PriceHistory
        identityKey={scope}
        tenantId={tenantId}
        productId={product?.id ?? null}
        pageSize={historySize}
        canView={canHistory}
        revision={revision}
      />
    </div>
  )
}

export default function PriceWorkbenchPage(): React.JSX.Element {
  return (
    <WorkspaceLayout
      requiredPermission={{
        code: PRICING_UI_PERMISSIONS.VIEW,
        scope: 'TENANT'
      }}
    >
      {({ auth, workspace }) => {
        const identityKey = `${auth.identity.tenantId}:${auth.identity.userId}:${workspace.device.id}`

        return (
          <WorkbenchContent key={identityKey} identityKey={identityKey} workspace={workspace} />
        )
      }}
    </WorkspaceLayout>
  )
}
