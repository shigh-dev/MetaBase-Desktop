import { formatDisplayScaled } from '../../../lib/number-format'
import { UiTable, UiTableHead, UiTh, UiTd, UiCellText } from '../../../components/ui/UiTable'
// src/renderer/src/features/products/components/ProductConversionManager.tsx

import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeftRight, Plus, Save, X } from 'lucide-react'

import { PRODUCT_METHODS } from
  '../../../../../shared/contracts/products'

import type { ProductRecord } from
  '../../../../../shared/contracts/products'

import type {
  ProductDetailListRequest,
  ProductUnitRecord,
  ProductConversionRecord,
  ProductConversionValues,
  ProductConversionStatus
} from '../../../../../shared/contracts/product-details'

import {
  isCreateProductConversionRequest,
  isUpdateProductConversionRequest
} from '../../../../../shared/contracts/product-details'

import {
  productsApi,
  useProductMutation,
  useProductPagedList
} from '../hooks/useProducts'

interface ProductConversionManagerProps {
  product: ProductRecord
  identityKey: string
  canManage: boolean
  pageSize?: number
  onChanged?: () => void
}

const fieldClass =
  'min-h-10 w-full rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

function initialValues(productId: string): ProductConversionValues {
  return {
    productId,
    fromUnitId: '',
    fromUnitOwnerKey: '',
    toUnitId: '',
    toUnitOwnerKey: '',
    numerator: '1',
    denominator: '1',
    isExact: true,
    resultQuantityScale: 6,
    description: null,
    effectiveFrom: new Date().toISOString(),
    effectiveUntil: null
  }
}

function fromRecord(
  row: ProductConversionRecord
): ProductConversionValues {
  return {
    productId: row.productId,
    fromUnitId: row.fromUnitId,
    fromUnitOwnerKey: row.fromUnitOwnerKey,
    toUnitId: row.toUnitId,
    toUnitOwnerKey: row.toUnitOwnerKey,
    numerator: row.numerator,
    denominator: row.denominator,
    isExact: row.isExact,
    resultQuantityScale: row.resultQuantityScale,
    description: row.description,
    effectiveFrom: row.effectiveFrom,
    effectiveUntil: row.effectiveUntil
  }
}

function toLocalDateTime(value: string | null): string {
  if (!value) return ''

  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''

  return new Date(
    date.getTime() - date.getTimezoneOffset() * 60000
  ).toISOString().slice(0, 16)
}

function fromLocalDateTime(value: string): string | null {
  if (!value) return null

  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return null

  return date.toISOString()
}

function nextStatuses(
  status: ProductConversionStatus
): readonly ProductConversionStatus[] {
  switch (status) {
    case 'DRAFT':
      return ['ACTIVE', 'ARCHIVED']
    case 'ACTIVE':
      return ['SUSPENDED', 'SUPERSEDED']
    case 'SUSPENDED':
      return ['ACTIVE', 'SUPERSEDED', 'ARCHIVED']
    case 'SUPERSEDED':
    case 'ARCHIVED':
      return []
  }
}

