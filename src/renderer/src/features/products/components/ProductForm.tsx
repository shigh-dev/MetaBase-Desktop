// src/renderer/src/features/products/components/ProductForm.tsx

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Save, X, RefreshCw } from 'lucide-react'

import type {
  ProductRecord,
  ProductValues,
  ProductKind,
  ProductLocale
} from '../../../../../shared/contracts/products'

import {
  PRODUCT_KINDS,
  PRODUCT_LOCALES,
  isCreateProductRequest,
  isUpdateProductRequest
} from '../../../../../shared/contracts/products'

import type {
  CatalogCategory,
  CatalogBrand,
  CatalogUnit
} from '../../../../../shared/contracts/catalog'

import { catalogApi } from '../../catalog/hooks/useCatalog'
import {
  productsApi,
  useProductMutation
} from '../hooks/useProducts'

export interface ProductFormProps {
  product?: ProductRecord | null
  identityKey: string
  canManage: boolean
  onSaved: (product: ProductRecord) => void
  onCancel: () => void
}

const fieldClass =
  'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const labelClass =
  'mb-2 block text-xs font-semibold text-content-secondary'

const sectionClass =
  'rounded-2xl border border-line bg-surface p-5 sm:p-6'

const initialValues: ProductValues = {
  code: '',
  name: '',
  shortName: null,
  description: null,
  internalNotes: null,

  kind: 'STOCK_ITEM',
  categoryId: null,
  brandId: null,
  baseUnitId: null,

  hasVariants: false,
  isSellable: true,
  isPurchasable: true,
  isReturnable: true,

  trackInventory: true,
  trackLots: false,
  trackSerialNumbers: false,
  requiresExpiryDate: false,
  allowFractionalQuantity: false,

  isFeatured: false,

  manufacturerName: null,
  manufacturerProductCode: null,
  modelName: null,
  countryOfOriginCode: null,

  defaultLocale: 'fa-AF',
  searchKeywords: null,
  tags: [],
  sortOrder: 0
}

function fromProduct(product: ProductRecord): ProductValues {
  return {
    code: product.code,
    name: product.name,
    shortName: product.shortName,
    description: product.description,
    internalNotes: product.internalNotes,

    kind: product.kind,
    categoryId: product.categoryId,
    brandId: product.brandId,
    baseUnitId: product.baseUnitId,

    hasVariants: product.hasVariants,
    isSellable: product.isSellable,
    isPurchasable: product.isPurchasable,
    isReturnable: product.isReturnable,

    trackInventory: product.trackInventory,
    trackLots: product.trackLots,
    trackSerialNumbers: product.trackSerialNumbers,
    requiresExpiryDate: product.requiresExpiryDate,
    allowFractionalQuantity: product.allowFractionalQuantity,

    isFeatured: product.isFeatured,
    manufacturerName: product.manufacturerName,
    manufacturerProductCode:
      product.manufacturerProductCode,
    modelName: product.modelName,
    countryOfOriginCode: product.countryOfOriginCode,

    defaultLocale: product.defaultLocale as ProductLocale,
    searchKeywords: product.searchKeywords,
    tags: [...product.tags],
    sortOrder: product.sortOrder
  }
}

function nullable(value: string): string | null {
  return value.trim() || null
}

