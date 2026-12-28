import { UiTable, UiTableHead, UiTh, UiTd, UiCellText } from '../../../components/ui/UiTable'
// src/renderer/src/features/products/components/ProductUnitManager.tsx

import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Ruler, Save, X } from 'lucide-react'

import { PRODUCT_METHODS } from
  '../../../../../shared/contracts/products'

import type { ProductRecord } from
  '../../../../../shared/contracts/products'

import type {
  ProductDetailListRequest,
  ProductUnitRecord,
  ProductUnitValues,
  ProductUnitStatus
} from '../../../../../shared/contracts/product-details'

import {
  isCreateProductUnitRequest,
  isUpdateProductUnitRequest
} from '../../../../../shared/contracts/product-details'

import type {
  CatalogUnit
} from '../../../../../shared/contracts/catalog'

import type {
  ProductVariantRecord
} from '../../../../../shared/contracts/product-variants'

import { catalogApi } from '../../catalog/hooks/useCatalog'

import {
  productsApi,
  useProductMutation,
  useProductPagedList
} from '../hooks/useProducts'

interface ProductUnitManagerProps {
  product: ProductRecord
  identityKey: string
  canManage: boolean
  pageSize?: number
  onChanged?: () => void
}

const fieldClass =
  'min-h-10 w-full rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

function initialValues(product: ProductRecord): ProductUnitValues {
  return {
    productId: product.id,
    productVariantId: null,
    unitId: '',
    unitOwnerKey: '',
    code: null,
    displayName: null,
    shortName: null,
    description: null,

    isBaseUnit: false,
    isStockUnit: false,
    isSalesUnit: product.isSellable,
    isPurchaseUnit: product.isPurchasable,

    isDefaultSalesUnit: false,
    isDefaultPurchaseUnit: false,
    isDefaultStockUnit: false,

    allowFractionalQuantity: false,
    quantityScale: 6,

    quantityStepScaled: null,
    minimumSaleQuantityScaled: null,
    maximumSaleQuantityScaled: null,
    minimumPurchaseQuantityScaled: null,
    maximumPurchaseQuantityScaled: null,

    packagingLabel: null,
    packagingCode: null,
    unitsPerPackageNumerator: null,
    unitsPerPackageDenominator: null,
    sortOrder: 0
  }
}

function fromRecord(row: ProductUnitRecord): ProductUnitValues {
  return {
    productId: row.productId,
    productVariantId: row.productVariantId,
    unitId: row.unitId,
    unitOwnerKey: row.unitOwnerKey,
    code: row.code,
    displayName: row.displayName,
    shortName: row.shortName,
    description: row.description,

    isBaseUnit: row.isBaseUnit,
    isStockUnit: row.isStockUnit,
    isSalesUnit: row.isSalesUnit,
    isPurchaseUnit: row.isPurchaseUnit,

    isDefaultSalesUnit: row.isDefaultSalesUnit,
    isDefaultPurchaseUnit: row.isDefaultPurchaseUnit,
    isDefaultStockUnit: row.isDefaultStockUnit,

    allowFractionalQuantity: row.allowFractionalQuantity,
    quantityScale: row.quantityScale,

    quantityStepScaled: row.quantityStepScaled,
    minimumSaleQuantityScaled: row.minimumSaleQuantityScaled,
    maximumSaleQuantityScaled: row.maximumSaleQuantityScaled,
    minimumPurchaseQuantityScaled: row.minimumPurchaseQuantityScaled,
    maximumPurchaseQuantityScaled: row.maximumPurchaseQuantityScaled,

    packagingLabel: row.packagingLabel,
    packagingCode: row.packagingCode,
    unitsPerPackageNumerator: row.unitsPerPackageNumerator,
    unitsPerPackageDenominator: row.unitsPerPackageDenominator,
    sortOrder: row.sortOrder
  }
}

const scaledFields = [
  'quantityStepScaled',
  'minimumSaleQuantityScaled',
  'maximumSaleQuantityScaled',
  'minimumPurchaseQuantityScaled',
  'maximumPurchaseQuantityScaled',
  'unitsPerPackageNumerator',
  'unitsPerPackageDenominator'
] as const

