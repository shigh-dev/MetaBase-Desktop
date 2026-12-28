import { UiTable, UiTableHead, UiTh, UiTd, UiCellText } from '../../../components/ui/UiTable'
// src/renderer/src/features/products/components/ProductAttributeManager.tsx

import { useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ListChecks, Plus, Save, X, Trash2 } from 'lucide-react'

import { PRODUCT_METHODS } from
  '../../../../../shared/contracts/products'

import type {
  ProductAttributeRecord,
  ProductAttributeValues,
  ProductAttributeDataType,
  ProductAttributeScope,
  ProductAttributeStatus,
  ProductAttributeListRequest
} from '../../../../../shared/contracts/product-details'

import {
  isCreateProductAttributeRequest,
  isUpdateProductAttributeRequest
} from '../../../../../shared/contracts/product-details'

import {
  productsApi,
  useProductMutation,
  useProductPagedList
} from '../hooks/useProducts'

interface ProductAttributeManagerProps {
  identityKey: string
  canManage: boolean
  pageSize?: number
  onChanged?: () => void
}

const types: readonly ProductAttributeDataType[] = [
  'TEXT',
  'INTEGER',
  'DECIMAL',
  'BOOLEAN',
  'DATE',
  'DATETIME',
  'SINGLE_SELECT',
  'MULTI_SELECT',
  'JSON'
]

const scopes: readonly ProductAttributeScope[] = [
  'PRODUCT',
  'VARIANT',
  'BOTH'
]

const initialValues: ProductAttributeValues = {
  code: '',
  name: '',
  description: null,
  helpText: null,
  dataType: 'TEXT',
  scope: 'BOTH',

  isRequired: false,
  isVariantDefining: false,
  isFilterable: false,
  isSearchable: false,
  isVisibleOnInvoice: false,

  allowMultipleValues: false,
  allowCustomOption: false,

  decimalScale: 6,
  minLength: null,
  maxLength: null,
  optionValues: [],
  attributeGroupKey: null,
  sortOrder: 0
}

const fieldClass =
  'min-h-10 w-full rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

