// src/renderer/src/features/products/components/ProductBarcodeManager.tsx

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Barcode, Plus, Save, X } from 'lucide-react'

import { PRODUCT_METHODS } from
  '../../../../../shared/contracts/products'

import type { ProductRecord } from
  '../../../../../shared/contracts/products'

import {
  BARCODE_FORMATS,
  isCreateProductBarcodeRequest,
  isUpdateProductBarcodeRequest
} from '../../../../../shared/contracts/product-variants'

import type {
  ProductBarcodeValues,
  ProductBarcodeRecord,
  ProductBarcodeFormat,
  ProductBarcodeStatus,
  ProductVariantRecord,
  ProductChildListRequest
} from '../../../../../shared/contracts/product-variants'

import {
  productsApi,
  useProductMutation,
  useProductPagedList
} from '../hooks/useProducts'

interface ProductBarcodeManagerProps {
  product: ProductRecord
  identityKey: string
  canManage: boolean
  pageSize?: number
  onChanged?: () => void
}

const fieldClass =
  'min-h-10 w-full rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const initialValues: ProductBarcodeValues = {
  value: '',
  format: 'EAN_13',
  label: null,
  description: null,
  isPrimary: false,
  isInternal: false,
  isSupplierAssigned: false,
  sortOrder: 0
}