const flags = [
  ['isBaseUnit', 'baseUnit'],
  ['isStockUnit', 'stockUnit'],
  ['isSalesUnit', 'salesUnit'],
  ['isPurchaseUnit', 'purchaseUnit'],
  ['isDefaultSalesUnit', 'defaultSalesUnit'],
  ['isDefaultPurchaseUnit', 'defaultPurchaseUnit'],
  ['isDefaultStockUnit', 'defaultStockUnit'],
  ['allowFractionalQuantity', 'allowFractionalQuantity']
] as const

export default function ProductUnitManager({
  product,
  identityKey,
  canManage,
  pageSize = 25,
  onChanged
}: ProductUnitManagerProps): React.JSX.Element {
  const { t } = useTranslation('products')

  const list = useProductPagedList<
    ProductUnitRecord,
    ProductDetailListRequest
  >(
    PRODUCT_METHODS.UNITS_LIST,
    {
      productId: product.id,
      page: 1,
      pageSize
    },
    `${identityKey}:${product.id}:product-units`
  )

  const mutation = useProductMutation(() => {
    list.refresh()
    onChanged?.()
  })

  const [units, setUnits] = useState<CatalogUnit[]>([])

  const [variants, setVariants] = useState<ProductVariantRecord[]>([])
  const variantsById=useMemo(()=>{const map=new Map<string,ProductVariantRecord>();for(const row of variants)if(!map.has(row.id))map.set(row.id,row);return map},[variants])
  const [search, setSearch] = useState('')
  const [referencesLoading, setReferencesLoading] = useState(true)
  const [referencesError, setReferencesError] = useState(false)

  const [open, setOpen] = useState(false)
  const [editing, setEditing] =
    useState<ProductUnitRecord | null>(null)
  const [form, setForm] =
    useState<ProductUnitValues>(() => initialValues(product))
  const [localError, setLocalError] = useState<string | null>(null)

  const readOnly =
    !canManage ||
    product.isSystemProtected ||
    product.status === 'ARCHIVED'

  useEffect(() => {
    let cancelled = false

    setReferencesLoading(true)
    setReferencesError(false)

    void Promise.all([
      catalogApi.units.list({
        page: 1,
        pageSize: 100,
        status: 'ACTIVE',
        search: search.trim()
      }),
      product.hasVariants
        ? productsApi.variants.list({
            productId: product.id,
            page: 1,
            pageSize: 100
          })
        : Promise.resolve({
            items: [] as ProductVariantRecord[]
          })
    ]).then(([unitResult, variantResult]) => {
      if (cancelled) return
      setUnits(unitResult.items.filter(row => !row.hidden))
      setVariants(variantResult.items)
    }).catch(() => {
      if (!cancelled) setReferencesError(true)
    }).finally(() => {
      if (!cancelled) setReferencesLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [identityKey, product.id, product.hasVariants, search])

  const set = <K extends keyof ProductUnitValues>(
    key: K,
    value: ProductUnitValues[K]
  ): void => {
    setForm((current) => ({
      ...current,
      [key]: value
    }))
    setLocalError(null)
  }

  const startCreate = (): void => {
    setEditing(null)
    setForm(initialValues(product))
    setLocalError(null)
    mutation.clearError()
    setOpen(true)
  }

  const startEdit = (row: ProductUnitRecord): void => {
    setEditing(row)
    setForm(fromRecord(row))
    setLocalError(null)
    mutation.clearError()
    setOpen(true)
  }

  const close = (): void => {
    if (mutation.saving) return
    setEditing(null)
    setOpen(false)
  }

  const selectedUnitKey =
    form.unitId && form.unitOwnerKey
      ? `${form.unitOwnerKey}:${form.unitId}`
      : ''

  const changeUnit = (key: string): void => {
    const unit = units.find(
      (row) => `${row.ownerKey}:${row.id}` === key
    )

    if (!unit) {
      setForm((current) => ({
        ...current,
        unitId: '',
        unitOwnerKey: '',
        isBaseUnit: false
      }))
      return
    }

    const base =
      form.productVariantId === null &&
      product.baseUnitId === unit.id

    setForm((current) => ({
      ...current,
      unitId: unit.id,
      unitOwnerKey: unit.ownerKey,
      quantityScale: Math.min(
        current.quantityScale,
        unit.quantityScale
      ),
      allowFractionalQuantity: base
        ? product.allowFractionalQuantity
        : current.allowFractionalQuantity &&
          unit.allowsFractionalQuantity,
      isBaseUnit: base,
      isStockUnit: base && product.trackInventory,
      isDefaultStockUnit: base && product.trackInventory,
      isSalesUnit: product.isSellable,
      isPurchaseUnit: product.isPurchasable,
      isDefaultSalesUnit: base && product.isSellable,
      isDefaultPurchaseUnit: base && product.isPurchasable
    }))
  }

  const normalize = (): ProductUnitValues => ({
    ...form,
    code: form.code?.trim() || null,
    displayName: form.displayName?.trim() || null,
    shortName: form.shortName?.trim() || null,
    description: form.description?.trim() || null,
    packagingLabel: form.packagingLabel?.trim() || null,
    packagingCode: form.packagingCode?.trim() || null
  })

  const save = async (
    event: FormEvent<HTMLFormElement>
  ): Promise<void> => {
    event.preventDefault()
    if (readOnly || mutation.saving) return

    const values = normalize()
    const request = editing
      ? {
          ...values,
          productUnitId: editing.id,
          version: editing.version
        }
      : values

    const valid = editing
      ? isUpdateProductUnitRequest(request)
      : isCreateProductUnitRequest(request)

    if (!valid) {
      setLocalError('errors.invalidRequest')
      return
    }

    try {
      if (editing) {
        await mutation.execute(() =>
          productsApi.units.update({
            ...values,
            productUnitId: editing.id,
            version: editing.version
          })
        )
      } else {
        await mutation.execute(() =>
          productsApi.units.create(values)
        )
      }
      close()
    } catch {
      // Backend errors are retained in the mutation hook.
    }
  }

  const changeStatus = async (
    row: ProductUnitRecord,
    status: ProductUnitStatus
  ): Promise<void> => {
    if (readOnly || mutation.saving) return
    if (!window.confirm(t('messages.confirmation'))) return

    try {
      await mutation.execute(() =>
        productsApi.units.changeStatus({
          productId: product.id,
          productUnitId: row.id,
          version: row.version,
          status
        })
      )
    } catch {
      // Backend errors are retained in the mutation hook.
    }
  }

  const variantLabel = (id: string | null): string => {
    if (id === null) return t('sections.general')
    const variant = variantsById.get(id)
    return variant?.displayName ??
      variant?.name ??
      variant?.variantKey ??
      id
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Ruler size={21} aria-hidden="true" />
          {t('sections.units')}
        </h2>

        {!readOnly && (
          <button
            type="button"
            onClick={startCreate}
            className="inline-flex min-h-10 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand"
          >
            <Plus size={17} aria-hidden="true" />
            {t('actions.addUnit')}
          </button>
        )}
      </div>

      {referencesError && (
        <p role="alert" className="text-sm text-danger">
          {t('errors.unitInvalid')}
        </p>
      )}

      {(localError || mutation.error) && (
        <p role="alert" className="text-sm text-danger">
          {t(localError ?? mutation.error ?? 'errors.unknown')}
        </p>
      )}

      {open && (
        <div className="space-y-3 rounded-app-lg border border-line bg-surface p-4">
          <div className="flex justify-between">
            <h3 className="font-bold">
              {t(editing ? 'actions.edit' : 'actions.addUnit')}
            </h3>
            <button
              type="button"
              onClick={close}
              disabled={mutation.saving}
              aria-label={t('actions.close')}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={(event) => void save(event)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label>
                <span className="mb-2 block text-xs font-semibold">
                  {t('fields.unit')}
                </span>
                <input
                  value={search}
                  maxLength={100}
                  disabled={editing !== null || mutation.saving}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t('filters.searchPlaceholder')}
                  className={`${fieldClass} mb-2`}
                />
                <select
                  required
                  value={selectedUnitKey}
                  disabled={
                    editing !== null ||
                    referencesLoading ||
                    referencesError ||
                    mutation.saving
                  }
                  onChange={(event) => changeUnit(event.target.value)}
                  className={fieldClass}
                >
                  <option value="">—</option>
                  {selectedUnitKey &&
                    !units.some(
                      (unit) =>
                        `${unit.ownerKey}:${unit.id}` === selectedUnitKey
                    ) && (
                    <option value={selectedUnitKey}>
                      {editing?.unitName ?? selectedUnitKey}
                    </option>
                  )}
                  {units.map((unit) => (
                    <option
                      key={`${unit.ownerKey}:${unit.id}`}
                      value={`${unit.ownerKey}:${unit.id}`}
                    >
                      {unit.name} ({unit.code})
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span className="mb-2 block text-xs font-semibold">
                  {t('fields.variantKey')}
                </span>
                <select
                  value={form.productVariantId ?? ''}
                  disabled={editing !== null || mutation.saving}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      productVariantId: event.target.value || null,
                      isBaseUnit: false,
                      isDefaultStockUnit: false
                    }))
                  }
                  className={fieldClass}
                >
                  <option value="">{t('sections.general')}</option>
                  {variants.filter((row) => row.status !== 'ARCHIVED')
                    .map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.displayName ?? row.name ?? row.variantKey}
                      </option>
                    ))}
                </select>
              </label>

              {([
                ['code', 'code', 40],
                ['displayName', 'displayName', 160],
                ['shortName', 'shortName', 40],
                ['packagingLabel', 'packagingLabel', 160],
                ['packagingCode', 'packagingCode', 80]
              ] as const).map(([key, label, max]) => (
                <label key={key}>
                  <span className="mb-2 block text-xs font-semibold">
                    {t(`fields.${label}`, {
                      defaultValue: label
                    })}
                  </span>
                  <input
                    value={form[key] ?? ''}
                    maxLength={max}
                    disabled={mutation.saving}
                    onChange={(event) =>
                      set(key, event.target.value || null)
                    }
                    className={fieldClass}
                  />
                </label>
              ))}

              <label>
                <span className="mb-2 block text-xs font-semibold">
                  {t('fields.quantityScale')}
                </span>
                <input
                  required
                  type="number"
                  min={0}
                  max={12}
                  step={1}
                  value={form.quantityScale}
                  disabled={mutation.saving}
                  onChange={(event) =>
                    set('quantityScale', Number(event.target.value))
                  }
                  className={fieldClass}
                />
              </label>

              <label>
                <span className="mb-2 block text-xs font-semibold">
                  {t('fields.sortOrder')}
                </span>
                <input
                  type="number"
                  min={-100000}
                  max={100000}
                  step={1}
                  value={form.sortOrder}
                  disabled={mutation.saving}
                  onChange={(event) =>
                    set('sortOrder', Number(event.target.value))
                  }
                  className={fieldClass}
                />
              </label>
            </div>

            <label className="block">
              <span className="mb-2 block text-xs font-semibold">
                {t('fields.description')}
              </span>
              <textarea
                rows={2}
                maxLength={1000}
                value={form.description ?? ''}
                disabled={mutation.saving}
                onChange={(event) =>
                  set('description', event.target.value || null)
                }
                className={`${fieldClass} py-3`}
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {flags.map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-3 rounded-app-md border border-line p-3 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={form[key]}
                    disabled={
                      mutation.saving ||
                      (
                        key === 'isBaseUnit' &&
                        form.productVariantId !== null
                      )
                    }
                    onChange={(event) => {
                      const checked = event.target.checked

                      setForm((current) => ({
                        ...current,
                        [key]: checked,
                        ...(key === 'isSalesUnit' && !checked
                          ? { isDefaultSalesUnit: false }
                          : {}),
                        ...(key === 'isPurchaseUnit' && !checked
                          ? { isDefaultPurchaseUnit: false }
                          : {}),
                        ...(key === 'isStockUnit' && !checked
                          ? { isDefaultStockUnit: false }
                          : {})
                      }))
                    }}
                    className="size-4 accent-brand"
                  />
                  {t(`fields.${label}`)}
                </label>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {scaledFields.map((key) => {
                const labelMap: Record<
                  typeof scaledFields[number],
                  string
                > = {
                  quantityStepScaled: 'quantityStep',
                  minimumSaleQuantityScaled: 'minimumSaleQuantity',
                  maximumSaleQuantityScaled: 'maximumSaleQuantity',
                  minimumPurchaseQuantityScaled: 'minimumPurchaseQuantity',
                  maximumPurchaseQuantityScaled: 'maximumPurchaseQuantity',
                  unitsPerPackageNumerator: 'numerator',
                  unitsPerPackageDenominator: 'denominator'
                }

                return (
                  <label key={key}>
                    <span className="mb-2 block text-xs font-semibold">
                      {t(`fields.${labelMap[key]}`)}
                    </span>
                    <input
                      value={form[key] ?? ''}
                      maxLength={30}
                      inputMode="numeric"
                      pattern="[0-9]+"
                      disabled={mutation.saving}
                      onChange={(event) =>
                        set(key, event.target.value || null)
                      }
                      className={fieldClass}
                      dir="ltr"
                      placeholder="123456"
                    />
                  </label>
                )
              })}
            </div>

            <p className="text-xs leading-6 text-content-secondary">
              {t('fields.quantityScale')} — BigInt scaled integer.
            </p>

            <div className="flex gap-3">
              <button
                type="submit"
                disabled={
                  mutation.saving ||
                  referencesLoading ||
                  referencesError
                }
                className="inline-flex min-h-10 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-50"
              >
                <Save size={17} aria-hidden="true" />
                {t(mutation.saving ? 'actions.saving' : 'actions.save')}
              </button>
              <button
                type="button"
                onClick={close}
                disabled={mutation.saving}
                className="rounded-app-md border border-line px-4 text-sm"
              >
                {t('actions.cancel')}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="divide-y divide-line overflow-hidden rounded-app-lg border border-line bg-surface">
        {list.loading ? (
          <p className="p-4 text-sm text-content-secondary">
            {t('table.loading')}
          </p>
        ) : list.error ? (
          <div className="space-y-2 p-4">
            <p role="alert" className="text-danger">{t(list.error)}</p>
            <button type="button" onClick={list.refresh}>
              {t('actions.retry')}
            </button>
          </div>
        ) : list.items.length === 0 ? (
          <p className="p-4 text-sm text-content-secondary">
            {t('messages.noUnits')}
          </p>
        ) : (<UiTable density="compact" label={t('sections.units')}><UiTableHead><tr><UiTh>{t('fields.unitName')}</UiTh><UiTh>{t('sections.variants')}</UiTh><UiTh>{t('fields.status')}</UiTh><UiTh>{t('fields.baseUnit')}</UiTh><UiTh>{t('table.actions')}</UiTh></tr></UiTableHead><tbody>{list.items.map(row=><tr key={row.id}><UiTd><UiCellText value={row.displayName??row.unitName}/>{row.unitSymbol&&<bdi className="text-xs text-content-secondary">{row.unitSymbol}</bdi>}</UiTd><UiTd>{variantLabel(row.productVariantId)}</UiTd><UiTd>{t(`statuses.${row.status}`)}</UiTd><UiTd><div className="flex flex-wrap gap-1 text-xs">{row.isBaseUnit&&<span>{t('fields.baseUnit')}</span>}{row.isDefaultSalesUnit&&<span>{t('fields.defaultSalesUnit')}</span>}{row.isDefaultPurchaseUnit&&<span>{t('fields.defaultPurchaseUnit')}</span>}{row.isDefaultStockUnit&&<span>{t('fields.defaultStockUnit')}</span>}</div></UiTd><UiTd>{!readOnly && row.status !== 'ARCHIVED' && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={mutation.saving}
                  onClick={() => startEdit(row)}
                  className="rounded-app-sm border border-line px-3 py-2 text-xs"
                >
                  {t('actions.edit')}
                </button>
                <button
                  type="button"
                  disabled={mutation.saving}
                  onClick={() => void changeStatus(
                    row,
                    row.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'
                  )}
                  className="rounded-app-sm border border-line px-3 py-2 text-xs"
                >
                  {t(`statuses.${
                    row.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'
                  }`)}
                </button>
                <button
                  type="button"
                  disabled={mutation.saving}
                  onClick={() => void changeStatus(row, 'ARCHIVED')}
                  className="rounded-app-sm border border-line px-3 py-2 text-xs text-danger"
                >
                  {t('actions.archive')}
                </button>
              </div>
            )}</UiTd></tr>)}</tbody></UiTable>)}

        <div className="flex justify-end gap-2 border-t border-line p-3">
          <button
            type="button"
            disabled={list.loading || list.query.page <= 1}
            onClick={() =>
              list.setQuery((q) => ({ ...q, page: q.page - 1 }))
            }
            className="rounded-app-sm border border-line px-3 py-2 text-xs disabled:opacity-40"
          >
            {t('table.previous')}
          </button>
          <button
            type="button"
            disabled={
              list.loading ||
              list.query.page * list.query.pageSize >= list.total
            }
            onClick={() =>
              list.setQuery((q) => ({ ...q, page: q.page + 1 }))
            }
            className="rounded-app-sm border border-line px-3 py-2 text-xs disabled:opacity-40"
          >
            {t('table.next')}
          </button>
        </div>
      </div>
    </section>
  )
}