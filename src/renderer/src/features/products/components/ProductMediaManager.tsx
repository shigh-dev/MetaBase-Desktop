// src/renderer/src/features/products/components/ProductMediaManager.tsx

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Image as ImageIcon,
  ImagePlus,
  Save,
  X,
  Eye,
  Archive
} from 'lucide-react'

import { PRODUCT_METHODS } from
  '../../../../../shared/contracts/products'

import type { ProductRecord } from
  '../../../../../shared/contracts/products'

import type {
  ProductDetailListRequest,
  ProductMediaRecord,
  ProductMediaReadResult
} from '../../../../../shared/contracts/product-details'

import type {
  ProductVariantRecord
} from '../../../../../shared/contracts/product-variants'

import {
  productsApi,
  useProductMutation,
  useProductPagedList,
  isProductMediaCancelled,
  productErrorKey
} from '../hooks/useProducts'

interface ProductMediaManagerProps {
  product: ProductRecord
  identityKey: string
  canManage: boolean
  pageSize?: number
  onChanged?: () => void
}

const fieldClass =
  'min-h-10 w-full rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

function toDataUrl(
  result: ProductMediaReadResult
): string {
  if (
    result.mimeType !== 'image/png' ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(result.base64)
  ) {
    throw new Error('PRODUCT_MEDIA_INPUT_INVALID')
  }

  return `data:${result.mimeType};base64,${result.base64}`
}

function formatSize(
  bytes: string | null
): string {
  if (!bytes) return '—'

  const count = Number(bytes)
  if (!Number.isFinite(count) || count < 0) return '—'

  if (count < 1024) return `${count} B`
  if (count < 1024 * 1024) {
    return `${(count / 1024).toFixed(1)} KB`
  }
  return `${(count / (1024 * 1024)).toFixed(1)} MB`
}

