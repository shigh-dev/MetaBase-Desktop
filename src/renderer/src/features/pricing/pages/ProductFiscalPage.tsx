// src/renderer/src/features/pricing/pages/ProductFiscalPage.tsx
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { Calculator, RefreshCw, Save, ShieldCheck } from 'lucide-react'

import { useTranslation } from 'react-i18next'

import { PRODUCT_METHODS, isProductId } from '../../../../../shared/contracts/products'

import type { ProductRecord } from '../../../../../shared/contracts/products'

import type { ProductUnitRecord } from '../../../../../shared/contracts/product-details'

import type { ProductVariantRecord } from '../../../../../shared/contracts/product-variants'

import type { PriceListRecord, PriceListType } from '../../../../../shared/contracts/pricing'

import {
  PRODUCT_FISCAL_METHODS,
  isProductFiscalPreviewRequest,
  isProductFiscalSetRequest
} from '../../../../../shared/contracts/product-fiscal'

import type {
  ProductFiscalPreviewRequest,
  ProductFiscalPreviewResult
} from '../../../../../shared/contracts/product-fiscal'

import {
  isMatchingFiscalRecord,
  isMatchingFiscalPreview
} from '../../../../../shared/contracts/product-fiscal-preview'

import { isCurrencyCode, isMoneyScale } from '../../../../../shared/contracts/money'

import { parseLocalizedMoney, formatExactMoney } from '../../../../../shared/contracts/money-input'

import {
  currencyDisplayName,
  currencyLanguage
} from '../../../../../shared/contracts/currency-reference'

import { findPresetUnit } from '../../../../../shared/contracts/product-presets'

import { selectDefaultPriceUnit } from '../../../../../shared/contracts/price-item-entry'

import { isWorkbenchQuantity } from '../../../../../shared/contracts/price-workbench'

import type { TaxMovement } from '../../../../../shared/contracts/tax'

import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'

import { hasNavigationPermission } from '../../../app/navigation/registry'

import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { useSettings } from '../../settings/SettingsProvider'

import { ensureTaxTranslations } from '../../tax/routes'

import {
  TaxReferencePicker,
  TaxField,
  TaxText,
  TaxDate,
  taxInput,
  taxButton,
  taxPrimary,
  taxPolicyLabels,
  optionalTaxText
} from '../../tax/components/TaxPolicyFields'

import { isScopedTaxRecord } from '../../tax/hooks/useTax'

import { usePricingRead, readPricingPage, readAllPricingReferences } from '../hooks/usePricingRead'

import { priceListsApi, isExpectedPriceList } from '../hooks/usePriceLists'

import { pricingErrorKey } from '../hooks/usePricing'
import { ensurePricingTranslations } from '../routes'
import { PRICING_UI_PERMISSIONS } from '../navigation'

ensurePricingTranslations()
ensureTaxTranslations()

const saleTypes: readonly PriceListType[] = ['RETAIL', 'WHOLESALE', 'OTHER']

const listSize = 20

function validUnit(value: unknown, productId: string): value is ProductUnitRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false

  const row = value as Partial<ProductUnitRecord>

  return (
    isProductId(row.id) &&
    row.productId === productId &&
    isProductId(row.unitId) &&
    typeof row.unitOwnerKey === 'string' &&
    typeof row.unitName === 'string' &&
    typeof row.status === 'string' &&
    (row.productVariantId === null || isProductId(row.productVariantId)) &&
    typeof row.isSalesUnit === 'boolean' &&
    typeof row.isPurchaseUnit === 'boolean' &&
    typeof row.isDefaultSalesUnit === 'boolean' &&
    typeof row.isDefaultPurchaseUnit === 'boolean' &&
    typeof row.allowFractionalQuantity === 'boolean' &&
    isMoneyScale(row.quantityScale) &&
    typeof row.version === 'number' &&
    Number.isSafeInteger(row.version) &&
    row.version > 0
  )
}

function validVariant(
  value: unknown,
  tenantId: string,
  productId: string
): value is ProductVariantRecord {
  if (!isScopedTaxRecord(value, tenantId)) {
    return false
  }

  const row = value as unknown as Partial<ProductVariantRecord>

  return (
    row.productId === productId &&
    typeof row.variantKey === 'string' &&
    typeof row.status === 'string' &&
    typeof row.isSellable === 'boolean' &&
    typeof row.isPurchasable === 'boolean'
  )
}

function defaultEntity(workspace: WorkspaceContextResult): string | null {
  const id =
    workspace.branches.find((row) => row.id === workspace.activeBranchId)?.legalEntityId ??
    workspace.device.legalEntityId

  return workspace.legalEntities.some((row) => row.id === id) ? id : null
}

