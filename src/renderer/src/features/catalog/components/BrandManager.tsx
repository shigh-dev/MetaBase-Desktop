// src/renderer/src/features/catalog/components/BrandManager.tsx

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, RefreshCw, Save, Tags, X } from 'lucide-react'

import {
  CATALOG_METHODS,
  catalogBrandValidationError
} from '../../../../../shared/contracts/catalog'

import type {
  CatalogBrand,
  CatalogBrandCreateRequest,
  CatalogListRequest,
  CatalogListStatus,
  CatalogRecordStatus
} from '../../../../../shared/contracts/catalog'

import {
  catalogApi,
  useCatalogList,
  useCatalogMutation,
  useCatalogCodePreview
} from '../hooks/useCatalog'

import CatalogTable from './CatalogTable'
import type { CatalogTableColumn } from './CatalogTable'

interface BrandManagerProps {
  identityKey: string
  pageSize: number
  canManage: boolean
}

const emptyValues: CatalogBrandCreateRequest = {
  name: '',
  description: null,
  manufacturerName: null,
  isFeatured: false
}

const fieldClass =
  'min-h-9 w-full rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const labelClass =
  'mb-2 block text-xs font-semibold text-content-secondary'

const actionClass =
  'rounded-app-sm border border-line px-3 py-2 text-xs hover:bg-surface-secondary disabled:opacity-50'