export default function ProductMediaManager({
  product,
  identityKey,
  canManage,
  pageSize = 12,
  onChanged
}: ProductMediaManagerProps): React.JSX.Element {
  const { t } = useTranslation('products')

  const list = useProductPagedList<
    ProductMediaRecord,
    ProductDetailListRequest
  >(
    PRODUCT_METHODS.MEDIA_LIST,
    { productId: product.id, page: 1, pageSize },
    `${identityKey}:${product.id}:media`
  )

  const mutation = useProductMutation(() => {
    list.refresh()
    onChanged?.()
  })

  const [variants, setVariants] =
    useState<ProductVariantRecord[]>([])
  const [importVariantId, setImportVariantId] =
    useState<string | null>(null)
  const [variantsError, setVariantsError] = useState(false)

  const [previews, setPreviews] =
    useState<Record<string, string>>({})
  const [previewErrors, setPreviewErrors] =
    useState<Record<string, boolean>>({})

  const [editing, setEditing] =
    useState<ProductMediaRecord | null>(null)
  const [caption, setCaption] = useState('')
  const [altText, setAltText] = useState('')
  const [sortOrder, setSortOrder] = useState(0)

  const [original, setOriginal] = useState<string | null>(null)
  const [originalLoading, setOriginalLoading] = useState(false)
  const [originalError, setOriginalError] =
    useState<string | null>(null)
  const [viewedMedia, setViewedMedia] =
    useState<ProductMediaRecord | null>(null)

  const readOnly =
    !canManage ||
    product.isSystemProtected ||
    product.status === 'ARCHIVED'

  // Load available variants for assigning images.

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

  // Load only thumbnails automatically.
  // Original images are requested explicitly on click.

  useEffect(() => {
    let cancelled = false

    setPreviews({})
    setPreviewErrors({})

    const ready = list.items.filter(
      (row) => row.status === 'READY'
    )

    void Promise.all(
      ready.map(async (media) => {
        try {
          const result = await productsApi.media.read({
            productId: product.id,
            mediaAssetId: media.id,
            variantKey: 'THUMBNAIL'
          })

          return {
            id: media.id,
            src: toDataUrl(result),
            failed: false
          }
        } catch {
          return {
            id: media.id,
            src: '',
            failed: true
          }
        }
      })
    ).then((results) => {
      if (cancelled) return

      const nextPreviews: Record<string, string> = {}
      const nextErrors: Record<string, boolean> = {}

      for (const result of results) {
        if (result.failed) {
          nextErrors[result.id] = true
        } else {
          nextPreviews[result.id] = result.src
        }
      }

      setPreviews(nextPreviews)
      setPreviewErrors(nextErrors)
    })

    return () => {
      cancelled = true
    }
  }, [identityKey, product.id, list.items])

  const importImage = async (): Promise<void> => {
    if (readOnly || mutation.saving || variantsError) return

    try {
      await mutation.execute(() =>
        productsApi.media.import({
          productId: product.id,
          productVariantId: importVariantId
        })
      )
    } catch (error) {
      if (isProductMediaCancelled(error)) return
      // Non-cancellation errors remain in the mutation hook.
    }
  }

  const startEdit = (row: ProductMediaRecord): void => {
    if (row.status !== 'READY' || readOnly) return

    setEditing(row)
    setCaption(row.caption ?? '')
    setAltText(row.altText ?? '')
    setSortOrder(row.sortOrder)
    mutation.clearError()
  }

  const closeEdit = (): void => {
    if (mutation.saving) return
    setEditing(null)
  }

  const saveMetadata = async (
    event: FormEvent<HTMLFormElement>
  ): Promise<void> => {
    event.preventDefault()

    if (!editing || readOnly || mutation.saving) return

    try {
      await mutation.execute(() =>
        productsApi.media.update({
          productId: product.id,
          mediaAssetId: editing.id,
          version: editing.version,
          caption: caption.trim() || null,
          altText: altText.trim() || null,
          sortOrder
        })
      )

      closeEdit()
    } catch {
      // The mutation hook owns the error state.
    }
  }

  const archiveImage = async (
    row: ProductMediaRecord
  ): Promise<void> => {
    if (
      readOnly ||
      mutation.saving ||
      row.status !== 'READY'
    ) {
      return
    }

    if (!window.confirm(t('messages.confirmation'))) return

    try {
      await mutation.execute(() =>
        productsApi.media.archive({
          productId: product.id,
          mediaAssetId: row.id,
          version: row.version
        })
      )
    } catch {
      // The mutation hook owns the error state.
    }
  }

  const viewOriginal = async (
    row: ProductMediaRecord
  ): Promise<void> => {
    if (row.status !== 'READY') return

    setViewedMedia(row)
    setOriginal(null)
    setOriginalError(null)
    setOriginalLoading(true)

    try {
      const result = await productsApi.media.read({
        productId: product.id,
        mediaAssetId: row.id,
        variantKey: 'ORIGINAL'
      })

      setOriginal(toDataUrl(result))
    } catch (error) {
      setOriginalError(productErrorKey(error))
    } finally {
      setOriginalLoading(false)
    }
  }

  const closeOriginal = (): void => {
    setViewedMedia(null)
    setOriginal(null)
    setOriginalError(null)
    setOriginalLoading(false)
  }

  const variantName = (id: string | null): string => {
    if (id === null) return t('sections.general')

    const variant = variants.find((row) => row.id === id)

    return variant?.displayName ??
      variant?.name ??
      variant?.variantKey ??
      id
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <ImageIcon size={21} aria-hidden="true" />
            {t('sections.media')}
          </h2>
          <p className="mt-2 text-xs leading-6 text-content-secondary">
            {t('messages.imageOffline')}
          </p>
        </div>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2">
            {product.hasVariants && (
              <select
                value={importVariantId ?? ''}
                disabled={mutation.saving || variantsError}
                onChange={(event) =>
                  setImportVariantId(event.target.value || null)
                }
                aria-label={t('fields.variantKey')}
                className={`${fieldClass} max-w-56`}
              >
                <option value="">{t('sections.general')}</option>
                {variants.filter((row) => row.status !== 'ARCHIVED')
                  .map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.displayName ?? row.name ?? row.variantKey}
                    </option>
                  ))}
              </select>
            )}

            <button
              type="button"
              disabled={mutation.saving || variantsError}
              onClick={() => void importImage()}
              className="inline-flex min-h-10 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-50"
            >
              <ImagePlus size={18} aria-hidden="true" />
              {t('actions.upload')}
            </button>
          </div>
        )}
      </div>

      {mutation.error && (
        <p role="alert" className="text-sm text-danger">
          {t(mutation.error)}
        </p>
      )}

      {variantsError && (
        <p role="alert" className="text-sm text-danger">
          {t('errors.variantNotFound')}
        </p>
      )}

      {editing && (
        <form
          onSubmit={(event) => void saveMetadata(event)}
          className="mb-panel space-y-3 rounded-app-lg border border-line bg-surface p-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-bold">
              {t('actions.edit')}
            </h3>
            <button
              type="button"
              onClick={closeEdit}
              disabled={mutation.saving}
              aria-label={t('actions.close')}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className="mb-2 block text-xs font-semibold">
                {t('fields.caption')}
              </span>
              <input
                value={caption}
                maxLength={500}
                disabled={mutation.saving}
                onChange={(event) => setCaption(event.target.value)}
                className={fieldClass}
              />
            </label>

            <label>
              <span className="mb-2 block text-xs font-semibold">
                {t('fields.altText')}
              </span>
              <input
                value={altText}
                maxLength={500}
                disabled={mutation.saving}
                onChange={(event) => setAltText(event.target.value)}
                className={fieldClass}
              />
            </label>

            <label>
              <span className="mb-2 block text-xs font-semibold">
                {t('fields.imageOrder')}
              </span>
              <input
                type="number"
                step={1}
                min={-100000}
                max={100000}
                value={sortOrder}
                disabled={mutation.saving}
                onChange={(event) =>
                  setSortOrder(Number(event.target.value))
                }
                className={fieldClass}
              />
            </label>
          </div>

          <div className="flex gap-3">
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
              onClick={closeEdit}
              disabled={mutation.saving}
              className="rounded-app-md border border-line px-4 text-sm"
            >
              {t('actions.cancel')}
            </button>
          </div>
        </form>
      )}

      {list.loading ? (
        <p
          role="status"
          className="rounded-app-lg border border-line bg-surface p-5 text-center text-sm text-content-secondary"
        >
          {t('table.loading')}
        </p>
      ) : list.error ? (
        <div className="space-y-3 rounded-app-lg border border-line bg-surface p-4">
          <p role="alert" className="text-sm text-danger">
            {t(list.error)}
          </p>
          <button
            type="button"
            onClick={list.refresh}
            className="rounded-app-sm border border-line px-3 py-2 text-xs"
          >
            {t('actions.retry')}
          </button>
        </div>
      ) : list.items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-app-lg border border-line bg-surface p-10 text-center">
          <ImageIcon
            size={32}
            className="text-content-muted"
            aria-hidden="true"
          />
          <p className="text-sm text-content-secondary">
            {t('messages.noMedia')}
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {list.items.map((row) => (
            <article
              key={row.id}
              className="mb-panel overflow-hidden rounded-app-lg border border-line bg-surface"
            >
              <div className="flex aspect-square items-center justify-center overflow-hidden bg-surface-secondary">
                {previews[row.id] ? (
                  <img
                    src={previews[row.id]}
                    alt={
                      row.altText ??
                      row.caption ??
                      row.displayName ??
                      t('sections.media')
                    }
                    loading="lazy"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 px-3 text-center">
                    <ImageIcon
                      size={30}
                      className="text-content-muted"
                      aria-hidden="true"
                    />
                    <span className="text-xs text-content-muted">
                      {previewErrors[row.id]
                        ? t('errors.mediaMissing')
                        : t(`statuses.${row.status}`)}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-3 p-4">
                <p className="truncate text-sm font-semibold">
                  {row.displayName ??
                    row.originalFileName ??
                    row.id}
                </p>

                <div className="space-y-1 text-xs text-content-secondary">
                  <p>{variantName(row.productVariantId)}</p>
                  <p>{t(`statuses.${row.status}`)}</p>
                  <p>
                    {row.width ?? '—'} × {row.height ?? '—'}
                    {' · '}
                    {formatSize(row.sizeBytes)}
                  </p>
                  <p>
                    {t('fields.imageOrder')}: {row.sortOrder}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {row.status === 'READY' && (
                    <button
                      type="button"
                      onClick={() => void viewOriginal(row)}
                      className="hover:bg-surface-secondary inline-flex items-center gap-1 rounded-app-sm border border-line px-3 py-2 text-xs"
                    >
                      <Eye size={14} aria-hidden="true" />
                      {t('actions.details')}
                    </button>
                  )}

                  {!readOnly && row.status === 'READY' && (
                    <>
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
                        onClick={() => void archiveImage(row)}
                        className="inline-flex items-center gap-1 rounded-app-sm border border-line px-3 py-2 text-xs text-danger"
                      >
                        <Archive size={14} aria-hidden="true" />
                        {t('actions.archive')}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-content-secondary">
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
        </p>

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

      {viewedMedia && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            viewedMedia.displayName ??
            t('sections.media')
          }
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="flex max-h-[95vh] w-full max-w-5xl flex-col overflow-hidden rounded-app-lg bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h3 className="min-w-0 truncate text-sm font-semibold">
                {viewedMedia.displayName ??
                  viewedMedia.originalFileName ??
                  t('sections.media')}
              </h3>

              <button
                type="button"
                onClick={closeOriginal}
                aria-label={t('actions.close')}
                className="rounded-app-sm border border-line p-2"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="flex min-h-48 flex-1 items-center justify-center overflow-auto p-4">
              {originalLoading ? (
                <p className="text-sm text-content-secondary">
                  {t('table.loading')}
                </p>
              ) : originalError ? (
                <p role="alert" className="text-sm text-danger">
                  {t(originalError)}
                </p>
              ) : original ? (
                <img
                  src={original}
                  alt={
                    viewedMedia.altText ??
                    viewedMedia.caption ??
                    viewedMedia.displayName ??
                    t('sections.media')
                  }
                  className="max-h-[75vh] max-w-full object-contain"
                />
              ) : null}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}