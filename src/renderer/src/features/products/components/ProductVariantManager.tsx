// src/renderer/src/features/products/components/ProductVariantManager.tsx

import { useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Layers, Plus, Save, X } from 'lucide-react'

import {
  PRODUCT_METHODS
} from '../../../../../shared/contracts/products'

import type {
  ProductRecord
} from '../../../../../shared/contracts/products'

import type {
  ProductVariantRecord,
  ProductVariantValues,
  ProductVariantStatus,
  ProductChildListRequest
} from '../../../../../shared/contracts/product-variants'

import {
  isCreateProductVariantRequest,
  isUpdateProductVariantRequest
} from '../../../../../shared/contracts/product-variants'

import {
  productsApi,
  useProductMutation,
  useProductPagedList
} from '../hooks/useProducts'

export interface ProductVariantManagerProps {
  product: ProductRecord
  identityKey: string
  canManage: boolean
  pageSize?: number
  onChanged?: () => void
}

const fieldClass =
  'min-h-10 w-full rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const labelClass =
  'mb-2 block text-xs font-semibold text-content-secondary'

function emptyVariant(product: ProductRecord): ProductVariantValues {
  return {
    variantKey: '',
    sku: null,
    name: null,
    displayName: null,
    description: null,
    isDefault: false,
    isSellable: product.isSellable,
    isPurchasable: product.isPurchasable,
    isReturnable: product.isReturnable,
    attributeSignature: null,
    optionSummary: null,
    manufacturerPartNumber: null,
    modelNumber: null,
    countryOfOriginCode: null,
    weightGrams: null,
    lengthMm: null,
    widthMm: null,
    heightMm: null,
    sortOrder: 0
  }
}

function valuesFromRecord(
  row: ProductVariantRecord
): ProductVariantValues {
  return {
    variantKey: row.variantKey,
    sku: row.sku,
    name: row.name,
    displayName: row.displayName,
    description: row.description,
    isDefault: row.isDefault,
    isSellable: row.isSellable,
    isPurchasable: row.isPurchasable,
    isReturnable: row.isReturnable,
    attributeSignature: row.attributeSignature,
    optionSummary: row.optionSummary,
    manufacturerPartNumber: row.manufacturerPartNumber,
    modelNumber: row.modelNumber,
    countryOfOriginCode: row.countryOfOriginCode,
    weightGrams: row.weightGrams,
    lengthMm: row.lengthMm,
    widthMm: row.widthMm,
    heightMm: row.heightMm,
    sortOrder: row.sortOrder
  }
}

function nextStatuses(
  status: ProductVariantStatus
): readonly ProductVariantStatus[] {
  switch (status) {
    case 'DRAFT':
      return ['ACTIVE', 'ARCHIVED']
    case 'ACTIVE':
      return ['SUSPENDED', 'DISCONTINUED']
    case 'SUSPENDED':
      return ['ACTIVE', 'DISCONTINUED']
    case 'DISCONTINUED':
      return ['ACTIVE', 'ARCHIVED']
    case 'ARCHIVED':
      return []
  }
}

