import { UiTable, UiTableHead, UiTh, UiTd, UiCellText } from '../../../components/ui/UiTable'
// src/renderer/src/features/products/components/ProductAttributeValueEditor.tsx

import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Save, SlidersHorizontal } from 'lucide-react'

import { PRODUCT_METHODS } from
  '../../../../../shared/contracts/products'

import type { ProductRecord } from
  '../../../../../shared/contracts/products'

import type {
  ProductAttributeRecord,
  ProductAttributeValueRecord,
  ProductAttributeInputValue,
  ProductDetailListRequest
} from '../../../../../shared/contracts/product-details'

import {
  isSaveProductAttributeValueRequest
} from '../../../../../shared/contracts/product-details'

import type {
  ProductVariantRecord
} from '../../../../../shared/contracts/product-variants'

import {
  productsApi,
  useProductMutation,
  useProductPagedList
} from '../hooks/useProducts'

interface ProductAttributeValueEditorProps {
  product: ProductRecord
  identityKey: string
  canManage: boolean
  pageSize?: number
  onChanged?: () => void
}

const fieldClass =
  'min-h-10 w-full rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

function valueToText(value: ProductAttributeInputValue): string {
  if (value.text !== undefined) return value.text
  if (value.integer !== undefined) return value.integer
  if (value.decimal !== undefined) return value.decimal
  if (value.date !== undefined) return value.date
  if (value.dateTime !== undefined) {
    const date = new Date(value.dateTime)
    if (Number.isFinite(date.getTime())) {
      const local = new Date(
        date.getTime() - date.getTimezoneOffset() * 60000
      )
      return local.toISOString().slice(0, 16)
    }
    return ''
  }
  if (value.optionKey !== undefined) return value.optionKey
  if (value.optionKeys !== undefined) return value.optionKeys.join(', ')
  if (value.json !== undefined) {
    return JSON.stringify(value.json, null, 2)
  }
  return value.boolean === true ? 'true' : ''
}

function makeInputValue(
  attribute: ProductAttributeRecord,
  input: string,
  checked: boolean
): ProductAttributeInputValue {
  switch (attribute.dataType) {
    case 'TEXT':
      return { text: input.trim() }
    case 'INTEGER':
      return { integer: input.trim() }
    case 'DECIMAL':
      return { decimal: input.trim() }
    case 'BOOLEAN':
      return { boolean: checked }
    case 'DATE':
      return { date: input }
    case 'DATETIME': {
      const date = new Date(input)
      if (!Number.isFinite(date.getTime())) {
        throw new Error('PRODUCT_ATTRIBUTE_DATE_INVALID')
      }
      return { dateTime: date.toISOString() }
    }
    case 'SINGLE_SELECT':
      return { optionKey: input }
    case 'MULTI_SELECT':
      return {
        optionKeys: input.split(',')
          .map((value) => value.trim())
          .filter(Boolean)
      }
    case 'JSON':
      return { json: JSON.parse(input) as unknown }
  }
}

