// src/renderer/src/features/catalog/components/UnitManager.tsx

import {
  useEffect,
  useState
} from 'react'

import type { FormEvent } from 'react'

import { useTranslation } from 'react-i18next'

import {
  Plus,
  RefreshCw,
  Ruler,
  Save,
  X
} from 'lucide-react'

import {
  CATALOG_METHODS
} from '../../../../../shared/contracts/catalog'

import type {
  CatalogListStatus,
  CatalogRecordStatus,
  CatalogUnit,
  CatalogUnitDimension,
  CatalogUnitListRequest,
  CatalogUnitSystem,
  CatalogUnitValues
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

interface UnitManagerProps {
  identityKey: string
  pageSize: number
  canManage: boolean
}

const dimensions: readonly CatalogUnitDimension[] = [
  'COUNT',
  'MASS',
  'LENGTH',
  'AREA',
  'VOLUME',
  'TIME',
  'OTHER'
]

const systems: readonly CatalogUnitSystem[] = [
  'METRIC',
  'IMPERIAL',
  'CUSTOM'
]

const emptyValues: CatalogUnitValues = {
  code: '',
  name: '',
  pluralName: null,
  shortName: null,
  symbol: null,
  description: null,
  dimension: 'COUNT',
  system: 'CUSTOM',
  allowsFractionalQuantity: false,
  quantityScale: 6,
  sortOrder: 0
}

const fieldClass =
  'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const labelClass =
  'mb-2 block text-xs font-semibold text-content-secondary'

export default function UnitManager({
  identityKey,
  pageSize,
  canManage
}: UnitManagerProps): React.JSX.Element {
  const { t } = useTranslation('catalog')

  const [searchInput, setSearchInput] =
    useState('')

  const list = useCatalogList<
    CatalogUnit,
    CatalogUnitListRequest
  >(
    CATALOG_METHODS.UNITS_LIST,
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
    useState<CatalogUnit | null>(null)

  const [form, setForm] =
    useState<CatalogUnitValues>(emptyValues)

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
    setSuccess(false)
    setEditing(null)
    setForm({ ...emptyValues })
    setEditorOpen(true)
  }

  const startEdit = (
    unit: CatalogUnit
  ): void => {
    if (unit.isReadOnly) {
      return
    }

    mutation.clearError()
    setSuccess(false)
    setEditing(unit)

    setForm({
      code: unit.code,
      name: unit.name,
      pluralName: unit.pluralName,
      shortName: unit.shortName,
      symbol: unit.symbol,
      description: unit.description,
      dimension: unit.dimension,
      system: unit.system,
      allowsFractionalQuantity:
        unit.allowsFractionalQuantity,
      quantityScale: unit.quantityScale,
      sortOrder: unit.sortOrder
    })

    setEditorOpen(true)
  }

  const closeEditor = (): void => {
    if (mutation.saving) {
      return
    }

    mutation.clearError()
    setEditing(null)
    setEditorOpen(false)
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

    const values: CatalogUnitValues = {
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      pluralName: form.pluralName?.trim() || null,
      shortName: form.shortName?.trim() || null,
      symbol: form.symbol?.trim() || null,
      description: form.description?.trim() || null,
      dimension: form.dimension,
      system: form.system,
      allowsFractionalQuantity:
        form.allowsFractionalQuantity,
      quantityScale: form.quantityScale,
      sortOrder: form.sortOrder
    }

    try {
      if (editing) {
        await mutation.execute(() =>
          catalogApi.units.update({
            ...values,
            id: editing.id,
            version: editing.version
          })
        )
      } else {
        await mutation.execute(() =>
          catalogApi.units.create(values)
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
    unit: CatalogUnit,
    status: CatalogRecordStatus
  ): Promise<void> => {
    if (
      !canManage ||
      mutation.saving ||
      unit.isReadOnly ||
      unit.status === 'ARCHIVED'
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
        catalogApi.units.changeStatus({
          id: unit.id,
          version: unit.version,
          status
        })
      )

      setSuccess(true)
    } catch {
      // Error state is maintained by useCatalogMutation.
    }
  }

  const columns: CatalogTableColumn<CatalogUnit>[] = [
    {
      key: 'name',
      title: t('name'),
      render: (unit) => (
        <div className="min-w-36">
          <p className="font-semibold">
            {unit.name}
          </p>

          <p className="mt-1 text-xs text-content-muted">
            {unit.symbol ||
              unit.shortName ||
              unit.code}
          </p>
        </div>
      )
    },
    {
      key: 'code',
      title: t('code'),
      render: (unit) => (
        <code dir="ltr" className="text-xs">
          {unit.code}
        </code>
      )
    },
    {
      key: 'dimension',
      title: t('dimension'),
      render: (unit) =>
        t(unit.dimension.toLowerCase())
    },
    {
      key: 'system',
      title: t('unitSystem'),
      render: (unit) =>
        t(unit.system.toLowerCase())
    },
    {
      key: 'status',
      title: t('status'),
      render: (unit) => (
        <div className="space-y-1">
          <p className="text-xs">
            {t(unit.status.toLowerCase())}
          </p>

          {unit.isReadOnly && (
            <p className="text-[11px] text-content-muted">
              {t('readOnly')}
            </p>
          )}
        </div>
      )
    },
    {
      key: 'actions',
      title: t('actions'),
      render: (unit) => (
        <div className="flex flex-wrap gap-2">
          {canManage &&
            !unit.isReadOnly &&
            unit.status !== 'ARCHIVED' && (
              <>
                <button
                  type="button"
                  disabled={mutation.saving}
                  onClick={() => startEdit(unit)}
                  className="rounded-lg border border-line px-3 py-2 text-xs hover:bg-surface-secondary disabled:opacity-50"
                >
                  {t('edit')}
                </button>

                <button
                  type="button"
                  disabled={mutation.saving}
                  onClick={() =>
                    void changeStatus(
                      unit,
                      unit.status === 'ACTIVE'
                        ? 'INACTIVE'
                        : 'ACTIVE'
                    )
                  }
                  className="rounded-lg border border-line px-3 py-2 text-xs hover:bg-surface-secondary disabled:opacity-50"
                >
                  {t(
                    unit.status === 'ACTIVE'
                      ? 'deactivate'
                      : 'activate'
                  )}
                </button>

                <button
                  type="button"
                  disabled={mutation.saving}
                  onClick={() =>
                    void changeStatus(
                      unit,
                      'ARCHIVED'
                    )
                  }
                  className="rounded-lg border border-line px-3 py-2 text-xs text-danger hover:bg-surface-secondary disabled:opacity-50"
                >
                  {t('archive')}
                </button>
              </>
            )}

          {unit.isReadOnly && (
            <span className="text-xs text-content-muted">
              {t('readOnly')}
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
            <Ruler size={21} aria-hidden="true" />
            {t('units')}
          </h2>

          <p className="mt-2 text-xs leading-6 text-content-secondary">
            {t('unitsDescription')}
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
            {t('addUnit')}
          </button>
        )}
      </div>

      <p className="text-xs leading-6 text-content-secondary">
        {t('globalUnitInfo')}
      </p>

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
            onChange={(event) =>
              list.setQuery((current) => ({
                ...current,
                page: 1,
                status:
                  event.target.value as CatalogListStatus
              }))
            }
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

        <label className="min-w-36">
          <span className={labelClass}>
            {t('dimension')}
          </span>

          <select
            value={list.query.dimension ?? ''}
            onChange={(event) => {
              const value = event.target.value

              list.setQuery((current) => {
                const next = {
                  ...current,
                  page: 1
                }

                if (value) {
                  next.dimension =
                    value as CatalogUnitDimension
                } else {
                  delete next.dimension
                }

                return next
              })
            }}
            className={fieldClass}
          >
            <option value="">
              {t('allDimensions')}
            </option>

            {dimensions.map((dimension) => (
              <option
                key={dimension}
                value={dimension}
              >
                {t(dimension.toLowerCase())}
              </option>
            ))}
          </select>
        </label>

        <label className="min-w-36">
          <span className={labelClass}>
            {t('unitSystem')}
          </span>

          <select
            value={list.query.system ?? ''}
            onChange={(event) => {
              const value = event.target.value

              list.setQuery((current) => {
                const next = {
                  ...current,
                  page: 1
                }

                if (value) {
                  next.system =
                    value as CatalogUnitSystem
                } else {
                  delete next.system
                }

                return next
              })
            }}
            className={fieldClass}
          >
            <option value="">
              {t('allSystems')}
            </option>

            {systems.map((system) => (
              <option
                key={system}
                value={system}
              >
                {t(system.toLowerCase())}
              </option>
            ))}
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
          onClick={list.refresh}
          title={t('refresh')}
          aria-label={t('refresh')}
          className="flex size-11 items-center justify-center rounded-xl border border-line hover:bg-surface-secondary"
        >
          <RefreshCw
            size={17}
            aria-hidden="true"
          />
        </button>
      </form>

      {success && (
        <p
          role="status"
          className="text-sm text-content"
        >
          {t('saved')}
        </p>
      )}

      {mutation.error && (
        <p
          role="alert"
          className="text-sm text-danger"
        >
          {t(mutation.error)}
        </p>
      )}

      {editorOpen && (
        <section
          aria-label={
            editing ? t('editUnit') : t('addUnit')
          }
          className="rounded-2xl border border-line bg-surface p-5 sm:p-6"
        >
          <div className="mb-5 flex items-center justify-between">
            <h3 className="font-bold">
              {editing
                ? t('editUnit')
                : t('addUnit')}
            </h3>

            <button
              type="button"
              onClick={closeEditor}
              disabled={mutation.saving}
              aria-label={t('close')}
              className="rounded-lg p-2 hover:bg-surface-secondary"
            >
              <X
                size={18}
                aria-hidden="true"
              />
            </button>
          </div>

          <form
            onSubmit={(event) => void save(event)}
            className="space-y-5"
          >
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                      code:
                        event.target.value.toUpperCase()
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
                  {t('pluralName')}
                </span>

                <input
                  maxLength={160}
                  value={form.pluralName ?? ''}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      pluralName:
                        event.target.value || null
                    }))
                  }
                  className={fieldClass}
                />
              </label>

              <label>
                <span className={labelClass}>
                  {t('shortName')}
                </span>

                <input
                  maxLength={40}
                  value={form.shortName ?? ''}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      shortName:
                        event.target.value || null
                    }))
                  }
                  className={fieldClass}
                />
              </label>

              <label>
                <span className={labelClass}>
                  {t('symbol')}
                </span>

                <input
                  maxLength={16}
                  value={form.symbol ?? ''}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      symbol:
                        event.target.value || null
                    }))
                  }
                  className={fieldClass}
                />
              </label>

              <label>
                <span className={labelClass}>
                  {t('dimension')}
                </span>

                <select
                  value={form.dimension}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      dimension:
                        event.target.value as CatalogUnitDimension
                    }))
                  }
                  className={fieldClass}
                >
                  {dimensions.map((dimension) => (
                    <option
                      key={dimension}
                      value={dimension}
                    >
                      {t(dimension.toLowerCase())}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span className={labelClass}>
                  {t('unitSystem')}
                </span>

                <select
                  value={form.system}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      system:
                        event.target.value as CatalogUnitSystem
                    }))
                  }
                  className={fieldClass}
                >
                  {systems.map((system) => (
                    <option
                      key={system}
                      value={system}
                    >
                      {t(system.toLowerCase())}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span className={labelClass}>
                  {t('quantityScale')}
                </span>

                <input
                  type="number"
                  required
                  min={0}
                  max={12}
                  step={1}
                  value={form.quantityScale}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      quantityScale:
                        Number(event.target.value)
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
                      sortOrder:
                        Number(event.target.value)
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
                checked={
                  form.allowsFractionalQuantity
                }
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    allowsFractionalQuantity:
                      event.target.checked
                  }))
                }
                className="size-4 accent-brand"
              />

              {t('allowsFractionalQuantity')}
            </label>

            {mutation.error && (
              <p
                role="alert"
                className="text-xs text-danger"
              >
                {t(mutation.error)}
              </p>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={mutation.saving}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white disabled:opacity-50"
              >
                <Save
                  size={17}
                  aria-hidden="true"
                />

                {t(
                  mutation.saving
                    ? 'saving'
                    : 'save'
                )}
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

      <p className="text-xs leading-6 text-content-secondary">
        {t('productUnitInfo')}
      </p>

      <CatalogTable
        title={t('units')}
        items={list.items}
        columns={columns}
        getRowId={(unit) => unit.id}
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