export default function ProductForm({
  product = null,
  identityKey,
  canManage,
  onSaved,
  onCancel
}: ProductFormProps): React.JSX.Element {
  const { t } = useTranslation('products')
  const mutation = useProductMutation()

  const [form, setForm] = useState<ProductValues>(
    () => product
      ? fromProduct(product)
      : { ...initialValues }
  )

  const [tagText, setTagText] = useState(
    product?.tags.join(', ') ?? ''
  )

  const [categories, setCategories] =
    useState<CatalogCategory[]>([])
  const [brands, setBrands] =
    useState<CatalogBrand[]>([])
  const [units, setUnits] =
    useState<CatalogUnit[]>([])

  const [categorySearch, setCategorySearch] = useState('')
  const [brandSearch, setBrandSearch] = useState('')
  const [unitSearch, setUnitSearch] = useState('')

  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] =
    useState<string | null>(null)
  const [catalogRevision, setCatalogRevision] = useState(0)
  const [localError, setLocalError] = useState<string | null>(null)

  const readOnly =
    !canManage ||
    product?.isSystemProtected === true ||
    product?.status === 'ARCHIVED'

  useEffect(() => {
    setForm(
      product
        ? fromProduct(product)
        : { ...initialValues }
    )
    setTagText(product?.tags.join(', ') ?? '')
    setLocalError(null)
    mutation.clearError()
  }, [identityKey, product?.id, product?.version])

  useEffect(() => {
    let cancelled = false

    setCatalogLoading(true)
    setCatalogError(null)

    void Promise.all([
      catalogApi.categories.list({
        page: 1,
        pageSize: 100,
        status: 'ACTIVE',
        search: categorySearch.trim()
      }),
      catalogApi.brands.list({
        page: 1,
        pageSize: 100,
        status: 'ACTIVE',
        search: brandSearch.trim()
      }),
      catalogApi.units.list({
        page: 1,
        pageSize: 100,
        status: 'ACTIVE',
        search: unitSearch.trim()
      })
    ]).then(([categoryResult, brandResult, unitResult]) => {
      if (cancelled) return

      setCategories(categoryResult.items)
      setBrands(brandResult.items)
      setUnits(unitResult.items)
    }).catch(() => {
      if (!cancelled) {
        setCatalogError('errors.unknown')
      }
    }).finally(() => {
      if (!cancelled) setCatalogLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [
    identityKey,
    categorySearch,
    brandSearch,
    unitSearch,
    catalogRevision
  ])

  const update = <K extends keyof ProductValues>(
    key: K,
    value: ProductValues[K]
  ): void => {
    setForm((current) => ({
      ...current,
      [key]: value
    }))
    setLocalError(null)
  }

  const changeKind = (kind: ProductKind): void => {
    setForm((current) => ({
      ...current,
      kind,
      trackInventory:
        kind === 'STOCK_ITEM'
          ? current.trackInventory
          : false,
      trackLots:
        kind === 'STOCK_ITEM'
          ? current.trackLots
          : false,
      trackSerialNumbers:
        kind === 'STOCK_ITEM'
          ? current.trackSerialNumbers
          : false,
      requiresExpiryDate:
        kind === 'STOCK_ITEM'
          ? current.requiresExpiryDate
          : false
    }))
  }

  const changeInventory = (checked: boolean): void => {
    setForm((current) => ({
      ...current,
      trackInventory: checked,
      trackLots: checked && current.trackLots,
      trackSerialNumbers:
        checked && current.trackSerialNumbers,
      requiresExpiryDate:
        checked && current.requiresExpiryDate
    }))
  }

  const changeLots = (checked: boolean): void => {
    setForm((current) => ({
      ...current,
      trackLots: checked,
      requiresExpiryDate:
        checked && current.requiresExpiryDate
    }))
  }

  const changeBaseUnit = (id: string): void => {
    const selected = units.find((unit) => unit.id === id)

    setForm((current) => ({
      ...current,
      baseUnitId: id || null,
      allowFractionalQuantity:
        selected && !selected.allowsFractionalQuantity
          ? false
          : current.allowFractionalQuantity
    }))
  }

  const save = async (
    event: FormEvent<HTMLFormElement>
  ): Promise<void> => {
    event.preventDefault()

    if (readOnly || mutation.saving) return

    const tags = [
      ...new Set(
        tagText.split(',')
          .map((tag) => tag.trim())
          .filter(Boolean)
      )
    ]

    const values: ProductValues = {
      ...form,
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      shortName: nullable(form.shortName ?? ''),
      description: nullable(form.description ?? ''),
      internalNotes: nullable(form.internalNotes ?? ''),
      manufacturerName:
        nullable(form.manufacturerName ?? ''),
      manufacturerProductCode:
        nullable(form.manufacturerProductCode ?? ''),
      modelName: nullable(form.modelName ?? ''),
      countryOfOriginCode:
        nullable(form.countryOfOriginCode ?? '')?.toUpperCase() ?? null,
      searchKeywords:
        nullable(form.searchKeywords ?? ''),
      tags,
      sortOrder: Math.trunc(form.sortOrder)
    }

    const request = product
      ? {
          ...values,
          productId: product.id,
          version: product.version
        }
      : values

    const valid = product
      ? isUpdateProductRequest(request)
      : isCreateProductRequest(request)

    if (!valid) {
      setLocalError('errors.invalidRequest')
      return
    }

    try {
      const saved = product
        ? await mutation.execute(() =>
            productsApi.update({
              ...values,
              productId: product.id,
              version: product.version
            })
          )
        : await mutation.execute(() =>
            productsApi.create(values)
          )

      onSaved(saved)
    } catch {
      // useProductMutation owns the backend error.
    }
  }

  const textField = (
    key: keyof Pick<
      ProductValues,
      | 'shortName'
      | 'manufacturerName'
      | 'manufacturerProductCode'
      | 'modelName'
      | 'countryOfOriginCode'
      | 'searchKeywords'
    >,
    maxLength: number
  ): React.JSX.Element => (
    <label key={key} className="block">
      <span className={labelClass}>
        {t(`fields.${key}`)}
      </span>
      <input
        disabled={readOnly || mutation.saving}
        maxLength={maxLength}
        value={form[key] ?? ''}
        onChange={(event) => update(key, nullable(event.target.value))}
        className={fieldClass}
        dir={key === 'countryOfOriginCode' ? 'ltr' : undefined}
      />
    </label>
  )

  const check = (
    key: keyof Pick<
      ProductValues,
      | 'hasVariants'
      | 'isSellable'
      | 'isPurchasable'
      | 'isReturnable'
      | 'trackInventory'
      | 'trackLots'
      | 'trackSerialNumbers'
      | 'requiresExpiryDate'
      | 'allowFractionalQuantity'
      | 'isFeatured'
    >,
    disabled = false
  ): React.JSX.Element => (
    <label
      key={key}
      className="flex min-h-10 items-center gap-3 rounded-xl border border-line px-3 py-2 text-sm text-content"
    >
      <input
        type="checkbox"
        className="size-4 accent-brand"
        disabled={readOnly || disabled || mutation.saving}
        checked={form[key]}
        onChange={(event) => {
          if (key === 'trackInventory') {
            changeInventory(event.target.checked)
          } else if (key === 'trackLots') {
            changeLots(event.target.checked)
          } else {
            update(key, event.target.checked)
          }
        }}
      />
      {t(`fields.${key}`)}
    </label>
  )

  const selectedCategoryAvailable =
    !form.categoryId ||
    categories.some((item) => item.id === form.categoryId)
  const selectedBrandAvailable =
    !form.brandId ||
    brands.some((item) => item.id === form.brandId)
  const selectedUnitAvailable =
    !form.baseUnitId ||
    units.some((item) => item.id === form.baseUnitId)

  return (
    <form onSubmit={(event) => void save(event)} className="space-y-5">
      <section className={sectionClass}>
        <h2 className="mb-5 text-base font-bold text-content">
          {t('sections.general')}
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className={labelClass}>{t('fields.code')}</span>
            <input
              required
              minLength={2}
              maxLength={40}
              pattern="[A-Z][A-Z0-9_-]{1,39}"
              disabled={readOnly || mutation.saving}
              value={form.code}
              onChange={(event) =>
                update('code', event.target.value.toUpperCase())
              }
              className={fieldClass}
              dir="ltr"
            />
          </label>

          <label>
            <span className={labelClass}>{t('fields.name')}</span>
            <input
              required
              minLength={2}
              maxLength={160}
              disabled={readOnly || mutation.saving}
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              className={fieldClass}
            />
          </label>

          <label>
            <span className={labelClass}>{t('fields.kind')}</span>
            <select
              value={form.kind}
              disabled={readOnly || mutation.saving}
              onChange={(event) =>
                changeKind(event.target.value as ProductKind)
              }
              className={fieldClass}
            >
              {PRODUCT_KINDS.map((kind) => (
                <option value={kind} key={kind}>
                  {t(`kinds.${kind}`)}
                </option>
              ))}
            </select>
          </label>

          {textField('shortName', 120)}

          <label className="sm:col-span-2">
            <span className={labelClass}>{t('fields.description')}</span>
            <textarea
              rows={4}
              maxLength={4000}
              disabled={readOnly || mutation.saving}
              value={form.description ?? ''}
              onChange={(event) =>
                update('description', nullable(event.target.value))
              }
              className={`${fieldClass} py-3`}
            />
          </label>

          <label className="sm:col-span-2">
            <span className={labelClass}>
              {t('fields.internalNotes')}
            </span>
            <textarea
              rows={3}
              maxLength={4000}
              disabled={readOnly || mutation.saving}
              value={form.internalNotes ?? ''}
              onChange={(event) =>
                update('internalNotes', nullable(event.target.value))
              }
              className={`${fieldClass} py-3`}
            />
          </label>
        </div>
      </section>

      <section className={sectionClass}>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-content">
            {t('foundations')}
          </h2>
          <button
            type="button"
            disabled={catalogLoading}
            onClick={() => setCatalogRevision((value) => value + 1)}
            className="inline-flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs text-content"
          >
            <RefreshCw size={15} aria-hidden="true" />
            {t('actions.refresh')}
          </button>
        </div>

        {catalogError && (
          <p role="alert" className="mb-4 text-xs text-danger">
            {t(catalogError)}
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <label>
            <span className={labelClass}>{t('fields.category')}</span>
            <input
              value={categorySearch}
              maxLength={100}
              disabled={readOnly}
              placeholder={t('filters.searchPlaceholder')}
              onChange={(event) => setCategorySearch(event.target.value)}
              className={`${fieldClass} mb-2`}
            />
            <select
              value={form.categoryId ?? ''}
              disabled={readOnly || catalogLoading}
              onChange={(event) =>
                update('categoryId', event.target.value || null)
              }
              className={fieldClass}
            >
              <option value="">{t('filters.allCategories')}</option>
              {!selectedCategoryAvailable && form.categoryId && (
                <option value={form.categoryId}>
                  {product?.category?.name ?? form.categoryId}
                </option>
              )}
              {categories.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.code})
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className={labelClass}>{t('fields.brand')}</span>
            <input
              value={brandSearch}
              maxLength={100}
              disabled={readOnly}
              placeholder={t('filters.searchPlaceholder')}
              onChange={(event) => setBrandSearch(event.target.value)}
              className={`${fieldClass} mb-2`}
            />
            <select
              value={form.brandId ?? ''}
              disabled={readOnly || catalogLoading}
              onChange={(event) =>
                update('brandId', event.target.value || null)
              }
              className={fieldClass}
            >
              <option value="">{t('filters.allBrands')}</option>
              {!selectedBrandAvailable && form.brandId && (
                <option value={form.brandId}>
                  {product?.brand?.name ?? form.brandId}
                </option>
              )}
              {brands.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.code})
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className={labelClass}>{t('fields.baseUnit')}</span>
            <input
              value={unitSearch}
              maxLength={100}
              disabled={readOnly}
              placeholder={t('filters.searchPlaceholder')}
              onChange={(event) => setUnitSearch(event.target.value)}
              className={`${fieldClass} mb-2`}
            />
            <select
              required={form.kind === 'STOCK_ITEM'}
              value={form.baseUnitId ?? ''}
              disabled={readOnly || catalogLoading}
              onChange={(event) => changeBaseUnit(event.target.value)}
              className={fieldClass}
            >
              <option value="">—</option>
              {!selectedUnitAvailable && form.baseUnitId && (
                <option value={form.baseUnitId}>
                  {product?.baseUnit?.name ?? form.baseUnitId}
                </option>
              )}
              {units.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.code})
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className={sectionClass}>
        <h2 className="mb-5 text-base font-bold text-content">
          {t('productInformation')}
        </h2>

        <div className="grid gap-3 sm:grid-cols-2">
          {check('hasVariants')}
          {check('isSellable')}
          {check('isPurchasable')}
          {check('isReturnable')}
          {check(
            'trackInventory',
            form.kind !== 'STOCK_ITEM'
          )}
          {check(
            'trackLots',
            !form.trackInventory || form.kind !== 'STOCK_ITEM'
          )}
          {check(
            'trackSerialNumbers',
            !form.trackInventory || form.kind !== 'STOCK_ITEM'
          )}
          {check(
            'requiresExpiryDate',
            !form.trackLots || !form.trackInventory
          )}
          {check(
            'allowFractionalQuantity',
            units.find((unit) => unit.id === form.baseUnitId)
              ?.allowsFractionalQuantity === false
          )}
          {check('isFeatured')}
        </div>
      </section>

      <section className={sectionClass}>
        <h2 className="mb-5 text-base font-bold text-content">
          {t('fields.manufacturerName')}
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          {textField('manufacturerName', 160)}
          {textField('manufacturerProductCode', 120)}
          {textField('modelName', 160)}
          {textField('countryOfOriginCode', 2)}

          <label>
            <span className={labelClass}>
              {t('fields.defaultLocale')}
            </span>
            <select
              value={form.defaultLocale}
              disabled={readOnly || mutation.saving}
              onChange={(event) =>
                update(
                  'defaultLocale',
                  event.target.value as ProductLocale
                )
              }
              className={fieldClass}
            >
              {PRODUCT_LOCALES.map((locale) => (
                <option key={locale} value={locale}>
                  {locale === 'fa-AF'
                    ? 'دری'
                    : locale === 'ps-AF'
                      ? 'پښتو'
                      : 'English'}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className={labelClass}>{t('fields.sortOrder')}</span>
            <input
              type="number"
              step={1}
              min={-100000}
              max={100000}
              disabled={readOnly || mutation.saving}
              value={form.sortOrder}
              onChange={(event) =>
                update('sortOrder', Number(event.target.value))
              }
              className={fieldClass}
            />
          </label>

          {textField('searchKeywords', 1000)}

          <label>
            <span className={labelClass}>{t('fields.tags')}</span>
            <input
              disabled={readOnly || mutation.saving}
              value={tagText}
              onChange={(event) => setTagText(event.target.value)}
              className={fieldClass}
              placeholder="Tag 1, Tag 2"
            />
          </label>
        </div>
      </section>

      {(localError || mutation.error) && (
        <p role="alert" className="text-sm text-danger">
          {t(localError ?? mutation.error ?? 'errors.unknown')}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={mutation.saving}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-5 text-sm text-content"
        >
          <X size={17} aria-hidden="true" />
          {t('actions.cancel')}
        </button>

        {!readOnly && (
          <button
            type="submit"
            disabled={mutation.saving || catalogLoading || !!catalogError}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Save size={17} aria-hidden="true" />
            {t(mutation.saving ? 'actions.saving' : 'actions.save')}
          </button>
        )}
      </div>
    </form>
  )
}