export default function ProductAttributeManager({
  identityKey,
  canManage,
  pageSize = 25,
  onChanged
}: ProductAttributeManagerProps): React.JSX.Element {
  const { t } = useTranslation('products')

  const list = useProductPagedList<
    ProductAttributeRecord,
    ProductAttributeListRequest
  >(
    PRODUCT_METHODS.ATTRIBUTES_LIST,
    {
      page: 1,
      pageSize,
      search: '',
      status: 'ALL'
    },
    `${identityKey}:attribute-definitions`
  )

  const mutation = useProductMutation(() => {
    list.refresh()
    onChanged?.()
  })

  const [filterText, setFilterText] = useState('')
  const [editing, setEditing] =
    useState<ProductAttributeRecord | null>(null)
  const [form, setForm] =
    useState<ProductAttributeValues>({ ...initialValues })
  const [open, setOpen] = useState(false)
  const [localError, setLocalError] =
    useState<string | null>(null)

  const set = <K extends keyof ProductAttributeValues>(
    key: K,
    value: ProductAttributeValues[K]
  ): void => {
    setForm((current) => ({ ...current, [key]: value }))
    setLocalError(null)
  }

  const startCreate = (): void => {
    setEditing(null)
    setForm({ ...initialValues, optionValues: [] })
    setOpen(true)
    mutation.clearError()
    setLocalError(null)
  }

  const startEdit = (row: ProductAttributeRecord): void => {
    setEditing(row)
    setForm({
      code: row.code,
      name: row.name,
      description: row.description,
      helpText: row.helpText,
      dataType: row.dataType,
      scope: row.scope,
      isRequired: row.isRequired,
      isVariantDefining: row.isVariantDefining,
      isFilterable: row.isFilterable,
      isSearchable: row.isSearchable,
      isVisibleOnInvoice: row.isVisibleOnInvoice,
      allowMultipleValues: row.allowMultipleValues,
      allowCustomOption: row.allowCustomOption,
      decimalScale: row.decimalScale,
      minLength: row.minLength,
      maxLength: row.maxLength,
      optionValues: row.optionValues.map((item) => ({ ...item })),
      attributeGroupKey: row.attributeGroupKey,
      sortOrder: row.sortOrder
    })
    setOpen(true)
    mutation.clearError()
    setLocalError(null)
  }

  const close = (): void => {
    if (mutation.saving) return
    setOpen(false)
    setEditing(null)
  }

  const save = async (
    event: FormEvent<HTMLFormElement>
  ): Promise<void> => {
    event.preventDefault()
    if (!canManage || mutation.saving) return

    const values: ProductAttributeValues = {
      ...form,
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      description: form.description?.trim() || null,
      helpText: form.helpText?.trim() || null,
      attributeGroupKey: form.attributeGroupKey?.trim() || null,
      optionValues: form.optionValues.map((option) => ({
        key: option.key.trim().toUpperCase(),
        label: option.label.trim()
      }))
    }

    const request = editing
      ? {
          ...values,
          attributeId: editing.id,
          version: editing.version
        }
      : values

    const valid = editing
      ? isUpdateProductAttributeRequest(request)
      : isCreateProductAttributeRequest(request)

    if (!valid) {
      setLocalError('errors.invalidRequest')
      return
    }

    try {
      if (editing) {
        await mutation.execute(() =>
          productsApi.attributes.update({
            ...values,
            attributeId: editing.id,
            version: editing.version
          })
        )
      } else {
        await mutation.execute(() =>
          productsApi.attributes.create(values)
        )
      }

      close()
    } catch {
      // Error state is managed by the hook.
    }
  }

  const changeStatus = async (
    row: ProductAttributeRecord,
    status: ProductAttributeStatus
  ): Promise<void> => {
    if (!canManage || mutation.saving) return
    if (!window.confirm(t('messages.confirmation'))) return

    try {
      await mutation.execute(() =>
        productsApi.attributes.changeStatus({
          attributeId: row.id,
          version: row.version,
          status
        })
      )
    } catch {
      // Error state is managed by the hook.
    }
  }

  const isSelectType =
    form.dataType === 'SINGLE_SELECT' ||
    form.dataType === 'MULTI_SELECT'

  const schemaLocked =
    editing !== null &&
    editing.valueCount > 0

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <ListChecks size={21} aria-hidden="true" />
          {t('sections.attributes')}
        </h2>

        {canManage && (
          <button
            type="button"
            onClick={startCreate}
            className="inline-flex min-h-10 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand"
          >
            <Plus size={17} aria-hidden="true" />
            {t('actions.addAttribute')}
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <form
          onSubmit={(event) => {
            event.preventDefault()
            list.setQuery((query) => ({
              ...query,
              page: 1,
              search: filterText.trim()
            }))
          }}
          className="flex min-w-44 flex-1 gap-2"
        >
          <input
            value={filterText}
            maxLength={100}
            onChange={(event) => setFilterText(event.target.value)}
            placeholder={t('filters.searchPlaceholder')}
            className={fieldClass}
          />
          <button
            type="submit"
            className="rounded-app-md border border-line px-4 text-sm"
          >
            {t('actions.search')}
          </button>
        </form>

        <select
          value={list.query.status ?? 'ALL'}
          onChange={(event) =>
            list.setQuery((query) => ({
              ...query,
              page: 1,
              status: event.target.value as
                ProductAttributeStatus | 'ALL'
            }))
          }
          className={`${fieldClass} max-w-48`}
        >
          <option value="ALL">{t('statuses.ALL')}</option>
          {(['DRAFT', 'ACTIVE', 'DISABLED', 'ARCHIVED'] as const)
            .map((status) => (
              <option key={status} value={status}>
                {t(`statuses.${status}`)}
              </option>
            ))}
        </select>
      </div>

      {(localError || mutation.error) && (
        <p role="alert" className="text-sm text-danger">
          {t(localError ?? mutation.error ?? 'errors.unknown')}
        </p>
      )}

      {open && (
        <div className="rounded-app-lg border border-line bg-surface p-4">
          <div className="mb-5 flex justify-between">
            <h3 className="font-semibold">
              {t(editing ? 'actions.edit' : 'actions.addAttribute')}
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
                <span className="mb-2 block text-xs">
                  {t('fields.attributeCode')}
                </span>
                <input
                  required
                  minLength={2}
                  maxLength={40}
                  pattern="[A-Z][A-Z0-9_-]{1,39}"
                  value={form.code}
                  disabled={schemaLocked || mutation.saving}
                  onChange={(event) =>
                    set('code', event.target.value.toUpperCase())
                  }
                  className={fieldClass}
                  dir="ltr"
                />
              </label>

              <label>
                <span className="mb-2 block text-xs">
                  {t('fields.name')}
                </span>
                <input
                  required
                  minLength={2}
                  maxLength={160}
                  value={form.name}
                  disabled={mutation.saving}
                  onChange={(event) => set('name', event.target.value)}
                  className={fieldClass}
                />
              </label>

              <label>
                <span className="mb-2 block text-xs">
                  {t('fields.attributeType')}
                </span>
                <select
                  value={form.dataType}
                  disabled={schemaLocked || mutation.saving}
                  onChange={(event) =>
                    set(
                      'dataType',
                      event.target.value as ProductAttributeDataType
                    )
                  }
                  className={fieldClass}
                >
                  {types.map((type) => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                </select>
              </label>

              <label>
                <span className="mb-2 block text-xs">
                  {t('fields.attributeScope')}
                </span>
                <select
                  value={form.scope}
                  disabled={schemaLocked || mutation.saving}
                  onChange={(event) =>
                    set('scope', event.target.value as ProductAttributeScope)
                  }
                  className={fieldClass}
                >
                  {scopes.map((scope) => (
                    <option key={scope} value={scope}>
                      {scope}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span className="mb-2 block text-xs">
                  {t('fields.decimalScale')}
                </span>
                <input
                  type="number"
                  min={0}
                  max={12}
                  step={1}
                  value={form.decimalScale}
                  disabled={schemaLocked || mutation.saving}
                  onChange={(event) =>
                    set('decimalScale', Number(event.target.value))
                  }
                  className={fieldClass}
                />
              </label>

              {(['minLength', 'maxLength'] as const).map((field) => (
                <label key={field}>
                  <span className="mb-2 block text-xs">
                    {t(`fields.${field}`)}
                  </span>
                  <input
                    type="number"
                    min={field === 'minLength' ? 0 : 1}
                    max={10000}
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
              ))}

              <label>
                <span className="mb-2 block text-xs">
                  {t('fields.group')}
                </span>
                <input
                  value={form.attributeGroupKey ?? ''}
                  maxLength={100}
                  disabled={mutation.saving}
                  onChange={(event) =>
                    set('attributeGroupKey', event.target.value || null)
                  }
                  className={fieldClass}
                />
              </label>

              <label>
                <span className="mb-2 block text-xs">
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
              <span className="mb-2 block text-xs">
                {t('fields.description')}
              </span>
              <textarea
                rows={2}
                maxLength={4000}
                value={form.description ?? ''}
                disabled={mutation.saving}
                onChange={(event) =>
                  set('description', event.target.value || null)
                }
                className={`${fieldClass} py-3`}
              />
            </label>

            <label className="block">
              <span className="mb-2 block text-xs">
                {t('fields.internalNotes')}
              </span>
              <textarea
                rows={2}
                maxLength={1000}
                value={form.helpText ?? ''}
                disabled={mutation.saving}
                onChange={(event) =>
                  set('helpText', event.target.value || null)
                }
                className={`${fieldClass} py-3`}
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              {([
                ['isRequired', 'attributeRequired'],
                ['isVariantDefining', 'variantDefining'],
                ['isFilterable', 'filterable'],
                ['isSearchable', 'searchable'],
                ['isVisibleOnInvoice', 'visibleOnInvoice'],
                ['allowMultipleValues', 'multipleValues'],
                ['allowCustomOption', 'customOption']
              ] as const).map(([key, label]) => (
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
                        schemaLocked &&
                        (key === 'allowMultipleValues' ||
                          key === 'allowCustomOption')
                      )
                    }
                    onChange={(event) =>
                      set(key, event.target.checked)
                    }
                    className="size-4 accent-brand"
                  />
                  {t(`fields.${label}`)}
                </label>
              ))}
            </div>

            {isSelectType && (
              <div className="rounded-app-md border border-line p-4">
                <div className="mb-3 flex justify-between gap-3">
                  <h4 className="text-sm font-semibold">
                    {t('fields.options')}
                  </h4>
                  {!schemaLocked && (
                    <button
                      type="button"
                      disabled={mutation.saving || form.optionValues.length >= 100}
                      onClick={() =>
                        set('optionValues', [
                          ...form.optionValues,
                          { key: '', label: '' }
                        ])
                      }
                      className="inline-flex items-center gap-1 text-xs text-brand"
                    >
                      <Plus size={15} aria-hidden="true" />
                      {t('actions.new')}
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {form.optionValues.map((option, index) => (
                    <div
                      key={index}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <input
                        value={option.key}
                        disabled={schemaLocked || mutation.saving}
                        placeholder={t('fields.code')}
                        onChange={(event) => {
                          const next = [...form.optionValues]
                          next[index] = {
                            ...option,
                            key: event.target.value.toUpperCase()
                          }
                          set('optionValues', next)
                        }}
                        className={`${fieldClass} min-w-32 flex-1`}
                        dir="ltr"
                      />
                      <input
                        value={option.label}
                        disabled={schemaLocked || mutation.saving}
                        placeholder={t('fields.name')}
                        onChange={(event) => {
                          const next = [...form.optionValues]
                          next[index] = {
                            ...option,
                            label: event.target.value
                          }
                          set('optionValues', next)
                        }}
                        className={`${fieldClass} min-w-32 flex-1`}
                      />
                      {!schemaLocked && (
                        <button
                          type="button"
                          disabled={mutation.saving}
                          aria-label={t('actions.remove')}
                          onClick={() =>
                            set(
                              'optionValues',
                              form.optionValues.filter((_, i) => i !== index)
                            )
                          }
                          className="rounded-app-sm border border-line p-3 text-danger"
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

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
            {t('table.empty')}
          </p>
        ) : (<UiTable density="compact" label={t('sections.attributes')}><UiTableHead><tr><UiTh>{t('fields.name')}</UiTh><UiTh>{t('fields.attributeCode')}</UiTh><UiTh>{t('fields.attributeType')}</UiTh><UiTh>{t('fields.attributeScope')}</UiTh><UiTh>{t('fields.status')}</UiTh><UiTh>{t('table.actions')}</UiTh></tr></UiTableHead><tbody>{list.items.map(row=><tr key={row.id}><UiTd><UiCellText value={row.name}/></UiTd><UiTd><bdi>{row.code}</bdi></UiTd><UiTd>{row.dataType}</UiTd><UiTd>{row.scope}</UiTd><UiTd>{t(`statuses.${row.status}`)} <bdi className="text-xs text-content-secondary">({row.valueCount})</bdi></UiTd><UiTd>{canManage && row.status !== 'ARCHIVED' && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={mutation.saving}
                  onClick={() => startEdit(row)}
                  className="rounded-app-sm border border-line px-3 py-2 text-xs"
                >
                  {t('actions.edit')}
                </button>

                {row.status !== 'ACTIVE' && (
                  <button
                    type="button"
                    disabled={mutation.saving}
                    onClick={() => void changeStatus(row, 'ACTIVE')}
                    className="rounded-app-sm border border-line px-3 py-2 text-xs"
                  >
                    {t('actions.activate')}
                  </button>
                )}

                {row.status === 'ACTIVE' && (
                  <button
                    type="button"
                    disabled={mutation.saving}
                    onClick={() => void changeStatus(row, 'DISABLED')}
                    className="rounded-app-sm border border-line px-3 py-2 text-xs"
                  >
                    {t('statuses.DISABLED')}
                  </button>
                )}

                {row.status !== 'ACTIVE' && row.valueCount === 0 && (
                  <button
                    type="button"
                    disabled={mutation.saving}
                    onClick={() => void changeStatus(row, 'ARCHIVED')}
                    className="rounded-app-sm border border-line px-3 py-2 text-xs text-danger"
                  >
                    {t('actions.archive')}
                  </button>
                )}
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