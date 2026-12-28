import { formatDisplayScaled } from '../../../lib/number-format'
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

import { PRODUCT_METHODS, isProductId, isProductVersion } from '../../../../../shared/contracts/products'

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

import { priceListErrorKey, usePriceListMutation, priceListsApi, isExpectedPriceList } from '../hooks/usePriceLists'
import { readAllPricingReferences } from '../hooks/usePricingRead'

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
  'min-h-10 w-full min-w-0 rounded-app-sm border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const labelClass = 'mb-2 block text-xs font-semibold text-content-secondary'

const secondaryButton =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-sm border border-line px-3 text-xs font-semibold text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const primaryButton =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-sm bg-brand px-4 text-sm font-semibold text-on-brand hover:opacity-90 focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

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


  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)

  const [selected, setSelected] = useState<ProductRecord | null>(null)

  const [variantSelection, setVariantSelection] = useState('')

  const [amount, setAmount] = useState(
    initial ? scaledToDecimal(initial.unitPriceScaled, initial.unitPriceScale) : ''
  )

  const [buyAmount, setBuyAmount] = useState('')
  const [buyPage, setBuyPage] = useState(1)
  const [buyListId, setBuyListId] = useState('')
  const [buyRevision, setBuyRevision] = useState(0)
  const [buyLists, setBuyLists] = useState<{ key: string; rows: readonly PriceListRecord[]; total: number; error: string | null } | null>(null)

  const [products, setProducts] = useState<ProductSnapshot | null>(null)

  const [references, setReferences] = useState<ReferenceSnapshot | null>(null)

  const [productRevision, setProductRevision] = useState(0)

  const [referenceRevision, setReferenceRevision] = useState(0)

  const [localError, setLocalError] = useState<string | null>(null)

  const submitLock = useRef(false)
  const mounted = useRef(false)
  const cancelRef = useRef(onCancel)
  cancelRef.current = onCancel

  useEffect(() => {
    mounted.current = true
    const unsubscribe = window.api.businessEvents.subscribe(({ topics }) => {
      if (topics.some(topic => ['*', 'auth', 'permissions', 'license'].includes(topic))) {
        mounted.current = false
        cancelRef.current()
      }
    })
    return () => {
      mounted.current = false
      unsubscribe()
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
          if (!mounted.current || cancelled || productKeyRef.current !== productKey) return

          if (
            !result ||
            !Array.isArray(result.items) ||
            result.page !== page ||
            result.pageSize !== productPageSize ||
            result.items.length > productPageSize ||
            !Number.isSafeInteger(result.total) ||
            result.total < 0 || result.items.length > result.total ||
            new Set(result.items.map(row => row?.id)).size !== result.items.length ||
            !result.items.every(
              (row) =>
                row &&
                row.tenantId === priceList.tenantId &&
                row.status === 'ACTIVE' &&
                isProductId(row.id) &&
                typeof row.code === 'string' &&
                typeof row.name === 'string' &&
                typeof row.hasVariants === 'boolean' &&
                typeof row.isSellable === 'boolean' && typeof row.isPurchasable === 'boolean' && isProductVersion(row.version)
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
          if (!mounted.current || cancelled || productKeyRef.current !== productKey) return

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

    const current = (): boolean => mounted.current && !cancelled && referenceKeyRef.current === referenceKey

    setReferences({
      key: referenceKey,
      units: [],
      variants: [],
      pending: true,
      error: null
    })

    void Promise.all([
      readAllPricingReferences<ProductUnitRecord>(
        PRODUCT_METHODS.UNITS_LIST, product.id,
        (value): value is ProductUnitRecord => {
          if (!value || typeof value !== 'object' || Array.isArray(value)) return false
          const row = value as Partial<ProductUnitRecord>
          return isProductId(row.id) && row.productId === product.id &&
            isProductId(row.unitId) && typeof row.unitOwnerKey === 'string' &&
            typeof row.unitName === 'string' && isProductVersion(row.version) &&
            (row.productVariantId === null || isProductId(row.productVariantId)) &&
            ['ACTIVE', 'SUSPENDED', 'ARCHIVED'].some(status => status === row.status) &&
            [row.isSalesUnit, row.isPurchaseUnit, row.isDefaultSalesUnit, row.isDefaultPurchaseUnit].every(flag => typeof flag === 'boolean')
        }, current, { largePages: true, retain: row => row.status === 'ACTIVE' &&
          ((row.isSalesUnit && row.isDefaultSalesUnit) || (row.isPurchaseUnit && row.isDefaultPurchaseUnit)) }
      ),
      product.hasVariants
        ? readAllPricingReferences<ProductVariantRecord>(
            PRODUCT_METHODS.VARIANTS_LIST, product.id,
            (value): value is ProductVariantRecord => {
              if (!value || typeof value !== 'object' || Array.isArray(value)) return false
              const row = value as Partial<ProductVariantRecord>
              return isProductId(row.id) && row.tenantId === priceList.tenantId && row.productId === product.id &&
                isProductVersion(row.version) && typeof row.variantKey === 'string' &&
                (row.name === null || typeof row.name === 'string') &&
                (row.displayName === null || typeof row.displayName === 'string') &&
                ['DRAFT', 'ACTIVE', 'SUSPENDED', 'DISCONTINUED', 'ARCHIVED'].some(status => status === row.status) &&
                typeof row.isPurchasable === 'boolean' && typeof row.isSellable === 'boolean'
            }, current, { retain: row => row.status === 'ACTIVE' && (purchase ? row.isPurchasable : row.isSellable) }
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
  }, [initial, selected, referenceKey, priceList.tenantId, purchase])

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

  const showBuy = initial === null && (priceList.type === 'RETAIL' || priceList.type === 'WHOLESALE') && selected !== null
  const buyUnit = showBuy && selected?.isPurchasable && (!selected.hasVariants || chosenVariant?.isPurchasable) && referenceState && !referenceState.pending && !referenceState.error
    ? selectDefaultPriceUnit(referenceState.units, chosenVariant?.id ?? null, true) : null
  const wantsBuy = showBuy && buyAmount.trim().length > 0
  const buyKey = JSON.stringify([identityKey, priceList.id, priceList.version, selected?.id, chosenVariant?.id, buyPage, buyRevision])
  const buyKeyRef = useRef(buyKey)
  buyKeyRef.current = buyKey
  const buyState = buyLists?.key === buyKey ? buyLists : null
  const buyList = buyState?.rows.find(row => row.id === buyListId) ?? null
  const buyScaled = wantsBuy && buyList ? decimalToScaled(buyAmount, buyList.unitPriceScale) : null
  const buyValid = !wantsBuy || (buyUnit !== null && buyList !== null && !buyState?.error && buyScaled !== null && BigInt(buyScaled) > 0n)

  useEffect(() => {
    if (!showBuy || !buyUnit) {
      setBuyLists(null)
      return
    }
    let cancelled = false
    setBuyLists(null)
    void priceListsApi.list({ page: buyPage, pageSize: 25, type: 'PURCHASE_REFERENCE', status: 'ACTIVE', legalEntityId: priceList.legalEntityId })
      .then(result => {
        if (!mounted.current || cancelled || buyKeyRef.current !== buyKey) return
        if (!result || !Array.isArray(result.items) || result.page !== buyPage || result.pageSize !== 25 ||
          result.items.length > 25 || !Number.isSafeInteger(result.total) || result.total < 0 ||
          !result.items.every(row => isExpectedPriceList(row, priceList.tenantId) && row.type === 'PURCHASE_REFERENCE' &&
            row.status === 'ACTIVE' && row.legalEntityId === priceList.legalEntityId)) throw new Error('INVALID_REQUEST')
        const rows = result.items.filter(row => !row.isSystemProtected && row.archivedAt === null && row.customerGroupKey === null && row.contractReference === null &&
          (row.effectiveUntil === null || Date.parse(row.effectiveUntil) > Date.now()))
        setBuyLists({ key: buyKey, rows, total: result.total, error: null })
        setBuyListId(previous => rows.some(row => row.id === previous) ? previous : rows.length === 1 && result.total === 1 ? rows[0].id : '')
      }).catch(error => {
        if (mounted.current && !cancelled && buyKeyRef.current === buyKey) setBuyLists({ key: buyKey, rows: [], total: 0, error: priceListErrorKey(error) })
      })
    return () => { cancelled = true }
  }, [showBuy, buyUnit, buyKey, buyPage, priceList.legalEntityId, priceList.tenantId])


  const productPages = Math.max(1, Math.ceil((productState?.total ?? 0) / productPageSize))

  const productLoading =
    initial === null && selected === null && (productState === null || productState.pending)

  const referenceLoading =
    initial === null && selected !== null && (referenceState === null || referenceState.pending)

  const locked =
    !canManage ||
    priceList.isSystemProtected ||
    ['ARCHIVED', 'EXPIRED'].includes(priceList.status) ||
    (initial === null && (priceList.status !== 'ACTIVE' ||
      (priceList.effectiveUntil !== null && Date.parse(priceList.effectiveUntil) <= Date.now()))) ||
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
    buyValid &&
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
      product.status !== 'ACTIVE' ||
      productState?.pending || productState?.error || !eligibleProducts.some(row => row.id === product.id && row.version === product.version)
    )
      return

    setSelected(product)
    setVariantSelection('')
    setReferences(null)
    setAmount('')
    setBuyAmount('')
    setBuyListId('')
    setBuyPage(1)
    clearFeedback()
  }

  function changeProduct(): void {
    if (disabled || submitLock.current) return

    setSelected(null)
    setVariantSelection('')
    setReferences(null)
    setProducts(null)
    setAmount('')
    setBuyAmount('')
    setBuyListId('')
    setBuyPage(1)
    setPage(1)
    setSearch('')
    setProductRevision((value) => value + 1)
    clearFeedback()
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (!mounted.current || !canSave || submitLock.current) return

    clearFeedback()

    const price = decimalToScaled(amount, scale)

    if (price === null || BigInt(price) <= 0n) {
      setLocalError(t('itemEditor.positiveAmount'))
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
        setLocalError(t('itemEditor.selectProduct'))
        return
      }

      const request = {
        priceListId: priceList.id,
        priceListVersion: priceList.version,
        productId: selected.id,
        productVariantId: chosenVariant?.id ?? null,
        productUnitId: unit.id,
        productUnitVersion: unit.version,
        unitPriceScaled: price,
        ...(wantsBuy && buyList && buyUnit && buyScaled !== null ? {
          purchaseReference: {
            priceListId: buyList.id, priceListVersion: buyList.version,
            productUnitId: buyUnit.id, productUnitVersion: buyUnit.version, unitPriceScaled: buyScaled
          }
        } : {})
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
          setLocalError(t('itemEditor.duplicate'))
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
    <form onSubmit={(event) => void save(event)} className="space-y-3" aria-busy={mutation.saving}>
      <fieldset disabled={disabled} className="space-y-3 disabled:opacity-70">
        <div>
          <span className={labelClass}>
            {t('fields.product')}
            <span className="ms-1 text-danger">*</span>
          </span>

          {initial || selected ? (
            <div className="flex flex-wrap items-center gap-3 rounded-app-sm border border-line bg-surface p-4">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-app-sm bg-brand-soft text-brand">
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
                  {t('itemEditor.change')}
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
                  aria-label={t('itemEditor.search')}
                  placeholder={t('itemEditor.search')}
                  className={`${inputClass} ps-10`}
                  onChange={(event) => {
                    setSearch(event.target.value)
                    setPage(1)
                    clearFeedback()
                  }}
                />
              </div>

              <div className="max-h-60 min-h-36 space-y-1 overflow-y-auto rounded-app-sm border border-line bg-surface p-2">
                {productLoading ? (
                  <div
                    role="status"
                    className="flex min-h-32 items-center justify-center gap-2 text-xs text-content-secondary"
                  >
                    <span className="size-4 rounded-full border-2 border-line border-t-brand" />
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
                  <p className="py-8 text-center text-xs text-content-secondary">
                    {t('table.empty')}
                  </p>
                ) : (
                  eligibleProducts.map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => selectProduct(product)}
                      className="flex w-full cursor-pointer items-center gap-3 rounded-app-sm px-3 py-2.5 text-start hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand"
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
            className="flex min-h-16 items-center gap-3 rounded-app-sm border border-line p-3 text-xs text-content-secondary"
          >
            <span className="size-4 rounded-full border-2 border-line border-t-brand" />

            {t('table.loading')}
          </div>
        )}

        {!initial && selected && referenceState?.error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-app-sm border border-line p-3"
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
                setBuyAmount('')
                setBuyListId('')
                setBuyPage(1)
                clearFeedback()
              }}
            >
              <option value="">{t('itemEditor.chooseVariant')}</option>

              {variants.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.displayName ?? row.name ?? row.variantKey}
                </option>
              ))}
            </select>

            {variants.length === 0 && (
              <span className="mt-2 block text-xs text-danger">{t('itemEditor.noVariant')}</span>
            )}
          </label>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className={labelClass}>{initial ? t('fields.unit') : t('itemEditor.automatic')}</span>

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
              !unit && <p className="mt-2 text-xs leading-6 text-danger">{t('itemEditor.noUnit')}</p>}
          </label>

          <label className="block">
            <span className={labelClass}>
              {purchase ? t('itemEditor.buyPrice') : t('itemEditor.salePrice')}
              <span className="ms-1 text-danger">*</span>
            </span>

            <div className="flex items-center gap-2 rounded-app-sm border border-line bg-surface px-3 focus-within:outline-2 focus-within:outline-brand">
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                required
                maxLength={48}
                value={amount}
                placeholder="0.00"
                className="min-h-10 w-full min-w-0 bg-transparent text-lg font-semibold tabular-nums text-content outline-none"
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

        {showBuy && (
          <div className="space-y-3 rounded-app-sm border border-line p-3">
            <label className="block">
              <span className={labelClass}>{t('purchaseEditor.optional')}</span>
              <div className="flex items-center gap-2">
                <input type="text" dir="ltr" inputMode="decimal" maxLength={48} value={buyAmount}
                  disabled={!buyUnit} placeholder="—" className={inputClass}
                  onChange={event => { setBuyAmount(event.target.value); clearFeedback() }} />
                <bdi className="text-xs text-content-secondary">{buyList?.currencyCode ?? "—"}</bdi>
              </div>
            </label>
            <p className="text-xs text-content-secondary">{buyUnit ? `${t('purchaseEditor.unit')}: ${buyUnit.unitName}` : t('purchaseEditor.unavailable')}</p>
            {showBuy && buyUnit && (
              buyState === null ? <p role="status" className="text-xs text-content-secondary">{t('table.loading')}</p> :
              buyState.error ? <div role="alert" className="flex items-center gap-2 text-xs text-danger">
                {t(buyState.error)} <button type="button" className={secondaryButton} onClick={() => setBuyRevision(v => v + 1)}>{t('actions.retry')}</button>
              </div> : <>
                <label className="block"><span className={labelClass}>{t('purchaseEditor.list')}</span>
                  <select className={inputClass} required={wantsBuy} value={buyListId} onChange={event => { setBuyListId(event.target.value); clearFeedback() }}>
                    <option value="">{t('purchaseEditor.choose')}</option>
                    {buyState.rows.map(row => <option key={row.id} value={row.id}>{row.name} · {row.currencyCode} · {row.code}</option>)}
                  </select>
                </label>
                {buyState.rows.length === 0 && <p role="alert" className="text-xs text-danger">{t('purchaseEditor.missing')}</p>}
                {buyState.total > 25 && <div className="flex items-center justify-between gap-2">
                  <button type="button" className={secondaryButton} disabled={buyPage <= 1} onClick={() => {setBuyListId(''); setBuyPage(v => v - 1)}}>{t('table.previous')}</button>
                  <span className="text-xs text-content-secondary">{buyPage} / {Math.max(1, Math.ceil(buyState.total / 25))}</span>
                  <button type="button" className={secondaryButton} disabled={buyPage * 25 >= buyState.total} onClick={() => {setBuyListId(''); setBuyPage(v => v + 1)}}>{t('table.next')}</button>
                </div>}
                {wantsBuy && buyList && !buyValid && <p role="alert" className="text-xs text-danger">{t('errors.invalidAmount')}</p>}
              </>
            )}
            <p className="text-xs text-content-secondary">{t('purchaseEditor.hint')}</p>
          </div>
        )}

        {initial ? (
          <p className="text-xs leading-6 text-content-secondary">{t('itemEditor.savedSettings')}</p>
        ) : unit && amountValid ? (
          <div className="flex items-center gap-2 rounded-app-sm border border-line bg-surface-secondary p-3 text-sm">
            <CheckCircle2 size={18} className="shrink-0 text-emerald-600" aria-hidden="true" />

            <bdi className="font-semibold text-content">
              {formatDisplayScaled(scaledAmount, scale)} {priceList.currencyCode}
            </bdi>

            <span className="text-content-secondary">/ {unitName}</span>
          </div>
        ) : null}
      </fieldset>

      {!initial && priceList.status !== 'ACTIVE' && (
        <p role="alert" className="text-xs text-danger">
          {t('itemEditor.inactive')}
        </p>
      )}

      {visibleError && (
        <p role="alert" className="rounded-app-sm border border-line px-4 py-3 text-sm text-danger">
          {visibleError}
        </p>
      )}

      <div className="flex flex-wrap gap-3 border-t border-line pt-3">
        <button type="submit" disabled={!canSave} className={primaryButton}>
          <Save size={17} aria-hidden="true" />
          {t(mutation.saving ? 'actions.saving' : 'actions.save')}
        </button>

        <button
          type="button"
          disabled={mutation.saving}
          onClick={onCancel}
          className={`${secondaryButton} min-h-10 px-4 text-sm`}
        >
          <X size={16} aria-hidden="true" />
          {t('actions.cancel')}
        </button>
      </div>
    </form>
  )
}