export default function ProductAttributeValueEditor({
  product,
  identityKey,
  canManage,
  pageSize = 25,
  onChanged
}: ProductAttributeValueEditorProps): React.JSX.Element {
  const { t } = useTranslation('products')

  const list = useProductPagedList<
    ProductAttributeValueRecord,
    ProductDetailListRequest
  >(
    PRODUCT_METHODS.ATTRIBUTE_VALUES_LIST,
    {
      productId: product.id,
      page: 1,
      pageSize
    },
    `${identityKey}:${product.id}:attribute-values`
  )

  const mutation = useProductMutation(() => {
    list.refresh()
    onChanged?.()
  })

  const [definitions, setDefinitions] =
    useState<ProductAttributeRecord[]>([])
  const [variants, setVariants] =
    useState<ProductVariantRecord[]>([])
  const definitionsById=useMemo(()=>new Map([...definitions].reverse().map(row=>[row.id,row] as const)),[definitions])
  const variantsById=useMemo(()=>new Map([...variants].reverse().map(row=>[row.id,row] as const)),[variants])
  const [referencesLoading, setReferencesLoading] = useState(true)
  const [referencesError, setReferencesError] = useState(false)

  const [attributeId, setAttributeId] = useState('')
  const [variantId, setVariantId] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [checked, setChecked] = useState(false)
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
      productsApi.attributes.list({
        page: 1,
        pageSize: 100,
        status: 'ACTIVE'
      }),
      product.hasVariants
        ? productsApi.variants.list({
            productId: product.id,
            page: 1,
            pageSize: 100
          })
        : Promise.resolve({ items: [] as ProductVariantRecord[] })
    ]).then(([attributes, variantResult]) => {
      if (cancelled) return
      setDefinitions(attributes.items)
      setVariants(variantResult.items)
    }).catch(() => {
      if (!cancelled) setReferencesError(true)
    }).finally(() => {
      if (!cancelled) setReferencesLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [identityKey, product.id, product.hasVariants])

  const availableDefinitions = definitions.filter((attribute) => {
    if (variantId === null) {
      return attribute.scope !== 'VARIANT'
    }
    return attribute.scope !== 'PRODUCT'
  })

  const selectedAttribute = availableDefinitions.find(
    (attribute) => attribute.id === attributeId
  ) ?? null

  const currentValue = list.items.find(
    (row) =>
      row.attributeId === attributeId &&
      row.productVariantId === variantId
  ) ?? null

  const populate = (
    selectedId: string,
    targetVariantId: string | null
  ): void => {
    const row = list.items.find(
      (item) =>
        item.attributeId === selectedId &&
        item.productVariantId === targetVariantId
    )

    setAttributeId(selectedId)
    setVariantId(targetVariantId)
    setInput(row ? valueToText(row.value) : '')
    setChecked(row?.value.boolean ?? false)
    setLocalError(null)
    mutation.clearError()
  }

  const save = async (
    event: FormEvent<HTMLFormElement>
  ): Promise<void> => {
    event.preventDefault()

    if (readOnly || mutation.saving || !selectedAttribute) return

    try {
      const value = makeInputValue(
        selectedAttribute,
        input,
        checked
      )

      const request = {
        productId: product.id,
        productVariantId: variantId,
        attributeId: selectedAttribute.id,
        version: currentValue?.version ?? null,
        value
      }

      if (!isSaveProductAttributeValueRequest(request)) {
        setLocalError('errors.attributeValueInvalid')
        return
      }

      const saved = await mutation.execute(() =>
        productsApi.attributeValues.save(request)
      )

      setInput(valueToText(saved.value))
      setChecked(saved.value.boolean ?? false)
      setLocalError(null)
    } catch {
      setLocalError((previous) =>
        previous ?? 'errors.attributeValueInvalid'
      )
    }
  }

  const archive = async (
    row: ProductAttributeValueRecord
  ): Promise<void> => {
    if (readOnly || mutation.saving || row.status !== 'ACTIVE') return
    if (!window.confirm(t('messages.confirmation'))) return

    try {
      await mutation.execute(() =>
        productsApi.attributeValues.archive({
          productId: product.id,
          attributeValueId: row.id,
          version: row.version
        })
      )
    } catch {
      // Backend error is held by useProductMutation.
    }
  }

  const renderInput = (): React.JSX.Element | null => {
    if (!selectedAttribute) return null

    switch (selectedAttribute.dataType) {
      case 'BOOLEAN':
        return (
          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-brand"
              checked={checked}
              disabled={mutation.saving}
              onChange={(event) => setChecked(event.target.checked)}
            />
            {selectedAttribute.name}
          </label>
        )

      case 'SINGLE_SELECT':
        return (
          <select
            className={fieldClass}
            value={input}
            disabled={mutation.saving}
            onChange={(event) => setInput(event.target.value)}
          >
            <option value="">—</option>
            {selectedAttribute.optionValues.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
            {selectedAttribute.allowCustomOption &&
              input &&
              !selectedAttribute.optionValues.some(
                (option) => option.key === input
              ) && (
                <option value={input}>{input}</option>
              )}
          </select>
        )

      case 'MULTI_SELECT':
        return (
          <div className="grid gap-2 sm:grid-cols-2">
            {selectedAttribute.optionValues.map((option) => {
              const selected = input.split(',')
                .map((value) => value.trim())
                .filter(Boolean)

              return (
                <label
                  key={option.key}
                  className="flex items-center gap-3 rounded-app-md border border-line p-3 text-sm"
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-brand"
                    checked={selected.includes(option.key)}
                    disabled={mutation.saving}
                    onChange={(event) => {
                      const next = new Set(selected)
                      if (event.target.checked) next.add(option.key)
                      else next.delete(option.key)
                      setInput([...next].join(', '))
                    }}
                  />
                  {option.label}
                </label>
              )
            })}

            {selectedAttribute.allowCustomOption && (
              <input
                value={input}
                disabled={mutation.saving}
                onChange={(event) => setInput(event.target.value)}
                className={`${fieldClass} sm:col-span-2`}
                placeholder="OPTION_1, OPTION_2"
                dir="ltr"
              />
            )}
          </div>
        )

      case 'JSON':
        return (
          <textarea
            rows={6}
            className={`${fieldClass} py-3 font-mono`}
            value={input}
            disabled={mutation.saving}
            onChange={(event) => setInput(event.target.value)}
            dir="ltr"
            placeholder="{}"
          />
        )

      default:
        return (
          <input
            className={fieldClass}
            value={input}
            required
            disabled={mutation.saving}
            type={
              selectedAttribute.dataType === 'DATE'
                ? 'date'
                : selectedAttribute.dataType === 'DATETIME'
                  ? 'datetime-local'
                  : 'text'
            }
            inputMode={
              selectedAttribute.dataType === 'INTEGER' ||
              selectedAttribute.dataType === 'DECIMAL'
                ? 'decimal'
                : undefined
            }
            maxLength={
              selectedAttribute.dataType === 'TEXT'
                ? selectedAttribute.maxLength ?? 10000
                : undefined
            }
            onChange={(event) => setInput(event.target.value)}
            dir={
              selectedAttribute.dataType === 'INTEGER' ||
              selectedAttribute.dataType === 'DECIMAL'
                ? 'ltr'
                : undefined
            }
          />
        )
    }
  }

  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <SlidersHorizontal size={21} aria-hidden="true" />
        {t('sections.attributeValues')}
      </h2>

      {referencesError && (
        <p role="alert" className="text-sm text-danger">
          {t('errors.unknown')}
        </p>
      )}

      {(localError || mutation.error) && (
        <p role="alert" className="text-sm text-danger">
          {t(localError ?? mutation.error ?? 'errors.unknown')}
        </p>
      )}

      {!readOnly && (
        <form
          onSubmit={(event) => void save(event)}
          className="mb-panel mb-pro-surface space-y-2.5 rounded-app-lg border border-line bg-surface p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className="mb-2 block text-xs font-semibold">
                {t('fields.variantKey')}
              </span>
              <select
                value={variantId ?? ''}
                disabled={referencesLoading || mutation.saving}
                onChange={(event) =>
                  populate('', event.target.value || null)
                }
                className={fieldClass}
              >
                <option value="">{t('sections.general')}</option>
                {variants.filter((variant) =>
                  variant.status !== 'ARCHIVED'
                ).map((variant) => (
                  <option key={variant.id} value={variant.id}>
                    {variant.displayName ??
                      variant.name ??
                      variant.variantKey}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span className="mb-2 block text-xs font-semibold">
                {t('fields.attributeCode')}
              </span>
              <select
                value={attributeId}
                disabled={referencesLoading || mutation.saving}
                onChange={(event) =>
                  populate(event.target.value, variantId)
                }
                className={fieldClass}
              >
                <option value="">—</option>
                {availableDefinitions.map((attribute) => (
                  <option key={attribute.id} value={attribute.id}>
                    {attribute.name} ({attribute.code})
                  </option>
                ))}
              </select>
            </label>
          </div>

          {selectedAttribute && (
            <>
              <div>
                <p className="mb-2 text-xs font-semibold text-content-secondary">
                  {selectedAttribute.name} · {selectedAttribute.dataType}
                </p>
                {renderInput()}
              </div>

              <p className="text-xs text-content-secondary">
                {currentValue
                  ? `${t('fields.version')}: ${currentValue.version}`
                  : t('actions.new')}
              </p>

              <button
                type="submit"
                disabled={mutation.saving}
                className="inline-flex min-h-10 items-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-50"
              >
                <Save size={17} aria-hidden="true" />
                {t(mutation.saving ? 'actions.saving' : 'actions.save')}
              </button>
            </>
          )}
        </form>
      )}

      <div className="divide-y divide-line overflow-hidden rounded-app-lg border border-line bg-surface">
        {list.loading ? (
          <p className="p-4 text-sm text-content-secondary">
            {t('table.loading')}
          </p>
        ) : list.error ? (
          <div className="p-4">
            <p role="alert" className="text-sm text-danger">
              {t(list.error)}
            </p>
            <button type="button" onClick={list.refresh}>
              {t('actions.retry')}
            </button>
          </div>
        ) : list.items.length === 0 ? (
          <p className="p-4 text-sm text-content-secondary">
            {t('table.empty')}
          </p>
        ) : (<UiTable density="compact" label={t('sections.attributes')}><UiTableHead><tr><UiTh>{t('fields.name')}</UiTh><UiTh>{t('sections.variants')}</UiTh><UiTh>{t('fields.options')}</UiTh><UiTh>{t('fields.status')}</UiTh><UiTh>{t('table.actions')}</UiTh></tr></UiTableHead><tbody>{list.items.map(row=>{
   const definition=definitionsById.get(row.attributeId)
   const variant=row.productVariantId===null?undefined:variantsById.get(row.productVariantId)
   return <tr key={row.id}><UiTd><UiCellText value={definition?.name??row.attributeId}/></UiTd><UiTd><UiCellText value={variant?.displayName??variant?.name??variant?.variantKey??(row.productVariantId??t('sections.general'))}/></UiTd><UiTd><UiCellText value={valueToText(row.value)||'—'}/></UiTd><UiTd>{t(`statuses.${row.status}`)}</UiTd><UiTd>{!readOnly && (
                <div className="flex gap-2">
                  {definition &&
                    definition.status === 'ACTIVE' && (
                    <button
                      type="button"
                      disabled={mutation.saving}
                      onClick={() => populate(
                        row.attributeId,
                        row.productVariantId
                      )}
                      className="rounded-app-sm border border-line px-3 py-2 text-xs"
                    >
                      {t('actions.edit')}
                    </button>
                  )}
                  {row.status === 'ACTIVE' && (
                    <button
                      type="button"
                      disabled={mutation.saving}
                      onClick={() => void archive(row)}
                      className="rounded-app-sm border border-line px-3 py-2 text-xs text-danger"
                    >
                      {t('actions.archive')}
                    </button>
                  )}
                </div>
              )}</UiTd></tr>})}</tbody></UiTable>)}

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