export default function ProductVariantManager({
  product,
  identityKey,
  canManage,
  pageSize = 25,
  onChanged
}: ProductVariantManagerProps): React.JSX.Element {
  const { t } = useTranslation('products')

  const list = useProductPagedList<
    ProductVariantRecord,
    ProductChildListRequest
  >(
    PRODUCT_METHODS.VARIANTS_LIST,
    {
      productId: product.id,
      page: 1,
      pageSize
    },
    `${identityKey}:${product.id}:variants`
  )

  const notify = (): void => {
    list.refresh()
    onChanged?.()
  }

  const mutation = useProductMutation(notify)

  const [editing, setEditing] =
    useState<ProductVariantRecord | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [form, setForm] =
    useState<ProductVariantValues>(() => emptyVariant(product))
  const [localError, setLocalError] = useState<string | null>(null)

  const readOnly =
    !canManage ||
    product.isSystemProtected ||
    product.status === 'ARCHIVED'

  const startCreate = (): void => {
    mutation.clearError()
    setLocalError(null)
    setEditing(null)
    setForm(emptyVariant(product))
    setEditorOpen(true)
  }

  const startEdit = (row: ProductVariantRecord): void => {
    mutation.clearError()
    setLocalError(null)
    setEditing(row)
    setForm(valuesFromRecord(row))
    setEditorOpen(true)
  }

  const closeEditor = (): void => {
    if (mutation.saving) return
    setEditorOpen(false)
    setEditing(null)
    mutation.clearError()
  }

  const set = <K extends keyof ProductVariantValues>(
    key: K,
    value: ProductVariantValues[K]
  ): void => {
    setForm((current) => ({ ...current, [key]: value }))
    setLocalError(null)
  }

  const nullable = (value: string): string | null =>
    value.trim() || null

  const normalizedValues = (): ProductVariantValues => ({
    ...form,
    variantKey: form.variantKey.trim().toUpperCase(),
    sku: nullable(form.sku ?? '')?.toUpperCase() ?? null,
    name: nullable(form.name ?? ''),
    displayName: nullable(form.displayName ?? ''),
    description: nullable(form.description ?? ''),
    attributeSignature: nullable(form.attributeSignature ?? ''),
    optionSummary: nullable(form.optionSummary ?? ''),
    manufacturerPartNumber:
      nullable(form.manufacturerPartNumber ?? ''),
    modelNumber: nullable(form.modelNumber ?? ''),
    countryOfOriginCode:
      nullable(form.countryOfOriginCode ?? '')?.toUpperCase() ?? null
  })

  const save = async (
    event: FormEvent<HTMLFormElement>
  ): Promise<void> => {
    event.preventDefault()
    if (readOnly || mutation.saving || !product.hasVariants) return

    const values = normalizedValues()
    const request = editing
      ? {
          ...values,
          productId: product.id,
          variantId: editing.id,
          version: editing.version
        }
      : {
          ...values,
          productId: product.id
        }

    const valid = editing
      ? isUpdateProductVariantRequest(request)
      : isCreateProductVariantRequest(request)

    if (!valid) {
      setLocalError('errors.invalidRequest')
      return
    }

    try {
      if (editing) {
        await mutation.execute(() =>
          productsApi.variants.update({
            ...values,
            productId: product.id,
            variantId: editing.id,
            version: editing.version
          })
        )
      } else {
        await mutation.execute(() =>
          productsApi.variants.create({
            ...values,
            productId: product.id
          })
        )
      }
      closeEditor()
    } catch {
      // Error state is managed by the hook.
    }
  }

  const changeStatus = async (
    row: ProductVariantRecord,
    status: ProductVariantStatus
  ): Promise<void> => {
    if (readOnly || mutation.saving) return
    if (!window.confirm(t('messages.confirmation'))) return

    try {
      await mutation.execute(() =>
        productsApi.variants.changeStatus({
          productId: product.id,
          variantId: row.id,
          version: row.version,
          status
        })
      )
    } catch {
      // Error state is managed by the hook.
    }
  }

  const textInput = (
    key: keyof Pick<
      ProductVariantValues,
      | 'sku'
      | 'name'
      | 'displayName'
      | 'attributeSignature'
      | 'optionSummary'
      | 'manufacturerPartNumber'
      | 'modelNumber'
      | 'countryOfOriginCode'
      | 'weightGrams'
    >,
    limit: number
  ): React.JSX.Element => (
    <label key={key}>
      <span className={labelClass}>{t(`fields.${key}`)}</span>
      <input
        value={form[key] ?? ''}
        maxLength={limit}
        disabled={mutation.saving || editing?.status === 'ARCHIVED'}
        onChange={(event) =>
          set(key, nullable(event.target.value))
        }
        className={fieldClass}
        dir={
          key === 'sku' ||
          key === 'weightGrams' ||
          key === 'countryOfOriginCode'
            ? 'ltr'
            : undefined
        }
      />
    </label>
  )

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Layers size={20} aria-hidden="true" />
            {t('sections.variants')}
          </h2>
          <p className="mt-2 text-xs text-content-secondary">
            {t('fields.hasVariants')}
          </p>
        </div>

        {!readOnly && product.hasVariants && (
          <button
            type="button"
            onClick={startCreate}
            className="inline-flex min-h-10 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand"
          >
            <Plus size={17} aria-hidden="true" />
            {t('actions.addVariant')}
          </button>
        )}
      </div>

      {!product.hasVariants && (
        <p className="rounded-app-md border border-line bg-surface p-4 text-sm text-content-secondary">
          {t('errors.variantsNotAllowed')}
        </p>
      )}

      {(localError || mutation.error) && (
        <p role="alert" className="text-sm text-danger">
          {t(localError ?? mutation.error ?? 'errors.unknown')}
        </p>
      )}

      {editorOpen && (
        <div className="rounded-app-lg border border-line bg-surface p-4">
          <div className="mb-3 flex justify-between gap-3">
            <h3 className="font-bold">
              {t(editing ? 'actions.edit' : 'actions.addVariant')}
            </h3>
            <button
              type="button"
              onClick={closeEditor}
              disabled={mutation.saving}
              aria-label={t('actions.close')}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={(event) => void save(event)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label>
                <span className={labelClass}>
                  {t('fields.variantKey')}
                </span>
                <input
                  required
                  minLength={2}
                  maxLength={40}
                  pattern="[A-Z][A-Z0-9_-]{1,39}"
                  value={form.variantKey}
                  disabled={
                    mutation.saving ||
                    (editing !== null && editing.status !== 'DRAFT')
                  }
                  onChange={(event) =>
                    set('variantKey', event.target.value.toUpperCase())
                  }
                  className={fieldClass}
                  dir="ltr"
                />
              </label>

              {textInput('sku', 40)}
              {textInput('name', 160)}
              {textInput('displayName', 200)}
              {textInput('attributeSignature', 500)}
              {textInput('optionSummary', 500)}
              {textInput('manufacturerPartNumber', 120)}
              {textInput('modelNumber', 120)}
              {textInput('countryOfOriginCode', 2)}
              {textInput('weightGrams', 30)}

              {(['lengthMm', 'widthMm', 'heightMm'] as const).map(
                (field) => (
                  <label key={field}>
                    <span className={labelClass}>
                      {t(`fields.${field}`)}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={1000000000}
                      step={1}
                      value={form[field] ?? ''}
                      disabled={mutation.saving}
                      onChange={(event) =>
                        set(
                          field,
                          event.target.value === ''
                            ? null
                            : Number(event.target.value)
                        )
                      }
                      className={fieldClass}
                    />
                  </label>
                )
              )}

              <label>
                <span className={labelClass}>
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
              <span className={labelClass}>
                {t('fields.description')}
              </span>
              <textarea
                rows={3}
                maxLength={4000}
                value={form.description ?? ''}
                disabled={mutation.saving}
                onChange={(event) =>
                  set('description', nullable(event.target.value))
                }
                className={`${fieldClass} py-3`}
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              {([
                ['isDefault', 'defaultVariant'],
                ['isSellable', 'isSellable'],
                ['isPurchasable', 'isPurchasable'],
                ['isReturnable', 'isReturnable']
              ] as const).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-3 rounded-app-md border border-line p-3 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={form[key]}
                    disabled={mutation.saving}
                    onChange={(event) => set(key, event.target.checked)}
                    className="size-4 accent-brand"
                  />
                  {t(`fields.${label}`)}
                </label>
              ))}
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={mutation.saving}
                className="inline-flex min-h-10 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-50"
              >
                <Save size={17} aria-hidden="true" />
                {t(mutation.saving ? 'actions.saving' : 'actions.save')}
              </button>
              <button
                type="button"
                disabled={mutation.saving}
                onClick={closeEditor}
                className="min-h-10 rounded-app-md border border-line px-4 text-sm"
              >
                {t('actions.cancel')}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="overflow-hidden rounded-app-lg border border-line bg-surface">
        {list.loading ? (
          <p className="p-4 text-sm text-content-secondary">
            {t('table.loading')}
          </p>
        ) : list.error ? (
          <div className="space-y-3 p-4">
            <p role="alert" className="text-sm text-danger">
              {t(list.error)}
            </p>
            <button type="button" onClick={list.refresh}>
              {t('actions.retry')}
            </button>
          </div>
        ) : list.items.length === 0 ? (
          <p className="p-4 text-sm text-content-secondary">
            {t('messages.noVariants')}
          </p>
        ) : (
          <div className="divide-y divide-line">
            {list.items.map((row) => (
              <div
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div className="min-w-0">
                  <p className="font-semibold">
                    {row.displayName ?? row.name ?? row.variantKey}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-3 text-xs text-content-secondary">
                    <code dir="ltr">{row.variantKey}</code>
                    {row.sku && <code dir="ltr">{row.sku}</code>}
                    <span>{t(`statuses.${row.status}`)}</span>
                    {row.isDefault && (
                      <span>{t('fields.defaultVariant')}</span>
                    )}
                  </div>
                </div>

                {!readOnly && row.status !== 'ARCHIVED' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={mutation.saving}
                      onClick={() => startEdit(row)}
                      className="rounded-app-sm border border-line px-3 py-2 text-xs"
                    >
                      {t('actions.edit')}
                    </button>
                    {nextStatuses(row.status).map((status) => (
                      <button
                        type="button"
                        key={status}
                        disabled={mutation.saving}
                        onClick={() => void changeStatus(row, status)}
                        className="rounded-app-sm border border-line px-3 py-2 text-xs"
                      >
                        {t(`statuses.${status}`)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
          <span className="text-xs text-content-secondary">
            {t('table.showing', {
              from: list.total
                ? (list.query.page - 1) * list.query.pageSize + 1
                : 0,
              to: Math.min(
                list.total,
                list.query.page * list.query.pageSize
              ),
              total: list.total
            })}
          </span>
          <div className="flex gap-2">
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
      </div>
    </section>
  )
}