// src/renderer/src/features/catalog/components/CategoryManager.tsx

import {
  useEffect,
  useState
} from 'react'
import type {
  FormEvent
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  FolderTree,
  Plus,
  RefreshCw,
  Save,
  X
} from 'lucide-react'

import {
  CATALOG_METHODS
} from '../../../../../shared/contracts/catalog'

import type {
  CatalogCategory,
  CatalogCategoryListRequest,
  CatalogCategoryValues,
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

interface CategoryManagerProps {
  identityKey: string
  pageSize: number
  canManage: boolean
}

const emptyValues: CatalogCategoryValues = {
  code: '',
  name: '',
  slug: null,
  description: null,
  parentCategoryId: null,
  sortOrder: 0,
  isFeatured: false,
  iconKey: null
}

const fieldClass =
  'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const labelClass =
  'mb-2 block text-xs font-semibold text-content-secondary'

export default function CategoryManager({
  identityKey,
  pageSize,
  canManage
}: CategoryManagerProps): React.JSX.Element {
  const { t } = useTranslation('catalog')

  const [searchInput, setSearchInput] =
    useState('')

  const list = useCatalogList<
    CatalogCategory,
    CatalogCategoryListRequest
  >(
    CATALOG_METHODS.CATEGORIES_LIST,
    {
      page: 1,
      pageSize,
      search: '',
      status: 'ACTIVE'
    },
    identityKey
  )

  const mutation = useCatalogMutation(
    list.refresh
  )

  const [editorOpen, setEditorOpen] =
    useState(false)

  const [editing, setEditing] =
    useState<CatalogCategory | null>(null)

  const [form, setForm] =
    useState<CatalogCategoryValues>(emptyValues)

  const [parentSearch, setParentSearch] =
    useState('')

  const [parentOptions, setParentOptions] =
    useState<CatalogCategory[]>([])

  const [parentsLoading, setParentsLoading] =
    useState(false)

  const [parentError, setParentError] =
    useState(false)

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

  useEffect(() => {
    if (!editorOpen) {
      return
    }

    let cancelled = false

    setParentsLoading(true)
    setParentError(false)

    void (async (): Promise<void> => {
      try {
        const result = await catalogApi.categories.list({
          page: 1,
          pageSize: 100,
          search: parentSearch.trim(),
          status: 'ACTIVE'
        })

        if (!cancelled) {
          setParentOptions(result.items)
        }
      } catch {
        if (!cancelled) {
          setParentOptions([])
          setParentError(true)
        }
      } finally {
        if (!cancelled) {
          setParentsLoading(false)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [editorOpen, parentSearch, identityKey])

  const startCreate = (): void => {
    mutation.clearError()
    setSuccess(false)
    setEditing(null)
    setForm({ ...emptyValues })
    setParentSearch('')
    setEditorOpen(true)
  }

  const startEdit = (
    value: CatalogCategory
  ): void => {
    mutation.clearError()
    setSuccess(false)
    setEditing(value)

    setForm({
      code: value.code,
      name: value.name,
      slug: value.slug,
      description: value.description,
      parentCategoryId: value.parentCategoryId,
      sortOrder: value.sortOrder,
      isFeatured: value.isFeatured,
      iconKey: value.iconKey
    })

    setParentSearch('')
    setEditorOpen(true)
  }

  const closeEditor = (): void => {
    if (mutation.saving) {
      return
    }

    setEditorOpen(false)
    setEditing(null)
    mutation.clearError()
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

    const values: CatalogCategoryValues = {
      ...form,
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      slug: form.slug?.trim() || null,
      description: form.description?.trim() || null,
      iconKey: form.iconKey?.trim() || null
    }

    try {
      if (editing) {
        await mutation.execute(() =>
          catalogApi.categories.update({
            ...values,
            id: editing.id,
            version: editing.version
          })
        )
      } else {
        await mutation.execute(() =>
          catalogApi.categories.create(values)
        )
      }

      setSuccess(true)
      setEditorOpen(false)
      setEditing(null)
    } catch {
      // The mutation hook retains the translated error key.
    }
  }

  const changeStatus = async (
    value: CatalogCategory,
    status: CatalogRecordStatus
  ): Promise<void> => {
    if (
      !canManage ||
      mutation.saving ||
      value.isSystemProtected ||
      value.status === 'ARCHIVED'
    ) {
      return
    }

    const confirmation =
      status === 'ACTIVE'
        ? t('confirmActivate')
        : status === 'INACTIVE'
          ? t('confirmDeactivate')
          : t('confirmArchive')

    if (!window.confirm(confirmation)) {
      return
    }

    setSuccess(false)

    try {
      await mutation.execute(() =>
        catalogApi.categories.changeStatus({
          id: value.id,
          version: value.version,
          status
        })
      )

      setSuccess(true)
    } catch {
      // The mutation hook retains the error.
    }
  }

  const canSelectParent = (
    category: CatalogCategory
  ): boolean => {
    if (!editing) {
      return true
    }

    if (category.id === editing.id) {
      return false
    }

    const ownPath = editing.hierarchyPath

    return !(
      ownPath &&
      category.hierarchyPath?.startsWith(
        `${ownPath}/`
      )
    )
  }

  const availableParents =
    parentOptions.filter(canSelectParent)

  const selectedParentPresent =
    form.parentCategoryId === null ||
    availableParents.some(
      (category) =>
        category.id === form.parentCategoryId
    )

  const columns: CatalogTableColumn<CatalogCategory>[] = [
    {
      key: 'name',
      title: t('name'),
      render: (record) => (
        <div
          className="min-w-36"
          style={{
            paddingInlineStart:
              Math.min(record.depth, 8) * 12
          }}
        >
          <p className="font-semibold">
            {record.depth > 0 ? '↳ ' : ''}
            {record.name}
          </p>

          <p className="mt-1 text-xs text-content-muted">
            {record.childCount} {t('childCount')}
          </p>
        </div>
      )
    },
    {
      key: 'code',
      title: t('code'),
      render: (record) => (
        <code
          dir="ltr"
          className="text-xs text-content-secondary"
        >
          {record.code}
        </code>
      )
    },
    {
      key: 'products',
      title: t('productCount'),
      render: (record) => record.productCount
    },
    {
      key: 'status',
      title: t('status'),
      render: (record) => (
        <span className="text-xs font-medium">
          {t(record.status.toLowerCase())}
        </span>
      )
    },
    {
      key: 'actions',
      title: t('actions'),
      render: (record) => (
        <div className="flex flex-wrap gap-2">
          {canManage &&
            !record.isSystemProtected &&
            record.status !== 'ARCHIVED' && (
              <>
                <button
                  type="button"
                  disabled={mutation.saving}
                  onClick={() => startEdit(record)}
                  className="rounded-lg border border-line px-3 py-2 text-xs hover:bg-surface-secondary disabled:opacity-50"
                >
                  {t('edit')}
                </button>

                <button
                  type="button"
                  disabled={mutation.saving}
                  onClick={() =>
                    void changeStatus(
                      record,
                      record.status === 'ACTIVE'
                        ? 'INACTIVE'
                        : 'ACTIVE'
                    )
                  }
                  className="rounded-lg border border-line px-3 py-2 text-xs hover:bg-surface-secondary disabled:opacity-50"
                >
                  {t(
                    record.status === 'ACTIVE'
                      ? 'deactivate'
                      : 'activate'
                  )}
                </button>

                <button
                  type="button"
                  disabled={mutation.saving}
                  onClick={() =>
                    void changeStatus(
                      record,
                      'ARCHIVED'
                    )
                  }
                  className="rounded-lg border border-line px-3 py-2 text-xs text-danger hover:bg-surface-secondary disabled:opacity-50"
                >
                  {t('archive')}
                </button>
              </>
            )}

          {(record.isSystemProtected ||
            record.status === 'ARCHIVED') && (
            <span className="text-xs text-content-muted">
              {record.isSystemProtected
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
            <FolderTree size={21} aria-hidden="true" />
            {t('categories')}
          </h2>

          <p className="mt-2 text-xs leading-6 text-content-secondary">
            {t('categoriesDescription')}
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={startCreate}
            disabled={mutation.saving}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Plus size={17} aria-hidden="true" />
            {t('addCategory')}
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
            editing
              ? t('editCategory')
              : t('addCategory')
          }
          className="rounded-2xl border border-line bg-surface p-5 sm:p-6"
        >
          <div className="mb-5 flex items-center justify-between">
            <h3 className="font-bold">
              {editing
                ? t('editCategory')
                : t('addCategory')}
            </h3>

            <button
              type="button"
              onClick={closeEditor}
              disabled={mutation.saving}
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
                  value={form.slug ?? ''}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      slug: event.target.value || null
                    }))
                  }
                  className={fieldClass}
                  dir="ltr"
                />
              </label>

              <label>
                <span className={labelClass}>
                  {t('iconKey')}
                </span>

                <input
                  maxLength={80}
                  value={form.iconKey ?? ''}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      iconKey: event.target.value || null
                    }))
                  }
                  className={fieldClass}
                />
              </label>

              <label>
                <span className={labelClass}>
                  {t('parentCategory')}
                </span>

                <input
                  value={parentSearch}
                  maxLength={100}
                  placeholder={t('searchPlaceholder')}
                  onChange={(event) =>
                    setParentSearch(event.target.value)
                  }
                  className={`${fieldClass} mb-2`}
                />

                <select
                  value={form.parentCategoryId ?? ''}
                  disabled={parentsLoading || parentError}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      parentCategoryId:
                        event.target.value || null
                    }))
                  }
                  className={fieldClass}
                >
                  <option value="">
                    {t('rootCategory')}
                  </option>

                  {!selectedParentPresent &&
                    form.parentCategoryId && (
                      <option value={form.parentCategoryId}>
                        {form.parentCategoryId}
                      </option>
                    )}

                  {availableParents.map((category) => (
                    <option
                      key={category.id}
                      value={category.id}
                    >
                      {category.name} ({category.code})
                    </option>
                  ))}
                </select>

                {parentError && (
                  <p className="mt-2 text-xs text-danger">
                    {t('loadingError')}
                  </p>
                )}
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

            {mutation.error && (
              <p role="alert" className="text-xs text-danger">
                {t(mutation.error)}
              </p>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={mutation.saving || parentsLoading || parentError}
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
        title={t('categories')}
        items={list.items}
        columns={columns}
        getRowId={(record) => record.id}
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