type Props = {
  identityKey: string
  workspace: WorkspaceContextResult
  productId: string
  onBusyChange: (busy: boolean) => void
  onDirtyChange: (dirty: boolean) => void
}

function FiscalContent({
  identityKey,
  workspace,
  productId,
  onBusyChange,
  onDirtyChange
}: Props): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')
  const { t: taxT } = useTranslation('tax')

  const language = currencyLanguage(i18n.language)
  const common = taxPolicyLabels(i18n.language)

  const labels = {
    fa: {
      noExemption: 'نبود دسته‌بندی یا قانون فعال به معنی معافیت نیست.',
      advanced: 'تنظیمات تکمیلی',
      manual: 'انتخاب لیست مشخص',
      globalLists: 'لیست‌های عمومی',
      companyLists: 'لیست‌های شرکت',
      noUnit: 'واحد معتبر را انتخاب کنید.',
      net: 'مبلغ خالص',
      relief: 'معافیت',
      before: 'پیش از معافیت',
      past: 'تاریخ گذشته براساس رکوردهای فعلی محاسبه می‌شود.',
      clear: 'دسته‌بندی مالیاتی این جنس حذف شود؟ این عمل معافیت ایجاد نمی‌کند.',
      noSettings: 'تنظیمات ارز در دسترس نیست.',
      stale: 'اطلاعات تغییر کرده‌اند؛ دوباره بررسی و تازه‌سازی کنید.',
      unsupported: 'محاسبه انجام نشد؛ تنظیمات قیمت، مالیات و مجوزها را بررسی کنید.'
    },

    ps: {
      noExemption: 'د کټګورۍ یا فعال قانون نشتوالی د مالیې معافیت نه دی.',
      advanced: 'اضافي تنظیمات',
      manual: 'مشخص لېست وټاکئ',
      globalLists: 'عمومي لېستونه',
      companyLists: 'د شرکت لېستونه',
      noUnit: 'معتبر واحد وټاکئ.',
      net: 'خالص مبلغ',
      relief: 'معافیت',
      before: 'له معافیت مخکې',
      past: 'تېره نېټه د اوسنیو ریکارډونو پر بنسټ محاسبه کېږي.',
      clear: 'د جنس مالیاتي کټګوري لرې شي؟ دا معافیت نه جوړوي.',
      noSettings: 'د اسعارو تنظیمات نشته.',
      stale: 'معلومات بدل شوي؛ بیا یې وګورئ او نوي کړئ.',
      unsupported: 'محاسبه ونه شوه؛ د بیې، مالیې او اجازو تنظیمات وګورئ.'
    },

    en: {
      noExemption: 'No category or active rule does not establish tax exemption.',
      advanced: 'Additional settings',
      manual: 'Select a specific list',
      globalLists: 'General lists',
      companyLists: 'Company lists',
      noUnit: 'Select a valid unit.',
      net: 'Net amount',
      relief: 'Exemption',
      before: 'Before exemption',
      past: 'Past-date calculations use current records.',
      clear: 'Remove this product tax category? This does not create an exemption.',
      noSettings: 'Currency settings are unavailable.',
      stale: 'Records have changed. Review and refresh.',
      unsupported: 'Calculation failed. Review pricing, tax configuration and permissions.'
    }
  }[language]

  const settings = useSettings()
  const tenantId = workspace.tenant.id

  const allowed = (code: string): boolean =>
    hasNavigationPermission(workspace, {
      code,
      scope: 'TENANT'
    })

  const canEdit = allowed('catalog.products.manage') && allowed('tax.categories.view')

  const canQuote = allowed(PRICING_UI_PERMISSIONS.QUOTE) && allowed('tax.calculate')

  const snapshot =
    settings.snapshot?.tenant.id === tenantId && settings.snapshot.userId === workspace.user.id
      ? settings.snapshot
      : null

  const [draft, setDraft] = useState<{
    version: number
    id: string | null
    name: string | null
  } | null>(null)

  const [entity, setEntity] = useState(() => defaultEntity(workspace))

  const [currencySelection, setCurrencySelection] = useState<string | null>(null)

  const [transaction, setTransaction] = useState<'SALE' | 'PURCHASE'>('SALE')

  const [saleType, setSaleType] = useState<PriceListType>('RETAIL')

  const [variantId, setVariantId] = useState('')
  const [unitId, setUnitId] = useState('')
  const [quantity, setQuantity] = useState('1')

  const [partyId, setPartyId] = useState<string | null>(null)

  const [manual, setManual] = useState(false)
  const [generalLists, setGeneralLists] = useState(false)
  const [listId, setListId] = useState('')
  const [listPage, setListPage] = useState(1)

  const [at, setAt] = useState<string | null>(null)

  const [initialTime] = useState(() => new Date().toISOString())

  const [movement, setMovement] = useState<TaxMovement>('DOMESTIC')

  const [country, setCountry] = useState('AF')
  const [region, setRegion] = useState('')
  const [city, setCity] = useState('')
  const [jurisdiction, setJurisdiction] = useState('')

  const [busy, setBusy] = useState(false)

  const [notice, setNotice] = useState<string | null>(null)

  const [error, setError] = useState<{
    key: string | null
    message: string
  } | null>(null)

  const [preview, setPreview] = useState<{
    key: string
    result: ProductFiscalPreviewResult
  } | null>(null)

  const lock = useRef(false)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
      onBusyChange(false)
      onDirtyChange(false)
    }
  }, [onBusyChange, onDirtyChange])

  const details = usePricingRead(
    JSON.stringify([identityKey, productId]),

    async () => {
      const [fiscal, product] = await Promise.all([
        window.api.rpc.invoke<unknown>(PRODUCT_FISCAL_METHODS.GET, { productId }),

        window.api.rpc.invoke<ProductRecord | null>(PRODUCT_METHODS.GET, { productId })
      ])

      if (!fiscal || !product) {
        throw new Error('NOT_FOUND')
      }

      if (
        !isMatchingFiscalRecord(fiscal, productId) ||
        !isScopedTaxRecord(product, tenantId) ||
        product.id !== productId ||
        fiscal.version !== product.version ||
        fiscal.status !== product.status
      ) {
        throw new Error('CONFLICT')
      }

      return {
        fiscal,
        product
      }
    }
  )

  const fiscal = details.value?.fiscal ?? null
  const product = details.value?.product ?? null

  const categoryId = draft ? draft.id : (fiscal?.taxCategoryId ?? null)

  const categoryChanged = fiscal !== null && categoryId !== fiscal.taxCategoryId

  const draftStale = draft !== null && draft.version !== fiscal?.version

  useEffect(() => {
    onDirtyChange(categoryChanged || draftStale)
  }, [categoryChanged, draftStale, onDirtyChange])

  const ready = !!fiscal && !!product && !details.loading && !details.refreshing && !details.error

  const purchase = transaction === 'PURCHASE'

  const type = purchase ? 'PURCHASE_REFERENCE' : saleType

  const eligible =
    product?.status === 'ACTIVE' && (purchase ? product.isPurchasable : product.isSellable)

  const refs = usePricingRead(
    canQuote && product?.status === 'ACTIVE'
      ? JSON.stringify([identityKey, productId, product.version])
      : null,

    async (current) => {
      if (!product) {
        throw new Error('INVALID_REQUEST')
      }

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

      return {
        units,
        variants
      }
    }
  )

  const variants = (refs.value?.variants ?? []).filter(
    (row) => row.status === 'ACTIVE' && (purchase ? row.isPurchasable : row.isSellable)
  )

  const variant = product?.hasVariants
    ? (variants.find((row) => row.id === variantId) ?? (variants.length === 1 ? variants[0] : null))
    : null

  const units = (refs.value?.units ?? []).filter(
    (row) =>
      row.status === 'ACTIVE' &&
      (purchase ? row.isPurchaseUnit : row.isSalesUnit) &&
      (row.productVariantId === null || row.productVariantId === variant?.id)
  )

  const selectable = units.filter((row) => {
    const same = units.filter(
      (other) => other.unitId === row.unitId && other.unitOwnerKey === row.unitOwnerKey
    )

    const specific = same.filter((other) => other.productVariantId !== null)

    const chosen = specific.length
      ? specific
      : same.filter((other) => other.productVariantId === null)

    return chosen.length === 1 && chosen[0].id === row.id
  })

  const defaultUnit = selectDefaultPriceUnit(selectable, variant?.id ?? null, purchase)

  const unit = unitId ? (selectable.find((row) => row.id === unitId) ?? null) : defaultUnit

  const scaled = unit ? parseLocalizedMoney(quantity, unit.quantityScale) : null

  const quantityValid =
    unit !== null &&
    scaled !== null &&
    isWorkbenchQuantity(scaled, unit, purchase) &&
    (!!product?.allowFractionalQuantity ||
      BigInt(scaled) % 10n ** BigInt(unit.quantityScale) === 0n)

  const currencies = [...new Set((snapshot?.activeCurrencies ?? []).filter(isCurrencyCode))].sort()

  const configured =
    entity === null
      ? snapshot?.configuration.defaultCurrencyCode
      : snapshot?.legalEntity?.id === entity
        ? snapshot.legalEntityConfiguration?.defaultCurrencyCode
        : undefined

  const currency =
    currencySelection && currencies.includes(currencySelection)
      ? currencySelection
      : configured && currencies.includes(configured)
        ? configured
        : currencies.length === 1
          ? currencies[0]
          : ''

  const entityValid = entity === null || workspace.legalEntities.some((row) => row.id === entity)

  const listEntity = generalLists ? null : entity

  const lists = usePricingRead(
    manual && currency && canQuote && entityValid
      ? JSON.stringify([identityKey, listEntity, type, currency, listPage])
      : null,

    async () =>
      readPricingPage(
        await priceListsApi.list({
          page: listPage,
          pageSize: listSize,
          status: 'ACTIVE',
          type,
          currencyCode: currency,
          legalEntityId: listEntity
        }),

        listPage,
        listSize,

        (row): row is PriceListRecord =>
          isExpectedPriceList(row, tenantId) &&
          row.legalEntityId === listEntity &&
          row.type === type &&
          row.status === 'ACTIVE' &&
          row.currencyCode === currency
      )
  )

  const listRows = lists.value?.items ?? []

  const selectedList = listRows.find((row) => row.id === listId) ?? null

  const listPages = Math.max(1, Math.ceil((lists.value?.total ?? 0) / listSize))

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

  let request: ProductFiscalPreviewRequest | null = null

  if (
    canQuote &&
    ready &&
    fiscal &&
    eligible &&
    !categoryChanged &&
    !draftStale &&
    unit &&
    scaled !== null &&
    quantityValid &&
    (!product?.hasVariants || variant) &&
    !refs.loading &&
    !refs.refreshing &&
    !refs.error &&
    currency &&
    entityValid &&
    (!manual || (selectedList && !lists.loading && !lists.refreshing && !lists.error))
  ) {
    const candidate: ProductFiscalPreviewRequest = {
      quote: {
        productId,
        productVariantId: variant?.id ?? null,
        unitId: unit.unitId,
        unitOwnerKey: unit.unitOwnerKey,
        currencyCode: currency,
        quantityScaled: scaled,
        quantityScale: unit.quantityScale,
        at: at ?? initialTime,

        priceListId: manual ? (selectedList?.id ?? null) : null,

        legalEntityId: entity,
        type
      },

      tax: {
        partyId,
        transactionType: transaction,
        movement,
        countryCode: country.trim().toUpperCase(),
        regionCode: optionalTaxText(region),
        cityCode: optionalTaxText(city),
        jurisdictionCode: optionalTaxText(jurisdiction)
      }
    }

    if (isProductFiscalPreviewRequest(candidate)) {
      request = candidate
    }
  }

  const key = JSON.stringify([
    identityKey,
    request,
    fiscal?.version,
    fiscal?.taxCategoryId,
    unit?.version,
    selectedList?.version
  ])

  const keyRef = useRef(key)
  keyRef.current = key

  useEffect(() => {
    setPreview((old) => (old?.key === key ? old : null))
  }, [key])

  const visibleError = error && (error.key === null || error.key === key) ? error.message : null

  const result = preview?.key === key ? preview.result : null

  function resetList(): void {
    setListId('')
    setListPage(1)
  }

  function refresh(): void {
    setDraft(null)
    setPreview(null)
    setNotice(null)
    setError(null)

    details.refresh()
    refs.refresh()
    lists.refresh()
  }

  function unitName(row: ProductUnitRecord): string {
    const base = product?.baseUnit

    return base && base.id === row.unitId && base.ownerKey === row.unitOwnerKey
      ? (findPresetUnit(base.code)?.names[language] ?? row.unitName)
      : row.unitName
  }

  async function saveCategory(): Promise<void> {
    if (
      !canEdit ||
      !ready ||
      !fiscal ||
      fiscal.isSystemProtected ||
      fiscal.status === 'ARCHIVED' ||
      !categoryChanged ||
      draftStale ||
      lock.current
    )
      return

    if (categoryId === null && !window.confirm(labels.clear)) return

    const payload = {
      productId,
      version: fiscal.version,
      taxCategoryId: categoryId
    }

    if (!isProductFiscalSetRequest(payload)) {
      return
    }

    lock.current = true
    setBusy(true)
    onBusyChange(true)
    setPreview(null)
    setError(null)
    setNotice(null)

    try {
      const saved = await window.api.rpc.invoke<unknown>(PRODUCT_FISCAL_METHODS.SET, payload)

      if (
        !isMatchingFiscalRecord(saved, productId) ||
        saved.version !== fiscal.version + 1 ||
        saved.taxCategoryId !== categoryId
      ) {
        throw new Error('INVALID_REQUEST')
      }

      if (mounted.current) {
        refresh()
        setNotice('fiscal.categorySaved')
      }
    } catch (caught: unknown) {
      if (mounted.current) {
        setError({
          key: null,
          message: pricingErrorKey(caught)
        })

        details.refresh()
      }
    } finally {
      lock.current = false

      if (mounted.current) {
        setBusy(false)
        onBusyChange(false)
      }
    }
  }

  async function calculate(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (!request || !fiscal || lock.current) {
      return
    }

    const actual = {
      ...request,
      quote: {
        ...request.quote,
        at: at ?? new Date().toISOString()
      }
    }

    const expectedCategory = fiscal.taxCategoryId

    lock.current = true
    setBusy(true)
    onBusyChange(true)
    setPreview(null)
    setError(null)
    setNotice(null)

    try {
      const response = await window.api.rpc.invoke<unknown>(PRODUCT_FISCAL_METHODS.PREVIEW, actual)

      if (!isMatchingFiscalPreview(response, actual, expectedCategory)) {
        throw new Error('INVALID_REQUEST')
      }

      if (mounted.current && keyRef.current === key) {
        setPreview({
          key,
          result: response
        })
      }
    } catch (caught: unknown) {
      if (mounted.current && keyRef.current === key) {
        setError({
          key,
          message: pricingErrorKey(caught)
        })
      }
    } finally {
      lock.current = false

      if (mounted.current) {
        setBusy(false)
        onBusyChange(false)
      }
    }
  }

  const readError = details.error ?? refs.error ?? (manual ? lists.error : null)

  const money = (value: string, scale: number, code: string): string =>
    `${formatExactMoney(value, scale) ?? '—'} ${code}`

  const price = result?.price

  const tax = result?.status === 'CALCULATED' ? result.tax : null

  return (
    <div className="space-y-4">
      <section className="space-y-4 rounded-2xl border border-line bg-surface p-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-semibold">
            <ShieldCheck size={19} aria-hidden="true" />
            {t('fiscal.classification')}
          </h2>

          <button
            type="button"
            disabled={busy || details.loading || details.refreshing}
            className={taxButton}
            onClick={refresh}
          >
            <RefreshCw size={15} aria-hidden="true" />
            {t('actions.refresh')}
          </button>
        </header>

        {details.loading && <p role="status">{t('table.loading')}</p>}

        {fiscal && (
          <>
            <p className="font-semibold">
              {fiscal.name} · <bdi>{fiscal.code}</bdi>
            </p>

            <p className="text-sm text-content-secondary">
              {t('fiscal.taxCategory')}: {fiscal.taxCategoryName ?? t('fiscal.unassigned')}
            </p>
          </>
        )}

        {fiscal && canEdit && !fiscal.isSystemProtected && fiscal.status !== 'ARCHIVED' && (
          <fieldset disabled={busy || !ready || draftStale} className="space-y-3">
            <TaxReferencePicker
              identityKey={identityKey}
              kind="category"
              name={t('fiscal.taxCategory')}
              value={categoryId}
              selectedName={draft ? draft.name : fiscal.taxCategoryName}
              onChange={(row) =>
                setDraft({
                  version: fiscal.version,
                  id: row?.id ?? null,
                  name: row?.name ?? null
                })
              }
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!categoryChanged || busy || !ready || draftStale}
                onClick={() => void saveCategory()}
                className={taxPrimary}
              >
                <Save size={16} aria-hidden="true" />
                {t('fiscal.saveCategory')}
              </button>

              {draft && (
                <button type="button" className={taxButton} onClick={() => setDraft(null)}>
                  {t('actions.cancel')}
                </button>
              )}
            </div>
          </fieldset>
        )}

        {draftStale ? (
          <p role="alert" className="text-sm text-danger">
            {labels.stale}
          </p>
        ) : (
          categoryChanged && <p className="text-sm text-danger">{t('fiscal.unsavedCategory')}</p>
        )}

        {notice && (
          <p role="status" className="text-sm text-content">
            {t(notice, {
              defaultValue: notice
            })}
          </p>
        )}

        <p className="text-xs text-content-secondary">{labels.noExemption}</p>
      </section>

      {(readError || visibleError) && (
        <div
          role="alert"
          className="space-y-2 rounded-xl border border-line p-3 text-sm text-danger"
        >
          <p>
            {t(readError ?? visibleError ?? 'errors.unknown', {
              defaultValue: t('errors.unknown')
            })}
          </p>

          {visibleError && <p className="text-xs">{labels.unsupported}</p>}

          <button type="button" disabled={busy} className={taxButton} onClick={refresh}>
            {t('actions.retry')}
          </button>
        </div>
      )}

      {canQuote && (
        <form
          onSubmit={(event) => void calculate(event)}
          className="space-y-4 rounded-2xl border border-line bg-surface p-4"
        >
          <h2 className="flex items-center gap-2 font-semibold">
            <Calculator size={19} aria-hidden="true" />
            {t('fiscal.previewTitle')}
          </h2>

          <fieldset disabled={busy || !ready} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <TaxField name={common.company}>
                <select
                  className={taxInput}
                  value={entity ?? ''}
                  onChange={(event) => {
                    setEntity(event.target.value || null)
                    setCurrencySelection(null)
                    resetList()
                  }}
                >
                  <option value="">{labels.globalLists}</option>

                  {workspace.legalEntities.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
                </select>
              </TaxField>

              <TaxField name={t('fiscal.transaction')}>
                <select
                  className={taxInput}
                  value={transaction}
                  onChange={(event) => {
                    setTransaction(event.target.value === 'PURCHASE' ? 'PURCHASE' : 'SALE')

                    setVariantId('')
                    setUnitId('')
                    resetList()
                  }}
                >
                  <option value="SALE">{t('fiscal.sale')}</option>

                  <option value="PURCHASE">{t('fiscal.purchase')}</option>
                </select>
              </TaxField>

              <TaxField name={t('fields.type')}>
                <select
                  className={taxInput}
                  disabled={purchase}
                  value={type}
                  onChange={(event) => {
                    const value = saleTypes.find((row) => row === event.target.value)

                    if (value) {
                      setSaleType(value)
                      resetList()
                    }
                  }}
                >
                  {(purchase ? (['PURCHASE_REFERENCE'] as const) : saleTypes).map((row) => (
                    <option key={row} value={row}>
                      {t(`types.${row}`, {
                        defaultValue: row
                      })}
                    </option>
                  ))}
                </select>
              </TaxField>

              <TaxField name={t('fields.currency')}>
                <select
                  className={taxInput}
                  value={currency}
                  onChange={(event) => {
                    setCurrencySelection(event.target.value || null)

                    resetList()
                  }}
                >
                  <option value="">—</option>

                  {currencies.map((code) => (
                    <option key={code} value={code}>
                      {code} ·{' '}
                      {currencyDisplayName(
                        {
                          code,
                          name: code,
                          nativeName: null
                        },
                        language
                      )}
                    </option>
                  ))}
                </select>
              </TaxField>

              {product?.hasVariants && (
                <TaxField name={t('fields.variant')}>
                  <select
                    className={taxInput}
                    value={variant?.id ?? ''}
                    onChange={(event) => {
                      setVariantId(event.target.value)
                      setUnitId('')
                    }}
                  >
                    <option value="">{t('actions.select')}</option>

                    {variants.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.displayName ?? row.name ?? row.variantKey}
                      </option>
                    ))}
                  </select>
                </TaxField>
              )}

              <TaxField name={t('fields.unit')}>
                <select
                  className={taxInput}
                  value={unit?.id ?? ''}
                  onChange={(event) => {
                    setUnitId(event.target.value)
                    setQuantity('1')
                  }}
                >
                  <option value="">{t('actions.select')}</option>

                  {selectable.map((row) => (
                    <option key={row.id} value={row.id}>
                      {unitName(row)}
                      {row.displayName ? ` · ${row.displayName}` : ''}
                    </option>
                  ))}
                </select>
              </TaxField>

              <TaxField name={t('fields.quantity')}>
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  maxLength={48}
                  className={taxInput}
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                />
              </TaxField>
            </div>

            {!snapshot && (
              <p className="text-xs text-content-secondary">
                {labels.noSettings}{' '}
                <button type="button" className={taxButton} onClick={() => void settings.reload()}>
                  {t('actions.retry')}
                </button>
              </p>
            )}

            {refs.loading && (
              <p role="status" className="text-xs">
                {t('table.loading')}
              </p>
            )}

            {!refs.loading && ready && (!unit || !eligible) && (
              <p className="text-xs text-danger">{labels.noUnit}</p>
            )}

            {unit && !quantityValid && (
              <p className="text-xs text-danger">{t('errors.invalidAmount')}</p>
            )}

            <TaxReferencePicker
              identityKey={identityKey}
              kind="party"
              name={`${common.party} (${common.optional})`}
              value={partyId}
              onChange={(row) => setPartyId(row?.id ?? null)}
            />

            <details className="rounded-xl border border-line p-3">
              <summary className="cursor-pointer text-sm font-medium">{labels.advanced}</summary>

              <div className="mt-3 space-y-3">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={manual}
                    onChange={(event) => {
                      setManual(event.target.checked)
                      resetList()
                    }}
                  />

                  {labels.manual}
                </label>

                {!manual ? (
                  <p className="text-xs text-content-secondary">{t('fiscal.automaticList')}</p>
                ) : (
                  <>
                    <TaxField name={t('fields.priceList')}>
                      <select
                        className={taxInput}
                        value={listId}
                        disabled={lists.loading || lists.refreshing || !!lists.error}
                        onChange={(event) => setListId(event.target.value)}
                      >
                        <option value="">{t('actions.select')}</option>

                        {listRows.map((row) => (
                          <option key={row.id} value={row.id}>
                            {row.name} · {row.code}
                          </option>
                        ))}
                      </select>
                    </TaxField>

                    {entity !== null && (
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={generalLists}
                          onChange={(event) => {
                            setGeneralLists(event.target.checked)

                            resetList()
                          }}
                        />

                        {generalLists ? labels.globalLists : labels.companyLists}
                      </label>
                    )}

                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        className={taxButton}
                        disabled={lists.loading || lists.refreshing || listPage <= 1}
                        onClick={() => {
                          setListId('')
                          setListPage((old) => old - 1)
                        }}
                      >
                        {t('table.previous')}
                      </button>
                      {listPage} / {listPages}
                      <button
                        type="button"
                        className={taxButton}
                        disabled={lists.loading || lists.refreshing || listPage >= listPages}
                        onClick={() => {
                          setListId('')
                          setListPage((old) => old + 1)
                        }}
                      >
                        {t('table.next')}
                      </button>
                    </div>
                  </>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <TaxDate name={t('fiscal.date')} value={at} onChange={setAt} />

                  <TaxText
                    name={t('fiscal.country')}
                    value={country}
                    maxLength={2}
                    required
                    onChange={setCountry}
                  />

                  <TaxField name={t('fiscal.movement')}>
                    <select
                      className={taxInput}
                      value={movement}
                      onChange={(event) => {
                        const v = event.target.value

                        if (v === 'DOMESTIC' || v === 'IMPORT' || v === 'EXPORT') {
                          setMovement(v)
                        }
                      }}
                    >
                      <option value="DOMESTIC">{t('fiscal.domestic')}</option>

                      <option value="IMPORT">{t('fiscal.import')}</option>

                      <option value="EXPORT">{t('fiscal.export')}</option>
                    </select>
                  </TaxField>

                  <TaxText
                    name={t('fiscal.region')}
                    value={region}
                    maxLength={40}
                    onChange={setRegion}
                  />

                  <TaxText name={t('fiscal.city')} value={city} maxLength={40} onChange={setCity} />

                  <TaxText
                    name={t('fiscal.jurisdiction')}
                    value={jurisdiction}
                    maxLength={40}
                    onChange={setJurisdiction}
                  />
                </div>

                {at && <p className="text-xs text-content-secondary">{labels.past}</p>}
              </div>
            </details>
          </fieldset>

          <button type="submit" className={taxPrimary} disabled={busy || request === null}>
            <Calculator size={16} aria-hidden="true" />

            {t(busy ? 'actions.saving' : 'fiscal.calculate')}
          </button>

          {!request && (
            <p className="text-xs text-content-secondary">{t('fiscal.requiredFields')}</p>
          )}
        </form>
      )}

      {!canQuote && <p className="text-sm text-content-secondary">{t('errors.accessDenied')}</p>}

      {result && (
        <section
          aria-live="polite"
          className="space-y-4 rounded-2xl border border-line bg-surface p-4"
        >
          <h2 className="font-semibold">{t('fiscal.previewResult')}</h2>

          <p className="text-sm text-content-secondary">
            {t(`fiscal.status.${result.status}`, {
              defaultValue: result.status
            })}
          </p>

          {price && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-line p-3">
                <p className="text-xs text-content-secondary">{t('fields.unitPrice')}</p>

                <bdi className="mt-2 block font-semibold tabular-nums">
                  {money(price.unitPriceScaled, price.unitPriceScale, price.currencyCode)}
                </bdi>
              </div>

              <div className="rounded-xl border border-line p-3">
                <p className="text-xs text-content-secondary">{t('fiscal.lineTotal')}</p>

                <bdi className="mt-2 block font-semibold tabular-nums">
                  {money(price.subtotalMinor, price.currencyMinorUnits, price.currencyCode)}
                </bdi>

                {price.taxIncluded && <p className="text-xs">{t('fields.taxIncluded')}</p>}
              </div>
            </div>
          )}

          {tax && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    [labels.net, tax.netAmountMinor],

                    [t('fiscal.taxTotal'), tax.totalTaxMinor],

                    [t('fiscal.withholding'), tax.totalWithholdingMinor],

                    [t('fiscal.payable'), tax.payableAmountMinor]
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-line p-3">
                    <p className="text-xs text-content-secondary">{label}</p>

                    <bdi className="mt-2 block text-lg font-semibold tabular-nums">
                      {money(value, tax.currencyMinorUnits, tax.currencyCode)}
                    </bdi>
                  </div>
                ))}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead className="border-b border-line">
                    <tr>
                      {[
                        t('fiscal.taxRule'),
                        labels.before,
                        labels.relief,
                        t('fiscal.taxAmount')
                      ].map((label) => (
                        <th key={label} scope="col" className="p-3 text-start text-xs">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-line">
                    {tax.lines.map((line) => (
                      <tr key={`${line.taxRuleId}:${line.rateKey ?? ''}`}>
                        <td className="p-3">
                          <bdi>{line.taxRuleCode}</bdi>

                          <p className="text-xs text-content-secondary">
                            {taxT(`mechanisms.${line.mechanism}`, {
                              defaultValue: line.mechanism
                            })}

                            {' · '}

                            {taxT(`treatments.${line.treatment}`, {
                              defaultValue: line.treatment
                            })}
                          </p>
                        </td>

                        <td className="p-3">
                          <bdi>
                            {money(
                              line.taxBeforeExemptionMinor,
                              tax.currencyMinorUnits,
                              tax.currencyCode
                            )}
                          </bdi>
                        </td>

                        <td className="p-3">
                          <bdi>
                            {line.exemptionId
                              ? `${formatExactMoney(String(line.exemptPercentageBasisPoints), 2)}%`
                              : '—'}
                          </bdi>
                        </td>

                        <td className="p-3">
                          <bdi>
                            {money(line.taxMinor, tax.currencyMinorUnits, tax.currencyCode)}
                          </bdi>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {result.status !== 'CALCULATED' && result.status !== 'NO_PRICE' && (
            <p className="text-sm text-content-secondary">{labels.noExemption}</p>
          )}

          <p className="text-xs leading-6 text-content-secondary">{t('fiscal.disclaimer')}</p>
        </section>
      )}
    </div>
  )
}

function ProductFiscalContent({
  identityKey,
  workspace
}: Pick<Props, 'identityKey' | 'workspace'>): React.JSX.Element {
  const { t } = useTranslation('pricing')

  const [productId, setProductId] = useState<string | null>(null)

  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)

  const canRead = ['catalog.products.view', 'tax.categories.view'].every((code) =>
    hasNavigationPermission(workspace, {
      code,
      scope: 'TENANT'
    })
  )

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-content">{t('fiscal.title')}</h1>

        <p className="mt-1 text-sm text-content-secondary">{t('fiscal.subtitle')}</p>
      </header>

      {canRead ? (
        <>
          <fieldset disabled={busy} className="rounded-xl border border-line bg-surface p-4">
            <TaxReferencePicker
              identityKey={identityKey}
              kind="product"
              name={t('fields.product')}
              required
              includeInactive
              value={productId}
              onChange={(row) => {
                if (busy || (dirty && !window.confirm(t('messages.confirmation')))) return

                setDirty(false)
                setProductId(row?.id ?? null)
              }}
            />
          </fieldset>

          {productId && (
            <FiscalContent
              key={productId}
              identityKey={identityKey}
              workspace={workspace}
              productId={productId}
              onBusyChange={setBusy}
              onDirtyChange={setDirty}
            />
          )}
        </>
      ) : (
        <p role="alert" className="text-sm text-danger">
          {t('errors.accessDenied')}
        </p>
      )}
    </div>
  )
}

export default function ProductFiscalPage(): React.JSX.Element {
  return (
    <WorkspaceLayout
      requiredPermission={{
        code: PRICING_UI_PERMISSIONS.VIEW,
        scope: 'TENANT'
      }}
    >
      {({ auth, workspace }) => {
        const identityKey = `${auth.identity.tenantId}:${auth.identity.userId}:${workspace.device.id}`

        const scope = JSON.stringify([
          identityKey,
          workspace.activeBranchId,
          workspace.device.legalEntityId,

          workspace.permissions.map((row) => JSON.stringify(row)).sort(),

          workspace.legalEntities.map((row) => row.id).sort()
        ])

        return <ProductFiscalContent key={scope} identityKey={identityKey} workspace={workspace} />
      }}
    </WorkspaceLayout>
  )
}
