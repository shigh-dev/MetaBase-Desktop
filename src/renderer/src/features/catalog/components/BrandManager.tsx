// src/renderer/src/features/catalog/components/BrandManager.tsx

import {
  useEffect,
  useState
} from 'react'
import type {
  FormEvent
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  Plus,
  RefreshCw,
  Save,
  Tags,
  X
} from 'lucide-react'

import {
  CATALOG_METHODS
} from '../../../../../shared/contracts/catalog'

import type {
  CatalogBrand,
  CatalogBrandValues,
  CatalogListRequest,
  CatalogListStatus,
  CatalogRecordStatus
} from '../../../../../shared/contracts/catalog'

import {
  catalogApi,
  useCatalogList,
  useCatalogMutation
} from '../hooks/useCatalog'

import CatalogTable from './CatalogTable'
import type {
  CatalogTableColumn
} from './CatalogTable'

interface BrandManagerProps {
  identityKey: string
  pageSize: number
  canManage: boolean
}

const emptyValues: CatalogBrandValues = {
  code: '',
  name: '',
  slug: null,
  description: null,
  manufacturerName: null,
  websiteUrl: null,
  countryCode: null,
  sortOrder: 0,
  isFeatured: false
}

const fieldClass =
  'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const labelClass =
  'mb-2 block text-xs font-semibold text-content-secondary'

