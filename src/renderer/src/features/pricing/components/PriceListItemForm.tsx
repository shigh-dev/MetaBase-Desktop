// src/renderer/src/features/pricing/components/PriceListItemForm.tsx

import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  Package,
  RefreshCw,
  Save,
  Search,
  X
} from 'lucide-react'

import { useTranslation } from 'react-i18next'

import { PRODUCT_METHODS } from '../../../../../shared/contracts/products'

import type { ProductRecord, ProductListResult } from '../../../../../shared/contracts/products'

import type { ProductUnitRecord } from '../../../../../shared/contracts/product-details'

import type { ProductVariantRecord } from '../../../../../shared/contracts/product-variants'

import { findPresetUnit } from '../../../../../shared/contracts/product-presets'

import {
  isRegisterPriceItemRequest,
  selectDefaultPriceUnit
} from '../../../../../shared/contracts/price-item-entry'

import { isUpdatePriceListItemRequest } from '../../../../../shared/contracts/pricing'

import type {
  PriceListRecord,
  PriceListItemRecord,
  UpdatePriceListItemRequest
} from '../../../../../shared/contracts/pricing'

import {
  decimalToScaled,
  scaledToDecimal,
  priceItemsApi,
  isExpectedPriceItem
} from '../hooks/usePriceItems'

import { priceListErrorKey, usePriceListMutation } from '../hooks/usePriceLists'

export interface PriceListItemFormProps {
  readonly priceList: PriceListRecord
  readonly initial: PriceListItemRecord | null
  readonly identityKey: string
  readonly canManage: boolean
  readonly onSaved: (record: PriceListItemRecord) => void
  readonly onCancel: () => void
}

interface ProductSnapshot {
  readonly key: string
  readonly items: readonly ProductRecord[]
  readonly total: number
  readonly pending: boolean
  readonly error: string | null
}

interface ReferenceSnapshot {
  readonly key: string
  readonly units: readonly ProductUnitRecord[]
  readonly variants: readonly ProductVariantRecord[]
  readonly pending: boolean
  readonly error: string | null
}

const productPageSize = 25

const inputClass =
  'min-h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const labelClass = 'mb-2 block text-xs font-semibold text-content-secondary'

const secondaryButton =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line px-3 text-xs font-semibold text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const primaryButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

async function readAll<T extends { id: string }>(
  method: string,
  productId: string,
  valid: (row: T) => boolean,
  cancelled: () => boolean
): Promise<T[]> {
  const rows: T[] = []
  const ids = new Set<string>()
  const pageSize = 50

  let expectedTotal: number | null = null

  for (let page = 1; page <= 100; page++) {
    if (cancelled()) throw new Error('INVALID_REQUEST')

    const result = await window.api.rpc.invoke<{
      items: T[]
      total: number
      page: number
      pageSize: number
    }>(method, {
      productId,
      page,
      pageSize
    })

    if (
      !result ||
      !Array.isArray(result.items) ||
      result.page !== page ||
      result.pageSize !== pageSize ||
      !Number.isSafeInteger(result.total) ||
      result.total < 0 ||
      result.total > 5000 ||
      result.items.length > pageSize ||
      !result.items.every(valid)
    ) {
      throw new Error('INVALID_REQUEST')
    }

    if (expectedTotal !== null && expectedTotal !== result.total) {
      throw new Error('CONFLICT')
    }

    expectedTotal = result.total

    for (const row of result.items) {
      if (typeof row.id !== 'string' || ids.has(row.id)) {
        throw new Error('INVALID_REQUEST')
      }

      ids.add(row.id)
      rows.push(row)
    }

    if (rows.length > expectedTotal) {
      throw new Error('INVALID_REQUEST')
    }

    if (rows.length === expectedTotal) {
      return rows
    }

    if (result.items.length === 0) {
      throw new Error('INVALID_REQUEST')
    }
  }

  throw new Error('INVALID_REQUEST')
}