export default function ProductBarcodeManager({
  product,
  identityKey,
  canManage,
  pageSize = 25,
  onChanged
}: ProductBarcodeManagerProps): React.JSX.Element {
  const { t } = useTranslation('products')

  const list = useProductPagedList<
    ProductBarcodeRecord,
    ProductChildListRequest
  >(
    PRODUCT_METHODS.BARCODES_LIST,
    { productId: product.id, page: 1, pageSize },
    `${identityKey}:${product.id}:barcodes`
  )

  const mutation = useProductMutation(() => {
    list.refresh()
    onChanged?.()
  })

  const [variants, setVariants] =
    useState<ProductVariantRecord[]>([])
  const [variantsError, setVariantsError] = useState(false)

  const [open, setOpen] = useState(false)
  const [editing, setEditing] =
    useState<ProductBarcodeRecord | null>(null)
  const [targetVariantId, setTargetVariantId] =
    useState<string | null>(null)
  const [form, setForm] =
    useState<ProductBarcodeValues>(initialValues)
  const [localError, setLocalError] =
    useState<string | null>(null)

  const readOnly =
    !canManage ||
    product.isSystemProtected ||
    product.status === 'ARCHIVED'

  useEffect(() => {
    let cancelled = false

    if (!product.hasVariants) {
      setVariants([])
      setVariantsError(false)
      return
    }

    setVariantsError(false)

    void productsApi.variants.list({
      productId: product.id,
      page: 1,
      pageSize: 100
    }).then((result) => {
      if (!cancelled) setVariants(result.items)
    }).catch(() => {
      if (!cancelled) setVariantsError(true)
    })

    return () => {
      cancelled = true
    }
  }, [identityKey, product.id, product.hasVariants])

  const startCreate = (): void => {
    setEditing(null)
    setTargetVariantId(null)
    setForm({ ...initialValues })
    setLocalError(null)
    mutation.clearError()
    setOpen(true)
  }

  const startEdit = (row: ProductBarcodeRecord): void => {
    setEditing(row)
    setTargetVariantId(row.productVariantId)
    setForm({
      value: row.value,
      format: row.format,
      label: row.label,
      description: row.description,
      isPrimary: row.isPrimary,
      isInternal: row.isInternal,
      isSupplierAssigned: row.isSupplierAssigned,
      sortOrder: row.sortOrder
    })
    setLocalError(null)
    mutation.clearError()
    setOpen(true)
  }

  const close = (): void => {
    if (mutation.saving) return
    setOpen(false)
    setEditing(null)
  }

  const set = <K extends keyof ProductBarcodeValues>(
    key: K,
    value: ProductBarcodeValues[K]
  ): void => {
    setForm((current) => ({
      ...current,
      [key]: value
    }))
    setLocalError(null)
  }

  const save = async (
    event: FormEvent<HTMLFormElement>
  ): Promise<void> => {
    event.preventDefault()
    if (readOnly || mutation.saving) return

    const values: ProductBarcodeValues = {
      ...form,
      value: form.value.trim(),
      label: form.label?.trim() || null,
      description: form.description?.trim() || null
    }

    const request = editing
      ? {
          ...values,
          productId: product.id,
          barcodeId: editing.id,
          version: editing.version
        }
      : {
          ...values,
          productId: product.id,
          productVariantId: targetVariantId
        }

    const valid = editing
      ? isUpdateProductBarcodeRequest(request)
      : isCreateProductBarcodeRequest(request)

    if (!valid) {
      setLocalError('messages.invalidBarcode')
      return
    }

    try {
      if (editing) {
        await mutation.execute(() =>
          productsApi.barcodes.update({
            ...values,
            productId: product.id,
            barcodeId: editing.id,
            version: editing.version
          })
        )
      } else {
        await mutation.execute(() =>
          productsApi.barcodes.create({
            ...values,
            productId: product.id,
            productVariantId: targetVariantId
          })
        )
      }

      close()
    } catch {
      // The mutation hook retains the error.
    }
  }

  const changeStatus = async (
    row: ProductBarcodeRecord,
    status: ProductBarcodeStatus
  ): Promise<void> => {
    if (readOnly || mutation.saving) return
    if (!window.confirm(t('messages.confirmation'))) return

    try {
      await mutation.execute(() =>
        productsApi.barcodes.changeStatus({
          productId: product.id,
          barcodeId: row.id,
          version: row.version,
          status
        })
      )
    } catch {
      // The mutation hook retains the error.
    }
  }

  const variantName = (id: string | null): string => {
    if (id === null) return t('sections.general')

    const variant = variants.find((item) => item.id === id)
    return variant?.displayName ??
      variant?.name ??
      variant?.variantKey ??
      id
  }

  return (
    <section className="min-w-0 mb-pro-surface space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Barcode size={21} aria-hidden="true" />
          {t('sections.barcodes')}
        </h2>

        {!readOnly && (
          <button
            type="button"
            onClick={startCreate}
            className="inline-flex min-h-10 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand"
          >
            <Plus size={17} aria-hidden="true" />
            {t('actions.addBarcode')}
          </button>
        )}
      </div>

      {variantsError && (
        <p role="alert" className="text-xs text-danger">
          {t('errors.variantNotFound')}
        </p>
      )}

      {(localError || mutation.error) && (
        <p role="alert" className="text-sm text-danger">
          {t(localError ?? mutation.error ?? 'errors.unknown')}
        </p>
      )}

      {open && (
        <div className="rounded-app-lg border border-line bg-surface p-4">
          <div className="mb-5 flex justify-between gap-3">
            <h3 className="font-bold">
              {t(editing ? 'actions.edit' : 'actions.addBarcode')}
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

          <form onSubmit={(event) => void save(event)} className="min-w-0 mb-pro-surface space-y-2.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                <span className="mb-2 block text-xs font-semibold">
                  {t('fields.barcode')}
                </span>
                <input
                  required
                  maxLength={256}
                  value={form.value}
                  disabled={mutation.saving}
                  onChange={(event) => set('value', event.target.value)}
                  className={fieldClass}
                  dir="ltr"
                />
              </label>

              <label>
                <span className="mb-2 block text-xs font-semibold">
                  {t('fields.barcodeFormat')}
                </span>
                <select
                  value={form.format}
                  disabled={mutation.saving}
                  onChange={(event) =>
                    set('format', event.target.value as ProductBarcodeFormat)
                  }
                  className={fieldClass}
                >
                  {BARCODE_FORMATS.map((format) => (
                    <option key={format} value={format}>
                      {format}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span className="mb-2 block text-xs font-semibold">
                  {t('fields.variantKey')}
                </span>
                <select
                  value={targetVariantId ?? ''}
                  disabled={
                    editing !== null ||
                    mutation.saving ||
                    variantsError
                  }
                  onChange={(event) =>
                    setTargetVariantId(event.target.value || null)
                  }
                  className={fieldClass}
                >
                  <option value="">{t('sections.general')}</option>
                  {targetVariantId &&
                    !variants.some((row) => row.id === targetVariantId) && (
                    <option value={targetVariantId}>
                      {targetVariantId}
                    </option>
                  )}
                  {variants.filter((row) => row.status !== 'ARCHIVED')
                    .map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.displayName ?? row.name ?? row.variantKey}
                      </option>
                    ))}
                </select>
              </label>

              <label>
                <span className="mb-2 block text-xs font-semibold">
                  {t('fields.barcodeLabel')}
                </span>
                <input
                  maxLength={160}
                  value={form.label ?? ''}
                  disabled={mutation.saving}
                  onChange={(event) =>
                    set('label', event.target.value || null)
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

            <div className="grid gap-3 sm:grid-cols-3">
              {([
                ['isPrimary', 'primaryBarcode'],
                ['isInternal', 'internalBarcode'],
                ['isSupplierAssigned', 'supplierBarcode']
              ] as const).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-3 rounded-app-md border border-line p-3 text-sm"
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-brand"
                    checked={form[key]}
                    disabled={mutation.saving}
                    onChange={(event) => set(key, event.target.checked)}
                  />
                  {t(`fields.${label}`)}
                </label>
              ))}
            </div>

            <div className="flex gap-3">
              <button
                type="submit"
                disabled={mutation.saving || variantsError}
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

      <div className="overflow-hidden rounded-app-lg border border-line bg-surface">
        {list.loading ? (
          <p className="p-4 text-sm text-content-secondary">
            {t('table.loading')}
          </p>
        ) : list.error ? (
          <div className="space-y-2 p-4">
            <p role="alert" className="text-sm text-danger">
              {t(list.error)}
            </p>
            <button type="button" onClick={list.refresh}>
              {t('actions.retry')}
            </button>
          </div>
        ) : list.items.length === 0 ? (
          <p className="p-4 text-sm text-content-secondary">
            {t('messages.noBarcodes')}
          </p>
        ) : (
          <div className="divide-y divide-line">
            {list.items.map((row) => (
              <div
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div className="min-w-0">
                  <code dir="ltr" className="block text-sm font-semibold">
                    {row.value}
                  </code>
                  <p className="mt-1 text-xs text-content-secondary">
                    {row.format} · {variantName(row.productVariantId)} ·{' '}
                    {t(`statuses.${row.status}`)}
                    {row.isPrimary && (
                      <> · {t('fields.primaryBarcode')}</>
                    )}
                  </p>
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
                    <button
                      type="button"
                      disabled={mutation.saving}
                      onClick={() => void changeStatus(
                        row,
                        row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
                      )}
                      className="rounded-app-sm border border-line px-3 py-2 text-xs"
                    >
                      {t(`statuses.${
                        row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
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
                )}
              </div>
            ))}
          </div>
        )}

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