export default function BrandManager({
  identityKey,
  pageSize,
  canManage
}: BrandManagerProps): React.JSX.Element {
  const { t } = useTranslation('catalog')

  const [searchInput, setSearchInput] =
    useState('')

  const list = useCatalogList<
    CatalogBrand,
    CatalogListRequest
  >(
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

  const [editorOpen, setEditorOpen] =
    useState(false)

  const [editing, setEditing] =
    useState<CatalogBrand | null>(null)

  const [form, setForm] =
    useState<CatalogBrandValues>(emptyValues)

  const [success, setSuccess] =
    useState(false)

  useEffect(() => {
    list.setQuery((current) =>
      current.pageSize === pageSize
        ? current
        : {
            ...current,
            page: 1,
            pageSize
          }
    )
  }, [pageSize, list.setQuery])

  const startCreate = (): void => {
    mutation.clearError()
    setEditing(null)
    setSuccess(false)
    setForm({ ...emptyValues })
    setEditorOpen(true)
  }

  const startEdit = (
    brand: CatalogBrand
  ): void => {
    mutation.clearError()
    setSuccess(false)
    setEditing(brand)

    setForm({
      code: brand.code,
      name: brand.name,
      slug: brand.slug,
      description: brand.description,
      manufacturerName: brand.manufacturerName,
      websiteUrl: brand.websiteUrl,
      countryCode: brand.countryCode,
      sortOrder: brand.sortOrder,
      isFeatured: brand.isFeatured
    })

    setEditorOpen(true)
  }

  const closeEditor = (): void => {
    if (mutation.saving) {
      return
    }

    mutation.clearError()
    setEditorOpen(false)
    setEditing(null)
  }

  const search = (
    event: FormEvent<HTMLFormElement>
  ): void => {
    event.preventDefault()

    list.setQuery((current) => ({
      ...current,
      page: 1,
      search: searchInput.trim()
    }))
  }

  const save = async (
    event: FormEvent<HTMLFormElement>
  ): Promise<void> => {
    event.preventDefault()

    if (!canManage || mutation.saving) {
      return
    }

    const values: CatalogBrandValues = {
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      slug: form.slug?.trim() || null,
      description: form.description?.trim() || null,
      manufacturerName:
        form.manufacturerName?.trim() || null,
      websiteUrl: form.websiteUrl?.trim() || null,
      countryCode:
        form.countryCode?.trim().toUpperCase() || null,
      sortOrder: form.sortOrder,
      isFeatured: form.isFeatured
    }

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
        await mutation.execute(() =>
          catalogApi.brands.create(values)
        )
      }

      setSuccess(true)
      setEditorOpen(false)
      setEditing(null)
    } catch {
      // Error state is maintained by useCatalogMutation.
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

    if (!window.confirm(message)) {
      return
    }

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
      // Error state is maintained by useCatalogMutation.
    }
  }

  const columns: CatalogTableColumn<CatalogBrand>[] = [
    {
      key: 'name',
      title: t('name'),
      render: (brand) => (
        <div className="min-w-36">
          <p className="font-semibold">
            {brand.name}
          </p>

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
        <code dir="ltr" className="text-xs">
          {brand.code}
        </code>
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
                  className="rounded-lg border border-line px-3 py-2 text-xs hover:bg-surface-secondary disabled:opacity-50"
                >
                  {t('edit')}
                </button>

                <button
                  type="button"
                  disabled={mutation.saving}
                  onClick={() =>
                    void changeStatus(
                      brand,
                      brand.status === 'ACTIVE'
                        ? 'INACTIVE'
                        : 'ACTIVE'
                    )
                  }
                  className="rounded-lg border border-line px-3 py-2 text-xs hover:bg-surface-secondary disabled:opacity-50"
                >
                  {t(
                    brand.status === 'ACTIVE'
                      ? 'deactivate'
                      : 'activate'
                  )}
                </button>

                <button
                  type="button"
                  disabled={mutation.saving}
                  onClick={() =>
                    void changeStatus(
                      brand,
                      'ARCHIVED'
                    )
                  }
                  className="rounded-lg border border-line px-3 py-2 text-xs text-danger hover:bg-surface-secondary disabled:opacity-50"
                >
                  {t('archive')}
                </button>
              </>
            )}

          {(brand.isSystemProtected ||
            brand.status === 'ARCHIVED') && (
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
    <div className="space-y-5">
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
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Plus size={17} aria-hidden="true" />
            {t('addBrand')}
          </button>
        )}
      </div>

      <form
        onSubmit={search}
        className="flex flex-wrap items-end gap-3"
      >
        <label className="min-w-44 flex-1">
          <span className={labelClass}>
            {t('search')}
          </span>

          <input
            value={searchInput}
            maxLength={100}
            placeholder={t('searchPlaceholder')}
            onChange={(event) =>
              setSearchInput(event.target.value)
            }
            className={fieldClass}
          />
        </label>

        <label className="min-w-36">
          <span className={labelClass}>
            {t('status')}
          </span>

          <select
            value={list.query.status ?? 'ALL'}
            onChange={(event) => {
              const status =
                event.target.value as CatalogListStatus

              list.setQuery((current) => ({
                ...current,
                page: 1,
                status
              }))
            }}
            className={fieldClass}
          >
            <option value="ALL">
              {t('allStatuses')}
            </option>
            <option value="ACTIVE">
              {t('active')}
            </option>
            <option value="INACTIVE">
              {t('inactive')}
            </option>
            <option value="ARCHIVED">
              {t('archived')}
            </option>
          </select>
        </label>

        <button
          type="submit"
          className="min-h-11 rounded-xl border border-line px-5 text-sm font-medium hover:bg-surface-secondary"
        >
          {t('search')}
        </button>

        <button
          type="button"
          title={t('refresh')}
          aria-label={t('refresh')}
          onClick={list.refresh}
          className="flex size-11 items-center justify-center rounded-xl border border-line hover:bg-surface-secondary"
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
          aria-label={
            editing ? t('editBrand') : t('addBrand')
          }
          className="rounded-2xl border border-line bg-surface p-5 sm:p-6"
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
              className="rounded-lg p-2 hover:bg-surface-secondary"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <form
            onSubmit={(event) => void save(event)}
            className="space-y-5"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <label>
                <span className={labelClass}>
                  {t('code')}
                </span>

                <input
                  required
                  minLength={2}
                  maxLength={40}
                  pattern="[A-Z][A-Z0-9_-]{1,39}"
                  value={form.code}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      code: event.target.value.toUpperCase()
                    }))
                  }
                  className={fieldClass}
                />
              </label>

              <label>
                <span className={labelClass}>
                  {t('name')}
                </span>

                <input
                  required
                  minLength={2}
                  maxLength={160}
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
                <span className={labelClass}>
                  {t('slug')}
                </span>

                <input
                  maxLength={100}
                  dir="ltr"
                  value={form.slug ?? ''}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      slug: event.target.value || null
                    }))
                  }
                  className={fieldClass}
                />
              </label>

              <label>
                <span className={labelClass}>
                  {t('manufacturerName')}
                </span>

                <input
                  maxLength={160}
                  value={form.manufacturerName ?? ''}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      manufacturerName:
                        event.target.value || null
                    }))
                  }
                  className={fieldClass}
                />
              </label>

              <label>
                <span className={labelClass}>
                  {t('websiteUrl')}
                </span>

                <input
                  type="url"
                  maxLength={500}
                  dir="ltr"
                  placeholder="https://"
                  value={form.websiteUrl ?? ''}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      websiteUrl:
                        event.target.value || null
                    }))
                  }
                  className={fieldClass}
                />
              </label>

              <label>
                <span className={labelClass}>
                  {t('countryCode')}
                </span>

                <input
                  maxLength={2}
                  pattern="[A-Z]{2}"
                  dir="ltr"
                  value={form.countryCode ?? ''}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      countryCode:
                        event.target.value.toUpperCase() ||
                        null
                    }))
                  }
                  className={fieldClass}
                />
              </label>

              <label>
                <span className={labelClass}>
                  {t('sortOrder')}
                </span>

                <input
                  type="number"
                  min={-100000}
                  max={100000}
                  step={1}
                  value={form.sortOrder}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      sortOrder: Number(event.target.value)
                    }))
                  }
                  className={fieldClass}
                />
              </label>
            </div>

            <label className="block">
              <span className={labelClass}>
                {t('description')}
              </span>

              <textarea
                rows={3}
                maxLength={4000}
                value={form.description ?? ''}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    description:
                      event.target.value || null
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

            {mutation.error && (
              <p role="alert" className="text-xs text-danger">
                {t(mutation.error)}
              </p>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={mutation.saving}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white disabled:opacity-50"
              >
                <Save size={17} aria-hidden="true" />
                {t(mutation.saving ? 'saving' : 'save')}
              </button>

              <button
                type="button"
                disabled={mutation.saving}
                onClick={closeEditor}
                className="min-h-11 rounded-xl border border-line px-5 text-sm font-medium"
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
          list.setQuery((current) => ({
            ...current,
            page
          }))
        }
        onRetry={list.refresh}
      />
    </div>
  )
}