function existingValues(row: PriceListItemRecord, amount: string): UpdatePriceListItemRequest {
  return {
    priceListItemId: row.id,
    version: row.version,
    priceListId: row.priceListId,
    productId: row.productId,
    productVariantId: row.productVariantId,
    unitId: row.unitId,
    unitOwnerKey: row.unitOwnerKey,
    unitPriceScaled: amount,
    unitPriceScale: row.unitPriceScale,
    compareAtPriceScaled: row.compareAtPriceScaled,
    minimumAllowedPriceScaled: row.minimumAllowedPriceScaled,
    maximumAllowedPriceScaled: row.maximumAllowedPriceScaled,
    minimumQuantityScaled: row.minimumQuantityScaled,
    quantityScale: row.quantityScale,
    taxIncluded: row.taxIncluded,
    allowDiscount: row.allowDiscount,
    requiresApprovalBelowMinimum: row.requiresApprovalBelowMinimum,
    priority: row.priority,
    sortOrder: row.sortOrder,
    sourceReference: row.sourceReference,
    internalNotes: row.internalNotes,
    effectiveFrom: row.effectiveFrom,
    effectiveUntil: row.effectiveUntil
  }
}

export default function PriceListItemForm({
  priceList,
  initial,
  identityKey,
  canManage,
  onSaved,
  onCancel
}: PriceListItemFormProps): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')

  const mutation = usePriceListMutation()

  const purchase = priceList.type === 'PURCHASE_REFERENCE'

  const language = i18n.language.startsWith('en')
    ? 'en'
    : i18n.language.startsWith('ps')
      ? 'ps'
      : 'fa'

  const labels = {
    fa: {
      search: 'نام یا کد جنس را جستجو کنید...',
      change: 'تغییر جنس',
      automatic: 'واحد پیش‌فرض',
      salePrice: 'قیمت فروش',
      buyPrice: 'قیمت مرجع خرید',
      chooseVariant: 'نوع جنس را انتخاب کنید',
      noVariant: 'نوع فعال و قابل استفاده برای این جنس وجود ندارد.',
      noUnit: 'واحد پیش‌فرض معتبر برای این نوع قیمت تعیین نشده است.',
      inactive: 'ابتدا لیست قیمت را فعال کنید.',
      duplicate:
        'ممکن است قیمت فعال مشابهی وجود داشته باشد یا اطلاعات تغییر کرده باشند. تازه‌سازی کنید و قیمت موجود را بررسی کنید.',
      selectProduct: 'ابتدا جنس را انتخاب کنید.',
      savedSettings: 'واحد، نوع جنس، تاریخ‌ها و تنظیمات قبلی هنگام تغییر قیمت حفظ می‌شوند.',
      positiveAmount: 'مبلغ قیمت باید بزرگ‌تر از صفر باشد.'
    },

    ps: {
      search: 'د جنس نوم یا کوډ ولټوئ...',
      change: 'جنس بدل کړئ',
      automatic: 'اصلي واحد',
      salePrice: 'د پلور بیه',
      buyPrice: 'د پېر مرجع بیه',
      chooseVariant: 'د جنس ډول وټاکئ',
      noVariant: 'د دې جنس لپاره فعال او د کار وړ ډول نشته.',
      noUnit: 'د دې بیې لپاره معتبر اصلي واحد نه دی ټاکل شوی.',
      inactive: 'لومړی د بیو لېست فعال کړئ.',
      duplicate:
        'کېدای شي ورته فعاله بیه موجوده وي یا معلومات بدل شوي وي. معلومات نوي او موجوده بیه وګورئ.',
      selectProduct: 'لومړی جنس وټاکئ.',
      savedSettings: 'واحد، د جنس ډول، نېټې او پخواني تنظیمات ساتل کېږي.',
      positiveAmount: 'بیه باید له صفر څخه زیاته وي.'
    },

    en: {
      search: 'Search product name or code...',
      change: 'Change product',
      automatic: 'Default unit',
      salePrice: 'Selling price',
      buyPrice: 'Purchase reference price',
      chooseVariant: 'Select product variant',
      noVariant: 'This product has no eligible active variant.',
      noUnit: 'No valid default unit is configured for this price type.',
      inactive: 'Activate the price list first.',
      duplicate:
        'An overlapping active price may exist, or the data may have changed. Refresh and check the existing price.',
      selectProduct: 'Select a product first.',
      savedSettings: 'The original unit, variant, dates and pricing settings are preserved.',
      positiveAmount: 'The price must be greater than zero.'
    }
  }[language]

  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)

  const [selected, setSelected] = useState<ProductRecord | null>(null)

  const [variantSelection, setVariantSelection] = useState('')

  const [amount, setAmount] = useState(
    initial ? scaledToDecimal(initial.unitPriceScaled, initial.unitPriceScale) : ''
  )

  const [products, setProducts] = useState<ProductSnapshot | null>(null)

  const [references, setReferences] = useState<ReferenceSnapshot | null>(null)

  const [productRevision, setProductRevision] = useState(0)

  const [referenceRevision, setReferenceRevision] = useState(0)

  const [localError, setLocalError] = useState<string | null>(null)

  const submitLock = useRef(false)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  const productKey = JSON.stringify([
    identityKey,
    priceList.id,
    search.trim(),
    page,
    productRevision
  ])

  const productKeyRef = useRef(productKey)
  productKeyRef.current = productKey

  useEffect(() => {
    if (initial || selected !== null) return

    let cancelled = false

    setProducts({
      key: productKey,
      items: [],
      total: 0,
      pending: true,
      error: null
    })

    const timer = window.setTimeout(() => {
      void window.api.rpc
        .invoke<ProductListResult>(PRODUCT_METHODS.LIST, {
          page,
          pageSize: productPageSize,
          search: search.trim(),
          status: 'ACTIVE',
          kind: 'ALL'
        })
        .then((result) => {
          if (cancelled || productKeyRef.current !== productKey) return

          if (
            !result ||
            !Array.isArray(result.items) ||
            result.page !== page ||
            result.pageSize !== productPageSize ||
            result.items.length > productPageSize ||
            !Number.isSafeInteger(result.total) ||
            result.total < 0 ||
            !result.items.every(
              (row) =>
                row &&
                row.tenantId === priceList.tenantId &&
                row.status === 'ACTIVE' &&
                typeof row.id === 'string' &&
                typeof row.code === 'string' &&
                typeof row.name === 'string' &&
                typeof row.hasVariants === 'boolean'
            )
          ) {
            throw new Error('INVALID_REQUEST')
          }

          setProducts({
            key: productKey,
            items: result.items,
            total: result.total,
            pending: false,
            error: null
          })

          const pages = Math.max(1, Math.ceil(result.total / productPageSize))

          if (page > pages) setPage(pages)
        })
        .catch((error: unknown) => {
          if (cancelled || productKeyRef.current !== productKey) return

          setProducts({
            key: productKey,
            items: [],
            total: 0,
            pending: false,
            error: priceListErrorKey(error)
          })
        })
    }, 250)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [productKey, initial, selected, page, search, priceList.tenantId])

  const referenceKey = JSON.stringify([
    identityKey,
    priceList.id,
    selected?.id ?? null,
    selected?.version ?? null,
    referenceRevision
  ])

  const referenceKeyRef = useRef(referenceKey)
  referenceKeyRef.current = referenceKey

  useEffect(() => {
    if (initial || selected === null) return

    let cancelled = false
    const product = selected

    const current = (): boolean => !cancelled && referenceKeyRef.current === referenceKey

    setReferences({
      key: referenceKey,
      units: [],
      variants: [],
      pending: true,
      error: null
    })

    void Promise.all([
      readAll<ProductUnitRecord>(
        PRODUCT_METHODS.UNITS_LIST,
        product.id,
        (row) =>
          Boolean(row) &&
          row.productId === product.id &&
          typeof row.unitId === 'string' &&
          typeof row.unitOwnerKey === 'string' &&
          typeof row.unitName === 'string' &&
          Number.isSafeInteger(row.version) &&
          row.version > 0,
        () => !current()
      ),

      product.hasVariants
        ? readAll<ProductVariantRecord>(
            PRODUCT_METHODS.VARIANTS_LIST,
            product.id,
            (row) =>
              Boolean(row) &&
              row.tenantId === priceList.tenantId &&
              row.productId === product.id &&
              typeof row.variantKey === 'string',
            () => !current()
          )
        : Promise.resolve([] as ProductVariantRecord[])
    ])
      .then(([units, variants]) => {
        if (!current()) return

        setReferences({
          key: referenceKey,
          units,
          variants,
          pending: false,
          error: null
        })
      })
      .catch((error: unknown) => {
        if (!current()) return

        setReferences({
          key: referenceKey,
          units: [],
          variants: [],
          pending: false,
          error: priceListErrorKey(error)
        })
      })

    return () => {
      cancelled = true
    }
  }, [initial, selected, referenceKey, priceList.tenantId])

  const productState = products?.key === productKey ? products : null

  const referenceState = references?.key === referenceKey ? references : null

  const eligibleProducts = (productState?.items ?? []).filter((row) =>
    purchase ? row.isPurchasable : row.isSellable
  )

  const variants = (referenceState?.variants ?? []).filter(
    (row) => row.status === 'ACTIVE' && (purchase ? row.isPurchasable : row.isSellable)
  )

  const chosenVariant = selected?.hasVariants
    ? (variants.find((row) => row.id === variantSelection) ??
      (variants.length === 1 ? variants[0] : null))
    : null

  const unit =
    selected &&
    referenceState &&
    !referenceState.pending &&
    !referenceState.error &&
    (!selected.hasVariants || chosenVariant !== null)
      ? selectDefaultPriceUnit(referenceState.units, chosenVariant?.id ?? null, purchase)
      : null

  const unitName = (() => {
    if (initial) return initial.unitName

    if (!unit) return ''

    const base = selected?.baseUnit

    if (base && base.id === unit.unitId && base.ownerKey === unit.unitOwnerKey) {
      return findPresetUnit(base.code)?.names[language] ?? unit.unitName
    }

    return unit.unitName
  })()

  const productPages = Math.max(1, Math.ceil((productState?.total ?? 0) / productPageSize))

  const productLoading =
    initial === null && selected === null && (productState === null || productState.pending)

  const referenceLoading =
    initial === null && selected !== null && (referenceState === null || referenceState.pending)

  const locked =
    !canManage ||
    priceList.isSystemProtected ||
    ['ARCHIVED', 'EXPIRED'].includes(priceList.status) ||
    (initial === null && priceList.status !== 'ACTIVE') ||
    (initial !== null &&
      (['ARCHIVED', 'SUPERSEDED'].includes(initial.status) ||
        (initial.status === 'ACTIVE' && priceList.status !== 'ACTIVE')))

  const disabled = locked || mutation.saving

  const scale = initial?.unitPriceScale ?? priceList.unitPriceScale

  const scaledAmount = decimalToScaled(amount, scale)

  const amountValid = scaledAmount !== null && BigInt(scaledAmount) > 0n

  const canSave =
    !disabled &&
    amountValid &&
    (initial !== null ||
      (selected !== null &&
        unit !== null &&
        !referenceLoading &&
        (!selected.hasVariants || chosenVariant !== null)))

  function clearFeedback(): void {
    setLocalError(null)
    mutation.clearError()
  }

  function selectProduct(product: ProductRecord): void {
    if (
      disabled ||
      submitLock.current ||
      product.tenantId !== priceList.tenantId ||
      product.status !== 'ACTIVE'
    )
      return

    setSelected(product)
    setVariantSelection('')
    setReferences(null)
    setAmount('')
    clearFeedback()
  }

  function changeProduct(): void {
    if (disabled || submitLock.current) return

    setSelected(null)
    setVariantSelection('')
    setReferences(null)
    setProducts(null)
    setAmount('')
    setPage(1)
    setSearch('')
    setProductRevision((value) => value + 1)
    clearFeedback()
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (disabled || submitLock.current) return

    clearFeedback()

    const price = decimalToScaled(amount, scale)

    if (price === null || BigInt(price) <= 0n) {
      setLocalError(labels.positiveAmount)
      return
    }

    let operation: () => Promise<PriceListItemRecord>

    if (initial) {
      if (
        initial.minimumAllowedPriceScaled !== null &&
        BigInt(price) < BigInt(initial.minimumAllowedPriceScaled)
      ) {
        setLocalError(t('errors.invalidAmount'))
        return
      }

      if (
        initial.maximumAllowedPriceScaled !== null &&
        BigInt(price) > BigInt(initial.maximumAllowedPriceScaled)
      ) {
        setLocalError(t('errors.invalidAmount'))
        return
      }

      if (initial.unitPriceScaled === price) {
        onCancel()
        return
      }

      const request = existingValues(initial, price)

      if (!isUpdatePriceListItemRequest(request)) {
        setLocalError(t('errors.invalidRequest'))
        return
      }

      operation = async () => {
        const result = await priceItemsApi.update(request)

        if (
          !isExpectedPriceItem(result, priceList.tenantId, priceList.id) ||
          result.id !== initial.id ||
          result.version !== initial.version + 1 ||
          result.unitPriceScaled !== price ||
          result.productId !== initial.productId ||
          result.unitId !== initial.unitId ||
          result.productVariantId !== initial.productVariantId
        ) {
          throw new Error('INVALID_REQUEST')
        }

        return result
      }
    } else {
      if (
        !selected ||
        !unit ||
        referenceLoading ||
        referenceState?.error ||
        (selected.hasVariants && chosenVariant === null)
      ) {
        setLocalError(labels.selectProduct)
        return
      }

      const request = {
        priceListId: priceList.id,
        priceListVersion: priceList.version,
        productId: selected.id,
        productVariantId: chosenVariant?.id ?? null,
        productUnitId: unit.id,
        productUnitVersion: unit.version,
        unitPriceScaled: price
      }

      if (!isRegisterPriceItemRequest(request)) {
        setLocalError(t('errors.invalidRequest'))
        return
      }

      operation = async () => {
        const result = await priceItemsApi.register(request)

        if (
          !isExpectedPriceItem(result, priceList.tenantId, priceList.id) ||
          result.status !== 'ACTIVE' ||
          result.productId !== request.productId ||
          result.productVariantId !== request.productVariantId ||
          result.unitId !== unit.unitId ||
          result.unitOwnerKey !== unit.unitOwnerKey ||
          result.currencyCode !== priceList.currencyCode ||
          result.unitPriceScale !== scale ||
          result.unitPriceScaled !== price
        ) {
          throw new Error('INVALID_REQUEST')
        }

        return result
      }
    }

    submitLock.current = true

    try {
      const result = await mutation.execute(operation)

      if (mounted.current) {
        onSaved(result)
      }
    } catch (error: unknown) {
      if (mounted.current) {
        const key = priceListErrorKey(error)

        if (key === 'errors.conflict') {
          setLocalError(labels.duplicate)
        }
      }
    } finally {
      submitLock.current = false
    }
  }

  const Previous = language === 'en' ? ChevronLeft : ChevronRight

  const Next = language === 'en' ? ChevronRight : ChevronLeft

  const visibleError = localError ?? (mutation.error ? t(mutation.error) : null)

  return (
    <form onSubmit={(event) => void save(event)} className="space-y-5" aria-busy={mutation.saving}>
      <fieldset disabled={disabled} className="space-y-5 disabled:opacity-70">
        <div>
          <span className={labelClass}>
            {t('fields.product')}
            <span className="ms-1 text-danger">*</span>
          </span>

          {initial || selected ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-4">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Package size={21} aria-hidden="true" />
              </div>

              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-semibold text-content">
                  {initial?.productName ?? selected?.name}
                </p>

                <bdi className="mt-1 block text-xs text-content-secondary">
                  {initial?.productCode ?? selected?.code}
                </bdi>
              </div>

              {initial ? (
                <Lock size={17} className="text-content-muted" aria-hidden="true" />
              ) : (
                <button type="button" onClick={changeProduct} className={secondaryButton}>
                  {labels.change}
                </button>
              )}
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
                  value={search}
                  maxLength={120}
                  aria-label={labels.search}
                  placeholder={labels.search}
                  className={`${inputClass} ps-10`}
                  onChange={(event) => {
                    setSearch(event.target.value)
                    setPage(1)
                    clearFeedback()
                  }}
                />
              </div>

              <div className="max-h-60 min-h-36 space-y-1 overflow-y-auto rounded-xl border border-line bg-surface p-2">
                {productLoading ? (
                  <div
                    role="status"
                    className="flex min-h-32 items-center justify-center gap-2 text-xs text-content-secondary"
                  >
                    <span className="size-4 animate-spin rounded-full border-2 border-line border-t-brand" />
                    {t('table.loading')}
                  </div>
                ) : productState?.error ? (
                  <div role="alert" className="space-y-3 p-3">
                    <p className="text-xs text-danger">{t(productState.error)}</p>

                    <button
                      type="button"
                      onClick={() => setProductRevision((value) => value + 1)}
                      className={secondaryButton}
                    >
                      <RefreshCw size={14} aria-hidden="true" />
                      {t('actions.retry')}
                    </button>
                  </div>
                ) : eligibleProducts.length === 0 ? (
                  <p className="py-12 text-center text-xs text-content-secondary">
                    {t('table.empty')}
                  </p>
                ) : (
                  eligibleProducts.map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => selectProduct(product)}
                      className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-start hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand"
                    >
                      <Package
                        size={18}
                        className="shrink-0 text-content-secondary"
                        aria-hidden="true"
                      />

                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-sm font-medium text-content">
                          {product.name}
                        </span>

                        <bdi className="block text-xs text-content-secondary">{product.code}</bdi>
                      </span>

                      <span className="text-xs font-medium text-brand">{t('actions.select')}</span>
                    </button>
                  ))
                )}
              </div>

              {productPages > 1 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-content-secondary">
                    {page} / {productPages}
                  </span>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={productLoading || page <= 1}
                      aria-label={t('table.previous')}
                      className={secondaryButton}
                      onClick={() => setPage((value) => value - 1)}
                    >
                      <Previous size={16} aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      disabled={productLoading || page >= productPages}
                      aria-label={t('table.next')}
                      className={secondaryButton}
                      onClick={() => setPage((value) => value + 1)}
                    >
                      <Next size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {referenceLoading && (
          <div
            role="status"
            className="flex min-h-16 items-center gap-3 rounded-xl border border-line p-3 text-xs text-content-secondary"
          >
            <span className="size-4 animate-spin rounded-full border-2 border-line border-t-brand" />

            {t('table.loading')}
          </div>
        )}

        {!initial && selected && referenceState?.error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3"
          >
            <p className="text-xs text-danger">{t(referenceState.error)}</p>

            <button
              type="button"
              className={secondaryButton}
              onClick={() => setReferenceRevision((value) => value + 1)}
            >
              <RefreshCw size={14} aria-hidden="true" />
              {t('actions.retry')}
            </button>
          </div>
        )}

        {initial?.variantName && (
          <label className="block">
            <span className={labelClass}>{t('fields.variant')}</span>

            <input
              readOnly
              value={initial.variantName}
              className={`${inputClass} bg-surface-secondary`}
            />
          </label>
        )}

        {!initial && selected?.hasVariants && !referenceLoading && !referenceState?.error && (
          <label className="block">
            <span className={labelClass}>
              {t('fields.variant')}
              <span className="ms-1 text-danger">*</span>
            </span>

            <select
              required
              value={chosenVariant?.id ?? ''}
              className={inputClass}
              onChange={(event) => {
                setVariantSelection(event.target.value)
                setAmount('')
                clearFeedback()
              }}
            >
              <option value="">{labels.chooseVariant}</option>

              {variants.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.displayName ?? row.name ?? row.variantKey}
                </option>
              ))}
            </select>

            {variants.length === 0 && (
              <span className="mt-2 block text-xs text-danger">{labels.noVariant}</span>
            )}
          </label>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={labelClass}>{initial ? t('fields.unit') : labels.automatic}</span>

            <div className="relative">
              <input
                readOnly
                value={unitName}
                placeholder="—"
                className={`${inputClass} bg-surface-secondary pe-10`}
              />

              <Lock
                size={16}
                className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-content-muted"
                aria-hidden="true"
              />
            </div>

            {!initial &&
              selected &&
              !referenceLoading &&
              !referenceState?.error &&
              (!selected.hasVariants || chosenVariant) &&
              !unit && <p className="mt-2 text-xs leading-6 text-danger">{labels.noUnit}</p>}
          </label>

          <label className="block">
            <span className={labelClass}>
              {purchase ? labels.buyPrice : labels.salePrice}
              <span className="ms-1 text-danger">*</span>
            </span>

            <div className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 focus-within:outline-2 focus-within:outline-brand">
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                required
                maxLength={48}
                value={amount}
                placeholder="0.00"
                className="min-h-11 w-full min-w-0 bg-transparent text-lg font-semibold tabular-nums text-content outline-none"
                onChange={(event) => {
                  setAmount(event.target.value)
                  clearFeedback()
                }}
              />

              <bdi className="shrink-0 text-xs font-medium text-content-secondary">
                {priceList.currencyCode}
              </bdi>
            </div>

            {amount.trim() && !amountValid && (
              <span className="mt-2 block text-xs text-danger">{t('errors.invalidAmount')}</span>
            )}
          </label>
        </div>

        {initial ? (
          <p className="text-xs leading-6 text-content-secondary">{labels.savedSettings}</p>
        ) : unit && amountValid ? (
          <div className="flex items-center gap-2 rounded-xl border border-line bg-surface-secondary p-3 text-sm">
            <CheckCircle2 size={18} className="shrink-0 text-emerald-600" aria-hidden="true" />

            <bdi className="font-semibold text-content">
              {scaledToDecimal(scaledAmount, scale)} {priceList.currencyCode}
            </bdi>

            <span className="text-content-secondary">/ {unitName}</span>
          </div>
        ) : null}
      </fieldset>

      {!initial && priceList.status !== 'ACTIVE' && (
        <p role="alert" className="text-xs text-danger">
          {labels.inactive}
        </p>
      )}

      {visibleError && (
        <p role="alert" className="rounded-xl border border-line px-4 py-3 text-sm text-danger">
          {visibleError}
        </p>
      )}

      <div className="flex flex-wrap gap-3 border-t border-line pt-4">
        <button type="submit" disabled={!canSave} className={primaryButton}>
          <Save size={17} aria-hidden="true" />
          {t(mutation.saving ? 'actions.saving' : 'actions.save')}
        </button>

        <button
          type="button"
          disabled={mutation.saving}
          onClick={onCancel}
          className={`${secondaryButton} min-h-11 px-4 text-sm`}
        >
          <X size={16} aria-hidden="true" />
          {t('actions.cancel')}
        </button>
      </div>
    </form>
  )
}