export default function BrandManager({
  identityKey,
  pageSize,
  canManage
}: BrandManagerProps): React.JSX.Element {
  const { t } = useTranslation('catalog')

  const [searchInput, setSearchInput] = useState('')

  const list = useCatalogList<CatalogBrand, CatalogListRequest>(
    CATALOG_METHODS.BRANDS_LIST,
    {
      page: 1,
      pageSize,
      search: '',
      status: 'ACTIVE'
    },
    identityKey
  )

  const mutation = useCatalogMutation(list.refresh)

  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<CatalogBrand | null>(null)
  const [form, setForm] = useState<CatalogBrandCreateRequest>(emptyValues)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const preview = useCatalogCodePreview(
    'brands',
    editorOpen && !editing && canManage,
    identityKey
  )

  useEffect(() => {
    list.setQuery((current) =>
      current.pageSize === pageSize
        ? current
        : { ...current, page: 1, pageSize }
    )
  }, [pageSize, list.setQuery])

  const startCreate = (): void => {
    mutation.clearError()
    setValidationError(null)
    setEditing(null)
    setSuccess(false)
    setForm({ ...emptyValues })
    setEditorOpen(true)
  }

  const startEdit = (brand: CatalogBrand): void => {
    mutation.clearError()
    setValidationError(null)
    setSuccess(false)
    setEditing(brand)

    setForm({
      name: brand.name,
      description: brand.description,
      manufacturerName: brand.manufacturerName,
      isFeatured: brand.isFeatured
    })

    setEditorOpen(true)
  }

  const closeEditor = (): void => {
    if (mutation.saving) return

    mutation.clearError()
    setValidationError(null)
    setEditorOpen(false)
    setEditing(null)
  }

  const search = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()

    list.setQuery((current) => ({
      ...current,
      page: 1,
      search: searchInput.trim()
    }))
  }

  const save = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()

    if (!canManage || mutation.saving) return
    if (!editing && !preview.code) return

    const values: CatalogBrandCreateRequest = {
      name: form.name.trim(),
      description: form.description?.trim() || null,
      manufacturerName: form.manufacturerName?.trim() || null,
      isFeatured: form.isFeatured
    }

    const problem = catalogBrandValidationError(values)

    setValidationError(problem)

    if (problem) return

    try {
      if (editing) {
        await mutation.execute(() =>
          catalogApi.brands.update({
            ...values,
            id: editing.id,
            version: editing.version
          })
        )
      } else {
        await mutation.execute(() => catalogApi.brands.create(values))
      }

      setSuccess(true)
      setEditorOpen(false)
      setEditing(null)
    } catch {
      return
    }
  }

  const changeStatus = async (
    brand: CatalogBrand,
    status: CatalogRecordStatus
  ): Promise<void> => {
    if (
      !canManage ||
      mutation.saving ||
      brand.isSystemProtected ||
      brand.status === 'ARCHIVED'
    ) {
      return
    }

    const message =
      status === 'ACTIVE'
        ? t('confirmActivate')
        : status === 'INACTIVE'
          ? t('confirmDeactivate')
          : t('confirmArchive')

    if (!window.confirm(message)) return

    setSuccess(false)

    try {
      await mutation.execute(() =>
        catalogApi.brands.changeStatus({
          id: brand.id,
          version: brand.version,
          status
        })
      )

      setSuccess(true)
    } catch {
      return
    }
  }

  const columns: CatalogTableColumn<CatalogBrand>[] = [
    {
      key: 'name',
      title: t('name'),
      render: (brand) => (
        <div className="min-w-28">
          <p className="font-semibold">{brand.name}</p>
          {brand.manufacturerName && (
            <p className="mt-1 text-xs text-content-muted">
              {brand.manufacturerName}
            </p>
          )}
        </div>
      )
    },
    {
      key: 'code',
      title: t('code'),
      render: (brand) => (
        <code dir="ltr" className="text-xs">{brand.code}</code>
      )
    },
    {
      key: 'products',
      title: t('productCount'),
      render: (brand) => brand.productCount
    },
    {
      key: 'status',
      title: t('status'),
      render: (brand) => (
        <span className="text-xs font-medium">
          {t(brand.status.toLowerCase())}
        </span>
      )
    },
    {
      key: 'actions',
      title: t('actions'),
      render: (brand) => (
        <div className="flex flex-wrap gap-2">
          {canManage &&
            !brand.isSystemProtected &&
            brand.status !== 'ARCHIVED' && (
              <>
                <button
                  type="button"
                  disabled={mutation.saving}
                  onClick={() => startEdit(brand)}
                  className={actionClass}
                >
                  {t('edit')}
                </button>

                <button
                  type="button"
                  disabled={mutation.saving}
                  onClick={() =>
                    void changeStatus(
                      brand,
                      brand.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
                    )
                  }
                  className={actionClass}
                >
                  {t(brand.status === 'ACTIVE' ? 'deactivate' : 'activate')}
                </button>

                <button
                  type="button"
                  disabled={mutation.saving}
                  onClick={() => void changeStatus(brand, 'ARCHIVED')}
                  className={`${actionClass} text-danger`}
                >
                  {t('archive')}
                </button>
              </>
            )}

          {(brand.isSystemProtected || brand.status === 'ARCHIVED') && (
            <span className="text-xs text-content-muted">
              {brand.isSystemProtected
                ? t('isSystemProtected')
                : t('archivedCannotEdit')}
            </span>
          )}
        </div>
      )
    }
  ]

  return (
    <div className="mb-pro-surface space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Tags size={21} aria-hidden="true" />
            {t('brands')}
          </h2>
          <p className="mt-2 text-xs leading-6 text-content-secondary">
            {t('brandsDescription')}
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            disabled={mutation.saving}
            onClick={startCreate}
            className="inline-flex min-h-9 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-50"
          >
            <Plus size={17} aria-hidden="true" />
            {t('addBrand')}
          </button>
        )}
      </div>

      <form onSubmit={search} className="flex flex-wrap items-end gap-3">
        <label className="min-w-44 flex-1">
          <span className={labelClass}>{t('search')}</span>
          <input
            value={searchInput}
            maxLength={100}
            placeholder={t('searchPlaceholder')}
            onChange={(event) => setSearchInput(event.target.value)}
            className={fieldClass}
          />
        </label>

        <label className="min-w-28">
          <span className={labelClass}>{t('status')}</span>
          <select
            value={list.query.status ?? 'ALL'}
            onChange={(event) => {
              const status = event.target.value as CatalogListStatus

              list.setQuery((current) => ({
                ...current,
                page: 1,
                status
              }))
            }}
            className={fieldClass}
          >
            <option value="ALL">{t('allStatuses')}</option>
            <option value="ACTIVE">{t('active')}</option>
            <option value="INACTIVE">{t('inactive')}</option>
            <option value="ARCHIVED">{t('archived')}</option>
          </select>
        </label>

        <button
          type="submit"
          className="min-h-9 rounded-app-md border border-line px-4 text-sm font-medium hover:bg-surface-secondary"
        >
          {t('search')}
        </button>

        <button
          type="button"
          title={t('refresh')}
          aria-label={t('refresh')}
          onClick={list.refresh}
          className="flex size-11 items-center justify-center rounded-app-md border border-line hover:bg-surface-secondary"
        >
          <RefreshCw size={17} aria-hidden="true" />
        </button>
      </form>

      {success && (
        <p role="status" className="text-sm text-content">
          {t('saved')}
        </p>
      )}

      {mutation.error && (
        <p role="alert" className="text-sm text-danger">
          {t(mutation.error)}
        </p>
      )}

      {editorOpen && (
        <section
          aria-label={editing ? t('editBrand') : t('addBrand')}
          className="mb-panel rounded-app-lg border border-line bg-surface p-4 sm:p-4"
        >
          <div className="mb-5 flex items-center justify-between">
            <h3 className="font-bold">
              {editing ? t('editBrand') : t('addBrand')}
            </h3>
            <button
              type="button"
              disabled={mutation.saving}
              onClick={closeEditor}
              aria-label={t('close')}
              className="rounded-app-sm p-2 hover:bg-surface-secondary"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <form
            onSubmit={(event) => void save(event)}
            className="mb-pro-surface space-y-2.5"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label>
                  <span className={labelClass}>{t('automaticCode')}</span>
                  <input
                    readOnly
                    dir="ltr"
                    value={editing?.code ?? preview.code ?? ''}
                    placeholder={t('loadingCode')}
                    className={`${fieldClass} cursor-default`}
                  />
                </label>

                {!editing && preview.error && (
                  <div role="alert" className="mt-2 text-xs text-danger">
                    {t(preview.error)}{' '}
                    <button
                      type="button"
                      onClick={preview.retry}
                      className="underline"
                    >
                      {t('retry')}
                    </button>
                  </div>
                )}

                {!editing && (
                  <p className="mt-2 text-xs text-content-muted">
                    {t('automaticCodeHint')}
                  </p>
                )}
              </div>

              <label>
                <span className={labelClass}>{t('name')} *</span>
                <input
                  required
                  minLength={2}
                  maxLength={160}
                  placeholder={t('brandNamePlaceholder')}
                  value={form.name}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      name: event.target.value
                    }))
                  }
                  className={fieldClass}
                />
              </label>

              <label>
                <span className={labelClass}>{t('manufacturerName')}</span>
                <input
                  maxLength={160}
                  placeholder={t('manufacturerPlaceholder')}
                  value={form.manufacturerName ?? ''}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      manufacturerName: event.target.value || null
                    }))
                  }
                  className={fieldClass}
                />
              </label>
            </div>

            <label className="block">
              <span className={labelClass}>{t('description')}</span>
              <textarea
                rows={3}
                maxLength={4000}
                placeholder={t('descriptionPlaceholder')}
                value={form.description ?? ''}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    description: event.target.value || null
                  }))
                }
                className={`${fieldClass} py-3`}
              />
            </label>

            <label className="flex items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={form.isFeatured}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    isFeatured: event.target.checked
                  }))
                }
                className="size-4 accent-brand"
              />
              {t('featured')}
            </label>

            {validationError && (
              <p role="alert" className="text-xs text-danger">
                {t(validationError)}
              </p>
            )}

            {mutation.error && (
              <p role="alert" className="text-xs text-danger">
                {t(mutation.error)}
              </p>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={mutation.saving || (!editing && !preview.code)}
                className="inline-flex min-h-9 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-50"
              >
                <Save size={17} aria-hidden="true" />
                {t(mutation.saving ? 'saving' : 'save')}
              </button>

              <button
                type="button"
                disabled={mutation.saving}
                onClick={closeEditor}
                className="min-h-9 rounded-app-md border border-line px-4 text-sm font-medium"
              >
                {t('cancel')}
              </button>
            </div>
          </form>
        </section>
      )}

      <CatalogTable
        title={t('brands')}
        items={list.items}
        columns={columns}
        getRowId={(brand) => brand.id}
        loading={list.loading}
        error={list.error}
        page={list.query.page}
        pageSize={list.query.pageSize}
        total={list.total}
        onPageChange={(page) =>
          list.setQuery((current) => ({ ...current, page }))
        }
        onRetry={list.refresh}
      />
    </div>
  )
}