export default function ProductConversionManager({
  product,
  identityKey,
  canManage,
  pageSize = 25,
  onChanged
}: ProductConversionManagerProps): React.JSX.Element {
  const { t, i18n } = useTranslation('products')

  const list = useProductPagedList<
    ProductConversionRecord,
    ProductDetailListRequest
  >(
    PRODUCT_METHODS.CONVERSIONS_LIST,
    { productId: product.id, page: 1, pageSize },
    `${identityKey}:${product.id}:conversions`
  )

  const mutation = useProductMutation(() => {
    list.refresh()
    onChanged?.()
  })

  const [units, setUnits] = useState<ProductUnitRecord[]>([])
  const unitsByKey=useMemo(()=>{const map=new Map<string,ProductUnitRecord>();for(const row of units){const key=JSON.stringify([row.unitOwnerKey,row.unitId]);if(!map.has(key))map.set(key,row)}return map},[units])
  const [unitsLoading, setUnitsLoading] = useState(true)
  const [unitsError, setUnitsError] = useState(false)
  const [unitsRevision, setUnitsRevision] = useState(0)

  const [open, setOpen] = useState(false)
  const [editing, setEditing] =
    useState<ProductConversionRecord | null>(null)
  const [form, setForm] =
    useState<ProductConversionValues>(() => initialValues(product.id))
  const [startLocal, setStartLocal] =
    useState(() => toLocalDateTime(new Date().toISOString()))
  const [endLocal, setEndLocal] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  const readOnly =
    !canManage ||
    product.isSystemProtected ||
    product.status === 'ARCHIVED'

  useEffect(() => {
    let cancelled = false

    setUnitsLoading(true)
    setUnitsError(false)

    void (async (): Promise<void> => {
      try {
        const collected: ProductUnitRecord[] = []
        let pageNumber = 1

        while (true) {
          const result = await productsApi.units.list({
            productId: product.id,
            page: pageNumber,
            pageSize: 100
          })

          collected.push(...result.items)

          if (
            collected.length >= result.total ||
            result.items.length === 0
          ) {
            break
          }

          pageNumber += 1
        }

        if (!cancelled) {
          setUnits(
            collected.filter(
              (row) =>
                row.productVariantId === null &&
                row.status === 'ACTIVE'
            )
          )
        }
      } catch {
        if (!cancelled) setUnitsError(true)
      } finally {
        if (!cancelled) setUnitsLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [identityKey, product.id, unitsRevision])

  const refreshUnits = (): void => {
    setUnitsRevision((value) => value + 1)
  }

  const startCreate = (): void => {
    setEditing(null)
    setForm(initialValues(product.id))
    setStartLocal(toLocalDateTime(new Date().toISOString()))
    setEndLocal('')
    setLocalError(null)
    mutation.clearError()
    refreshUnits()
    setOpen(true)
  }

  const startEdit = (row: ProductConversionRecord): void => {
    if (row.status !== 'DRAFT') return

    setEditing(row)
    setForm(fromRecord(row))
    setStartLocal(toLocalDateTime(row.effectiveFrom))
    setEndLocal(toLocalDateTime(row.effectiveUntil))
    setLocalError(null)
    mutation.clearError()
    refreshUnits()
    setOpen(true)
  }

  const close = (): void => {
    if (mutation.saving) return
    setEditing(null)
    setOpen(false)
  }

  const selectedKey = (
    owner: string,
    id: string
  ): string => owner && id ? `${owner}:${id}` : ''

  const changeUnit = (
    field: 'from' | 'to',
    selected: string
  ): void => {
    const unit = units.find(
      (row) =>
        selectedKey(row.unitOwnerKey, row.unitId) === selected
    )

    setForm((current) => ({
      ...current,
      ...(field === 'from'
        ? {
            fromUnitId: unit?.unitId ?? '',
            fromUnitOwnerKey: unit?.unitOwnerKey ?? ''
          }
        : {
            toUnitId: unit?.unitId ?? '',
            toUnitOwnerKey: unit?.unitOwnerKey ?? ''
          })
    }))
  }

  const save = async (
    event: FormEvent<HTMLFormElement>
  ): Promise<void> => {
    event.preventDefault()
    if (readOnly || mutation.saving) return

    const start = fromLocalDateTime(startLocal)
    const end = fromLocalDateTime(endLocal)

    if (!start || (endLocal && !end)) {
      setLocalError('errors.invalidRequest')
      return
    }

    const values: ProductConversionValues = {
      ...form,
      numerator: form.numerator.trim(),
      denominator: form.denominator.trim(),
      description: form.description?.trim() || null,
      effectiveFrom: start,
      effectiveUntil: end
    }

    const request = editing
      ? {
          ...values,
          conversionId: editing.id,
          version: editing.version
        }
      : values

    const valid = editing
      ? isUpdateProductConversionRequest(request)
      : isCreateProductConversionRequest(request)

    if (!valid) {
      setLocalError('errors.conversionIncompatible')
      return
    }

    try {
      if (editing) {
        await mutation.execute(() =>
          productsApi.conversions.update({
            ...values,
            conversionId: editing.id,
            version: editing.version
          })
        )
      } else {
        await mutation.execute(() =>
          productsApi.conversions.create(values)
        )
      }
      close()
    } catch {
      // Backend error retained in the mutation hook.
    }
  }

  const changeStatus = async (
    row: ProductConversionRecord,
    status: ProductConversionStatus
  ): Promise<void> => {
    if (readOnly || mutation.saving) return
    if (!window.confirm(t('messages.confirmation'))) return

    try {
      await mutation.execute(() =>
        productsApi.conversions.changeStatus({
          productId: product.id,
          conversionId: row.id,
          version: row.version,
          status
        })
      )
    } catch {
      // Backend error retained in the mutation hook.
    }
  }

  const unitName = (
    ownerKey: string,
    unitId: string
  ): string => {
    const unit = unitsByKey.get(JSON.stringify([ownerKey,unitId]))

    return unit?.displayName ??
      unit?.unitName ??
      unitId
  }

  const formatDate = (value: string): string => {
    const date = new Date(value)

    if (!Number.isFinite(date.getTime())) return '—'

    const locale = i18n.language.startsWith('ps')
      ? 'ps-AF'
      : i18n.language.startsWith('en')
        ? 'en-US'
        : 'fa-AF'

    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium'
    }).format(date)
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <ArrowLeftRight size={21} aria-hidden="true" />
          {t('sections.conversions')}
        </h2>

        {!readOnly && (
          <button
            type="button"
            onClick={startCreate}
            className="inline-flex min-h-10 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand"
          >
            <Plus size={17} aria-hidden="true" />
            {t('actions.addConversion')}
          </button>
        )}
      </div>

      {unitsError && (
        <div role="alert" className="flex items-center gap-3">
          <p className="text-sm text-danger">
            {t('errors.conversionUnitMissing')}
          </p>
          <button
            type="button"
            onClick={refreshUnits}
            className="text-xs text-brand"
          >
            {t('actions.retry')}
          </button>
        </div>
      )}

      {(localError || mutation.error) && (
        <p role="alert" className="text-sm text-danger">
          {t(localError ?? mutation.error ?? 'errors.unknown')}
        </p>
      )}

      {open && (
        <div className="space-y-3 rounded-app-lg border border-line bg-surface p-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold">
              {t(editing ? 'actions.edit' : 'actions.addConversion')}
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
            <div className="grid gap-3 sm:grid-cols-2">
              {([
                ['from', 'fromUnit'],
                ['to', 'toUnit']
              ] as const).map(([field, label]) => {
                const value = field === 'from'
                  ? selectedKey(form.fromUnitOwnerKey, form.fromUnitId)
                  : selectedKey(form.toUnitOwnerKey, form.toUnitId)

                return (
                  <label key={field}>
                    <span className="mb-2 block text-xs font-semibold">
                      {t(`fields.${label}`)}
                    </span>
                    <select
                      required
                      className={fieldClass}
                      value={value}
                      disabled={unitsLoading || unitsError || mutation.saving}
                      onChange={(event) =>
                        changeUnit(field, event.target.value)
                      }
                    >
                      <option value="">—</option>
                      {value &&
                        !units.some(
                          (unit) =>
                            selectedKey(unit.unitOwnerKey, unit.unitId) === value
                        ) && (
                        <option value={value}>{value}</option>
                      )}
                      {units.map((unit) => (
                        <option
                          key={`${field}:${unit.id}`}
                          value={selectedKey(
                            unit.unitOwnerKey,
                            unit.unitId
                          )}
                        >
                          {unit.displayName ?? unit.unitName}
                        </option>
                      ))}
                    </select>
                  </label>
                )
              })}

              <label>
                <span className="mb-2 block text-xs font-semibold">
                  {t('fields.numerator')}
                </span>
                <input
                  required
                  value={form.numerator}
                  inputMode="numeric"
                  pattern="[0-9]+"
                  maxLength={30}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      numerator: event.target.value
                    }))
                  }
                  disabled={mutation.saving}
                  className={fieldClass}
                  dir="ltr"
                />
              </label>

              <label>
                <span className="mb-2 block text-xs font-semibold">
                  {t('fields.denominator')}
                </span>
                <input
                  required
                  value={form.denominator}
                  inputMode="numeric"
                  pattern="[0-9]+"
                  maxLength={30}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      denominator: event.target.value
                    }))
                  }
                  disabled={mutation.saving}
                  className={fieldClass}
                  dir="ltr"
                />
              </label>

              <label>
                <span className="mb-2 block text-xs font-semibold">
                  {t('fields.effectiveFrom')}
                </span>
                <input
                  required
                  type="datetime-local"
                  value={startLocal}
                  onChange={(event) => setStartLocal(event.target.value)}
                  disabled={mutation.saving}
                  className={fieldClass}
                />
              </label>

              <label>
                <span className="mb-2 block text-xs font-semibold">
                  {t('fields.effectiveUntil')}
                </span>
                <input
                  type="datetime-local"
                  value={endLocal}
                  onChange={(event) => setEndLocal(event.target.value)}
                  disabled={mutation.saving}
                  className={fieldClass}
                />
              </label>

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
                  value={form.resultQuantityScale}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      resultQuantityScale: Number(event.target.value)
                    }))
                  }
                  disabled={mutation.saving}
                  className={fieldClass}
                />
              </label>

              <label className="flex items-center gap-3 self-end rounded-app-md border border-line px-3 py-3 text-sm">
                <input
                  type="checkbox"
                  checked={form.isExact}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      isExact: event.target.checked
                    }))
                  }
                  disabled={mutation.saving}
                  className="size-4 accent-brand"
                />
                {t('fields.isExact')}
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
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    description: event.target.value || null
                  }))
                }
                disabled={mutation.saving}
                className={`${fieldClass} py-3`}
              />
            </label>

            <div className="flex gap-3">
              <button
                type="submit"
                disabled={mutation.saving || unitsLoading || unitsError}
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
            <p role="alert" className="text-danger">
              {t(list.error)}
            </p>
            <button type="button" onClick={list.refresh}>
              {t('actions.retry')}
            </button>
          </div>
        ) : list.items.length === 0 ? (
          <p className="p-4 text-sm text-content-secondary">
            {t('messages.noConversions')}
          </p>
        ) : (<UiTable density="compact" label={t('sections.conversions')}><UiTableHead><tr><UiTh>{t('fields.fromUnit')}</UiTh><UiTh>{t('fields.toUnit')}</UiTh><UiTh align="end">{t('fields.numerator')}</UiTh><UiTh align="end">{t('fields.denominator')}</UiTh><UiTh>{t('fields.effectiveFrom')}</UiTh><UiTh>{t('fields.effectiveUntil')}</UiTh><UiTh>{t('fields.status')}</UiTh><UiTh>{t('table.actions')}</UiTh></tr></UiTableHead><tbody>{list.items.map(row=><tr key={row.id}><UiTd><UiCellText value={unitName(row.fromUnitOwnerKey,row.fromUnitId)}/></UiTd><UiTd><UiCellText value={unitName(row.toUnitOwnerKey,row.toUnitId)}/></UiTd><UiTd numeric><bdi>{formatDisplayScaled(row.numerator,0)}</bdi></UiTd><UiTd numeric><bdi>{formatDisplayScaled(row.denominator,0)}</bdi></UiTd><UiTd><bdi>{formatDate(row.effectiveFrom)}</bdi></UiTd><UiTd><bdi>{row.effectiveUntil?formatDate(row.effectiveUntil):'∞'}</bdi></UiTd><UiTd>{t(`statuses.${row.status}`)}</UiTd><UiTd>{!readOnly && nextStatuses(row.status).length > 0 && (
              <div className="flex flex-wrap gap-2">
                {row.status === 'DRAFT' && (
                  <button
                    type="button"
                    disabled={mutation.saving}
                    onClick={() => startEdit(row)}
                    className="rounded-app-sm border border-line px-3 py-2 text-xs"
                  >
                    {t('actions.edit')}
                  </button>
                )}
                {nextStatuses(row.status).map((status) => (
                  <button
                    key={status}
                    type="button"
                    disabled={mutation.saving}
                    onClick={() => void changeStatus(row, status)}
                    className="rounded-app-sm border border-line px-3 py-2 text-xs"
                  >
                    {t(`statuses.${status}`)}
                  </button>
                ))}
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