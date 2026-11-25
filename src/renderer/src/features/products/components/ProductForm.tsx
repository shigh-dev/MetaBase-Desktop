// src/renderer/src/features/products/components/ProductForm.tsx

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Save, X, RefreshCw } from 'lucide-react'

import {
  PRODUCT_KINDS,
  PRODUCT_METHODS,
  isCreateProductRequest,
  isUpdateProductRequest,
  isProductText,
  isProductMultilineText
} from '../../../../../shared/contracts/products'

import type {
  ProductRecord,
  ProductValues,
  ProductKind,
  ProductLocale,
  CreateProductRequest
} from '../../../../../shared/contracts/products'

import {
  DEFAULT_PRESET_UNIT,
  PRESET_UNITS,
  PRESET_UNIT_GROUPS,
  findPresetUnit
} from '../../../../../shared/contracts/product-presets'

import type {
  PresetUnitCode,
  PresetLanguage
} from '../../../../../shared/contracts/product-presets'

import type {
  CatalogCategory,
  CatalogBrand
} from '../../../../../shared/contracts/catalog'

import { catalogApi } from '../../catalog/hooks/useCatalog'

import {
  invokeProductRpc,
  productsApi,
  useProductMutation,
  productErrorKey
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

function fromProduct(
  product: ProductRecord
): ProductValues {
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

    allowFractionalQuantity:
      product.allowFractionalQuantity,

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

export default function ProductForm({
  product = null,
  identityKey,
  canManage,
  onSaved,
  onCancel
}: ProductFormProps): React.JSX.Element {
  const { t, i18n } = useTranslation('products')

  const language: PresetLanguage =
    i18n.language.startsWith('en')
      ? 'en'
      : i18n.language.startsWith('ps')
        ? 'ps'
        : 'fa'

  const mutation = useProductMutation()

  const [form, setForm] = useState<ProductValues>(
    () => product ? fromProduct(product) : { ...initialValues }
  )

  const [presetCode, setPresetCode] =
    useState<PresetUnitCode>(DEFAULT_PRESET_UNIT)

  const [categories, setCategories] =
    useState<CatalogCategory[]>([])

  const [brands, setBrands] =
    useState<CatalogBrand[]>([])

  const [categorySearch, setCategorySearch] =
    useState('')

  const [brandSearch, setBrandSearch] =
    useState('')

  const [categoryLabel, setCategoryLabel] =
    useState(product?.category?.name ?? '')

  const [brandLabel, setBrandLabel] =
    useState(product?.brand?.name ?? '')

  const [catalogLoading, setCatalogLoading] =
    useState(true)

  const [catalogError, setCatalogError] =
    useState(false)

  const [revision, setRevision] =
    useState(0)

  const [preview, setPreview] =
    useState<string | null>(null)

  const [previewError, setPreviewError] =
    useState<string | null>(null)

  const [localError, setLocalError] =
    useState<string | null>(null)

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

    setPresetCode(DEFAULT_PRESET_UNIT)

    setCategoryLabel(product?.category?.name ?? '')
    setBrandLabel(product?.brand?.name ?? '')

    setCategorySearch('')
    setBrandSearch('')

    setLocalError(null)
    mutation.clearError()
  }, [
    identityKey,
    product?.id,
    product?.version
  ])

  useEffect(() => {
    let cancelled = false

    setPreview(null)
    setPreviewError(null)

    if (!product && canManage) {
      void invokeProductRpc<string>(
        PRODUCT_METHODS.NEXT_CODE,
        null
      )
        .then((code) => {
          if (!/^PRD-[0-9]{6,36}$/.test(code)) {
            throw new Error('PRODUCT_INVALID_RESPONSE')
          }

          if (!cancelled) {
            setPreview(code)
          }
        })
        .catch((error: unknown) => {
          if (!cancelled) {
            setPreviewError(productErrorKey(error))
          }
        })
    }

    return () => {
      cancelled = true
    }
  }, [
    identityKey,
    product?.id,
    canManage,
    revision
  ])

  useEffect(() => {
    let cancelled = false

    setCatalogLoading(true)
    setCatalogError(false)

    const timer = window.setTimeout(() => {
      void Promise.all([
        catalogApi.categories.list({
          page: 1,
          pageSize: 25,
          status: 'ACTIVE',
          search: categorySearch.trim()
        }),

        catalogApi.brands.list({
          page: 1,
          pageSize: 25,
          status: 'ACTIVE',
          search: brandSearch.trim()
        })
      ])
        .then(([categoryResult, brandResult]) => {
          if (!cancelled) {
            setCategories(categoryResult.items)
            setBrands(brandResult.items)
          }
        })
        .catch(() => {
          if (!cancelled) {
            setCatalogError(true)
          }
        })
        .finally(() => {
          if (!cancelled) {
            setCatalogLoading(false)
          }
        })
    }, 250)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [
    identityKey,
    categorySearch,
    brandSearch,
    revision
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
    mutation.clearError()
  }

  const changeKind = (
    kind: ProductKind
  ): void => {
    const stock = kind === 'STOCK_ITEM'

    setForm((current) => ({
      ...current,
      kind,

      trackInventory: stock,

      trackLots:
        stock && current.trackLots,

      trackSerialNumbers:
        stock && current.trackSerialNumbers,

      requiresExpiryDate:
        stock && current.requiresExpiryDate
    }))

    setLocalError(null)
  }

  const save = async (
    event: FormEvent<HTMLFormElement>
  ): Promise<void> => {
    event.preventDefault()

    if (
      readOnly ||
      mutation.saving ||
      catalogLoading ||
      catalogError ||
      (!product && !preview)
    ) {
      return
    }

    mutation.clearError()
    setLocalError(null)

    const values: ProductValues = {
      ...form,

      name: form.name.trim(),

      description:
        form.description?.trim() || null,

      modelName:
        form.modelName?.trim() || null,

      internalNotes:
        form.internalNotes?.trim() || null
    }

    if (!isProductText(values.name, 2, 160)) {
      setLocalError('simpleForm.invalidName')
      return
    }

    if (
      !isProductMultilineText(values.description, 4000) ||
      !isProductMultilineText(values.internalNotes, 4000)
    ) {
      setLocalError('simpleForm.invalidDescription')
      return
    }

    try {
      if (product) {
        const request = {
          ...values,
          productId: product.id,
          version: product.version
        }

        if (!isUpdateProductRequest(request)) {
          setLocalError('errors.invalidRequest')
          return
        }

        const saved = await mutation.execute(
          () => productsApi.update(request)
        )

        onSaved(saved)
      } else {
        const {
          code,
          baseUnitId,
          allowFractionalQuantity,
          ...fields
        } = values

        void code
        void baseUnitId
        void allowFractionalQuantity

        const request: CreateProductRequest = {
          ...fields,

          presetUnitCode: presetCode,

          defaultLocale:
            language === 'en'
              ? 'en-US'
              : language === 'ps'
                ? 'ps-AF'
                : 'fa-AF'
        }

        if (!isCreateProductRequest(request)) {
          setLocalError('errors.invalidRequest')
          return
        }

        const saved = await mutation.execute(
          () => productsApi.create(request)
        )

        onSaved(saved)
      }
    } catch {
      return
    }
  }

  const selectedUnit = product?.baseUnit
    ? findPresetUnit(product.baseUnit.code)
    : undefined

  const unitName =
    selectedUnit?.names[language] ??
    product?.baseUnit?.name ??
    '—'

  const busy = readOnly || mutation.saving

  return (
    <form
      onSubmit={(event) => void save(event)}
      className="space-y-5 rounded-2xl border border-line bg-surface p-5 sm:p-6"
    >
      <h2 className="text-lg font-bold">
        {t(product ? 'editProduct' : 'newProduct')}
      </h2>

      <fieldset
        disabled={busy}
        className="space-y-5 disabled:opacity-70"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className={labelClass}>
              {t('fields.code')}
            </span>

            <input
              dir="ltr"
              readOnly
              value={product?.code ?? preview ?? ''}
              placeholder={t('simpleForm.loadingCode')}
              className={fieldClass}
            />

            {!product && (
              <span className="mt-1 block text-xs text-content-muted">
                {t('simpleForm.codeHint')}
              </span>
            )}
          </label>

          <label>
            <span className={labelClass}>
              {t('fields.name')} *
            </span>

            <input
              required
              minLength={2}
              maxLength={160}
              value={form.name}
              placeholder={t('simpleForm.nameExample')}
              onChange={(event) =>
                update('name', event.target.value)
              }
              className={fieldClass}
            />
          </label>

          <label>
            <span className={labelClass}>
              {t('fields.category')}
            </span>

            <input
              maxLength={100}
              value={categorySearch}
              placeholder={t('filters.searchPlaceholder')}
              onChange={(event) =>
                setCategorySearch(event.target.value)
              }
              className={`${fieldClass} mb-2`}
            />

            <select
              value={form.categoryId ?? ''}
              disabled={catalogLoading || catalogError}
              onChange={(event) => {
                const id = event.target.value

                setCategoryLabel(
                  categories.find(
                    (item) => item.id === id
                  )?.name ?? ''
                )

                update('categoryId', id || null)
              }}
              className={fieldClass}
            >
              <option value="">
                {t('simpleForm.none')}
              </option>

              {form.categoryId &&
                !categories.some(
                  (item) => item.id === form.categoryId
                ) && (
                  <option value={form.categoryId}>
                    {categoryLabel || form.categoryId}
                  </option>
                )}

              {categories.map((item) => (
                <option
                  key={item.id}
                  value={item.id}
                >
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className={labelClass}>
              {t('fields.brand')}
            </span>

            <input
              maxLength={100}
              value={brandSearch}
              placeholder={t('filters.searchPlaceholder')}
              onChange={(event) =>
                setBrandSearch(event.target.value)
              }
              className={`${fieldClass} mb-2`}
            />

            <select
              value={form.brandId ?? ''}
              disabled={catalogLoading || catalogError}
              onChange={(event) => {
                const id = event.target.value

                setBrandLabel(
                  brands.find(
                    (item) => item.id === id
                  )?.name ?? ''
                )

                update('brandId', id || null)
              }}
              className={fieldClass}
            >
              <option value="">
                {t('simpleForm.none')}
              </option>

              {form.brandId &&
                !brands.some(
                  (item) => item.id === form.brandId
                ) && (
                  <option value={form.brandId}>
                    {brandLabel || form.brandId}
                  </option>
                )}

              {brands.map((item) => (
                <option
                  key={item.id}
                  value={item.id}
                >
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className={labelClass}>
              {t('fields.baseUnit')} *
            </span>

            {product ? (
              <input
                readOnly
                value={unitName}
                className={fieldClass}
              />
            ) : (
              <select
                value={presetCode}
                onChange={(event) => {
                  const unit = findPresetUnit(
                    event.target.value
                  )

                  if (unit) {
                    setPresetCode(unit.code)
                  }
                }}
                className={fieldClass}
              >
                {PRESET_UNIT_GROUPS.map((group) => (
                  <optgroup
                    key={group}
                    label={t(`simpleForm.groups.${group}`)}
                  >
                    {PRESET_UNITS
                      .filter(
                        (unit) => unit.dimension === group
                      )
                      .map((unit) => (
                        <option
                          key={unit.code}
                          value={unit.code}
                        >
                          {unit.names[language]}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            )}

            {product && (
              <span className="mt-1 block text-xs text-content-muted">
                {t('simpleForm.unitLocked')}
              </span>
            )}
          </label>

          <label>
            <span className={labelClass}>
              {t('fields.modelName')}
            </span>

            <input
              maxLength={160}
              value={form.modelName ?? ''}
              placeholder={t('simpleForm.modelExample')}
              onChange={(event) =>
                update(
                  'modelName',
                  event.target.value || null
                )
              }
              className={fieldClass}
            />
          </label>
        </div>

        <label className="block">
          <span className={labelClass}>
            {t('fields.description')}
          </span>

          <textarea
            rows={3}
            maxLength={4000}
            value={form.description ?? ''}
            placeholder={t('simpleForm.descriptionExample')}
            onChange={(event) =>
              update(
                'description',
                event.target.value || null
              )
            }
            className={`${fieldClass} py-3`}
          />
        </label>

        <details className="rounded-xl border border-line p-4">
          <summary className="cursor-pointer text-sm font-semibold">
            {t('simpleForm.advanced')}
          </summary>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {!product && (
              <>
                <label>
                  <span className={labelClass}>
                    {t('fields.kind')}
                  </span>

                  <select
                    value={form.kind}
                    onChange={(event) =>
                      changeKind(
                        event.target.value as ProductKind
                      )
                    }
                    className={fieldClass}
                  >
                    {PRODUCT_KINDS.map((kind) => (
                      <option
                        key={kind}
                        value={kind}
                      >
                        {t(`kinds.${kind}`)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.hasVariants}
                    onChange={(event) =>
                      update(
                        'hasVariants',
                        event.target.checked
                      )
                    }
                  />

                  {t('fields.hasVariants')}
                </label>

                {form.kind === 'STOCK_ITEM' && (
                  <>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={form.trackLots}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,

                            trackLots:
                              event.target.checked,

                            requiresExpiryDate:
                              event.target.checked &&
                              current.requiresExpiryDate
                          }))
                        }
                      />

                      {t('fields.trackLots')}
                    </label>

                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={form.trackSerialNumbers}
                        onChange={(event) =>
                          update(
                            'trackSerialNumbers',
                            event.target.checked
                          )
                        }
                      />

                      {t('fields.trackSerialNumbers')}
                    </label>

                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={form.requiresExpiryDate}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,

                            requiresExpiryDate:
                              event.target.checked,

                            trackLots:
                              event.target.checked ||
                              current.trackLots
                          }))
                        }
                      />

                      {t('fields.requiresExpiryDate')}
                    </label>
                  </>
                )}

                {form.hasVariants && (
                  <p className="text-xs text-content-secondary sm:col-span-2">
                    {t('simpleForm.variantDraft')}
                  </p>
                )}
              </>
            )}

            <label className="sm:col-span-2">
              <span className={labelClass}>
                {t('fields.internalNotes')}
              </span>

              <textarea
                rows={3}
                maxLength={4000}
                placeholder={t('simpleForm.descriptionExample')}
                value={form.internalNotes ?? ''}
                onChange={(event) =>
                  update(
                    'internalNotes',
                    event.target.value || null
                  )
                }
                className={`${fieldClass} py-3`}
              />
            </label>
          </div>
        </details>
      </fieldset>

      {(catalogError || previewError) && (
        <div
          role="alert"
          className="flex items-center gap-2 text-sm text-danger"
        >
          {t(previewError ?? 'errors.unknown')}

          <button
            type="button"
            disabled={mutation.saving}
            onClick={() =>
              setRevision((value) => value + 1)
            }
            className="inline-flex items-center gap-1 underline"
          >
            <RefreshCw size={14} />
            {t('actions.retry')}
          </button>
        </div>
      )}

      {(localError || mutation.error) && (
        <p role="alert" className="text-sm text-danger">
          {t(
            localError ??
            mutation.error ??
            'errors.unknown'
          )}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={
            busy ||
            catalogLoading ||
            catalogError ||
            (!product && !preview)
          }
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white disabled:opacity-50"
        >
          <Save size={17} aria-hidden="true" />

          {t(
            mutation.saving
              ? 'actions.saving'
              : 'actions.save'
          )}
        </button>

        <button
          type="button"
          disabled={mutation.saving}
          onClick={onCancel}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-5 text-sm"
        >
          <X size={17} aria-hidden="true" />

          {t('actions.cancel')}
        </button>
      </div>
    </form>
  )
}