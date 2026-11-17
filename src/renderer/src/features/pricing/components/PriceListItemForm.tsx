// src/renderer/src/features/pricing/components/PriceListItemForm.tsx
// Real Product/Variant/Unit lookup, exact decimal entry and versioned saving.

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Save, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type {
  PriceListRecord, PriceListItemRecord, PriceListItemValues
} from '../../../../../shared/contracts/pricing'
import {
  isCreatePriceListItemRequest, isUpdatePriceListItemRequest
} from '../../../../../shared/contracts/pricing'
import { PRODUCT_METHODS } from '../../../../../shared/contracts/products'
import { decimalToScaled, priceItemsApi, scaledToDecimal } from '../hooks/usePriceItems'
import { usePriceListMutation } from '../hooks/usePriceLists'

type ProductChoice = {
  id: string; code: string; name: string; hasVariants: boolean; status: string
}
type VariantChoice = {
  id: string; variantKey: string; name: string | null;
  displayName: string | null; status: string
}
type UnitChoice = {
  id: string; productVariantId: string | null; unitId: string;
  unitOwnerKey: string; unitName: string; unitSymbol: string | null;
  quantityScale: number; status: string
}

type DecimalFields = 'unitPriceScaled' | 'compareAtPriceScaled' |
  'minimumAllowedPriceScaled' | 'maximumAllowedPriceScaled' | 'minimumQuantityScaled'

export interface PriceListItemFormProps {
  priceList: PriceListRecord
  initial: PriceListItemRecord | null
  identityKey: string
  canManage: boolean
  onSaved: (record: PriceListItemRecord) => void
  onCancel: () => void
}

const inputClass = 'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const labelClass = 'mb-2 block text-xs font-semibold text-content-secondary'

function toLocal(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString().slice(0, 16)
}
function toIso(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}
function startValues(list: PriceListRecord, row: PriceListItemRecord | null): PriceListItemValues {
  if (row) return {
    priceListId: row.priceListId, productId: row.productId,
    productVariantId: row.productVariantId, unitId: row.unitId,
    unitOwnerKey: row.unitOwnerKey, unitPriceScaled: row.unitPriceScaled,
    unitPriceScale: row.unitPriceScale,
    compareAtPriceScaled: row.compareAtPriceScaled,
    minimumAllowedPriceScaled: row.minimumAllowedPriceScaled,
    maximumAllowedPriceScaled: row.maximumAllowedPriceScaled,
    minimumQuantityScaled: row.minimumQuantityScaled,
    quantityScale: row.quantityScale, taxIncluded: row.taxIncluded,
    allowDiscount: row.allowDiscount,
    requiresApprovalBelowMinimum: row.requiresApprovalBelowMinimum,
    priority: row.priority, sortOrder: row.sortOrder,
    sourceReference: row.sourceReference, internalNotes: row.internalNotes,
    effectiveFrom: row.effectiveFrom, effectiveUntil: row.effectiveUntil
  }
  return {
    priceListId: list.id, productId: '', productVariantId: null,
    unitId: '', unitOwnerKey: '', unitPriceScaled: '0',
    unitPriceScale: list.unitPriceScale, compareAtPriceScaled: null,
    minimumAllowedPriceScaled: null, maximumAllowedPriceScaled: null,
    minimumQuantityScaled: '0', quantityScale: 6,
    taxIncluded: list.taxIncluded, allowDiscount: true,
    requiresApprovalBelowMinimum: true, priority: 0, sortOrder: 0,
    sourceReference: null, internalNotes: null,
    effectiveFrom: list.effectiveFrom && Date.parse(list.effectiveFrom) > Date.now()
      ? list.effectiveFrom : new Date().toISOString(),
    effectiveUntil: list.effectiveUntil
  }
}
function inputDecimals(values: PriceListItemValues): Record<DecimalFields, string> {
  return {
    unitPriceScaled: scaledToDecimal(values.unitPriceScaled, values.unitPriceScale),
    compareAtPriceScaled: values.compareAtPriceScaled === null ? '' :
      scaledToDecimal(values.compareAtPriceScaled, values.unitPriceScale),
    minimumAllowedPriceScaled: values.minimumAllowedPriceScaled === null ? '' :
      scaledToDecimal(values.minimumAllowedPriceScaled, values.unitPriceScale),
    maximumAllowedPriceScaled: values.maximumAllowedPriceScaled === null ? '' :
      scaledToDecimal(values.maximumAllowedPriceScaled, values.unitPriceScale),
    minimumQuantityScaled: scaledToDecimal(values.minimumQuantityScaled, values.quantityScale)
  }
}

export default function PriceListItemForm({
  priceList, initial, identityKey, canManage, onSaved, onCancel
}: PriceListItemFormProps): React.JSX.Element {
  const { t } = useTranslation('pricing')
  const mutation = usePriceListMutation()
  const [form, setForm] = useState<PriceListItemValues>(() => startValues(priceList, initial))
  const [decimals, setDecimals] = useState(() => inputDecimals(startValues(priceList, initial)))
  const [fromInput, setFromInput] = useState(() => toLocal(startValues(priceList, initial).effectiveFrom))
  const [untilInput, setUntilInput] = useState(() => initial?.effectiveUntil
    ? toLocal(initial.effectiveUntil) : priceList.effectiveUntil ? toLocal(priceList.effectiveUntil) : '')
  const [products, setProducts] = useState<ProductChoice[]>([])
  const [productSearch, setProductSearch] = useState('')
  const [variants, setVariants] = useState<VariantChoice[]>([])
  const [units, setUnits] = useState<UnitChoice[]>([])
  const [loadingProducts, setLoadingProducts] = useState(true)
  const [loadingReferences, setLoadingReferences] = useState(false)
  const [referencesError, setReferencesError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [referenceRevision, setReferenceRevision] = useState(0)

  const locked = !canManage || ['ARCHIVED', 'EXPIRED'].includes(priceList.status) ||
    (initial !== null && ['ARCHIVED', 'SUPERSEDED'].includes(initial.status))
  const identityLocked = locked || (initial !== null && initial.status !== 'DRAFT')
  const filteredUnits = units.filter((unit) => unit.status === 'ACTIVE' &&
    (unit.productVariantId === null || unit.productVariantId === form.productVariantId))
  const uniqueUnits = filteredUnits.filter((unit, index, rows) =>
    rows.findIndex((other) => other.unitId === unit.unitId &&
      other.unitOwnerKey === unit.unitOwnerKey) === index
  )

  useEffect(() => {
    const next = startValues(priceList, initial)
    setForm(next)
    setDecimals(inputDecimals(next))
    setFromInput(toLocal(next.effectiveFrom))
    setUntilInput(next.effectiveUntil ? toLocal(next.effectiveUntil) : '')
    setFormError(null)
  }, [identityKey, priceList.id, initial?.id, initial?.version])

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      setLoadingProducts(true)
      void window.api.rpc.invoke<{ items: ProductChoice[] }>(PRODUCT_METHODS.LIST, {
        page: 1, pageSize: 100, search: productSearch.trim(),
        status: 'ALL', kind: 'ALL'
      }).then((data) => {
        if (!cancelled) setProducts(data.items)
      }).catch(() => {
        if (!cancelled) setReferencesError('errors.accessDenied')
      }).finally(() => {
        if (!cancelled) setLoadingProducts(false)
      })
    }, 250)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [identityKey, productSearch, referenceRevision])

  useEffect(() => {
    let cancelled = false
    if (!form.productId) {
      setVariants([])
      setUnits([])
      return
    }
    setLoadingReferences(true)
    setReferencesError(null)
    void (async () => {
      try {
        const variantResult = await window.api.rpc.invoke<{ items: VariantChoice[] }>(
          PRODUCT_METHODS.VARIANTS_LIST,
          { productId: form.productId, page: 1, pageSize: 100 }
        )
        const allUnits: UnitChoice[] = []
        let page = 1
        while (true) {
          const result = await window.api.rpc.invoke<{
            items: UnitChoice[]; total: number
          }>(PRODUCT_METHODS.UNITS_LIST, {
            productId: form.productId, page, pageSize: 100
          })
          allUnits.push(...result.items)
          if (allUnits.length >= result.total || result.items.length === 0) break
          page++
        }
        if (!cancelled) {
          setVariants(variantResult.items)
          setUnits(allUnits)
        }
      } catch {
        if (!cancelled) setReferencesError('errors.unitInvalid')
      } finally {
        if (!cancelled) setLoadingReferences(false)
      }
    })()
    return () => { cancelled = true }
  }, [identityKey, form.productId, referenceRevision])

  const set = <K extends keyof PriceListItemValues>(key: K, value: PriceListItemValues[K]): void => {
    setForm((current) => ({ ...current, [key]: value }))
    setFormError(null)
  }

  const selectProduct = (id: string): void => {
    setForm((current) => ({ ...current, productId: id, productVariantId: null,
      unitId: '', unitOwnerKey: '', quantityScale: 6, minimumQuantityScaled: '0' }))
    setDecimals((current) => ({ ...current, minimumQuantityScaled: '0' }))
  }
  const selectVariant = (id: string): void => {
    setForm((current) => ({ ...current, productVariantId: id || null,
      unitId: '', unitOwnerKey: '', quantityScale: 6, minimumQuantityScaled: '0' }))
    setDecimals((current) => ({ ...current, minimumQuantityScaled: '0' }))
  }
  const selectUnit = (key: string): void => {
    const unit = uniqueUnits.find((row) => `${row.unitOwnerKey}:${row.unitId}` === key)
    setForm((current) => ({ ...current,
      unitId: unit?.unitId ?? '', unitOwnerKey: unit?.unitOwnerKey ?? '',
      quantityScale: unit?.quantityScale ?? 6, minimumQuantityScaled: '0'
    }))
    setDecimals((current) => ({ ...current, minimumQuantityScaled: '0' }))
  }

  const save = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (locked || mutation.saving || loadingProducts || loadingReferences) return
    const from = initial && fromInput === toLocal(initial.effectiveFrom)
      ? initial.effectiveFrom : toIso(fromInput)
    const until = initial && untilInput === toLocal(initial.effectiveUntil ?? '')
      ? initial.effectiveUntil : toIso(untilInput)
    if (!from || (untilInput && !until) || (until && Date.parse(from) >= Date.parse(until))) {
      setFormError('errors.invalidPeriod')
      return
    }
    const price = decimalToScaled(decimals.unitPriceScaled, form.unitPriceScale)
    const compare = decimals.compareAtPriceScaled.trim() === '' ? null :
      decimalToScaled(decimals.compareAtPriceScaled, form.unitPriceScale)
    const minimum = decimals.minimumAllowedPriceScaled.trim() === '' ? null :
      decimalToScaled(decimals.minimumAllowedPriceScaled, form.unitPriceScale)
    const maximum = decimals.maximumAllowedPriceScaled.trim() === '' ? null :
      decimalToScaled(decimals.maximumAllowedPriceScaled, form.unitPriceScale)
    const quantity = decimalToScaled(decimals.minimumQuantityScaled, form.quantityScale)
    if (price === null || quantity === null ||
      (decimals.compareAtPriceScaled.trim() !== '' && compare === null) ||
      (decimals.minimumAllowedPriceScaled.trim() !== '' && minimum === null) ||
      (decimals.maximumAllowedPriceScaled.trim() !== '' && maximum === null)) {
      setFormError('errors.invalidAmount')
      return
    }
    const values: PriceListItemValues = {
      ...form,
      unitPriceScaled: price,
      compareAtPriceScaled: compare,
      minimumAllowedPriceScaled: minimum,
      maximumAllowedPriceScaled: maximum,
      minimumQuantityScaled: quantity,
      sourceReference: form.sourceReference?.trim() || null,
      internalNotes: form.internalNotes?.trim() || null,
      effectiveFrom: from, effectiveUntil: until
    }
    const request = initial
      ? { ...values, priceListItemId: initial.id, version: initial.version }
      : values
    const valid = initial ? isUpdatePriceListItemRequest(request) :
      isCreatePriceListItemRequest(request)
    if (!valid) {
      setFormError('errors.invalidRequest')
      return
    }
    try {
      const saved = initial
        ? await mutation.execute(() => priceItemsApi.update({
            ...values, priceListItemId: initial.id, version: initial.version
          }))
        : await mutation.execute(() => priceItemsApi.create(values))
      onSaved(saved)
    } catch {
      // usePriceListMutation keeps the backend error.
    }
  }

  return (
    <form onSubmit={(event) => void save(event)} className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <label className="block md:col-span-2 xl:col-span-3">
          <span className={labelClass}>{t('actions.search')} — {t('fields.product')}</span>
          <div className="flex flex-wrap gap-2">
            <input className={`${inputClass} min-w-40 flex-1`} value={productSearch}
              onChange={(event) => setProductSearch(event.target.value)}
              disabled={identityLocked || mutation.saving} maxLength={100}
              placeholder={`${t('fields.code')} / ${t('fields.name')}`}/>
            <button type="button" className="rounded-xl border border-line px-4 text-sm"
              disabled={mutation.saving} onClick={() => setReferenceRevision((n) => n + 1)}>
              {t('actions.refresh')}
            </button>
          </div>
        </label>
        <label>
          <span className={labelClass}>{t('fields.product')}</span>
          <select required className={inputClass} disabled={identityLocked || loadingProducts || mutation.saving}
            value={form.productId} onChange={(event) => selectProduct(event.target.value)}>
            <option value="">—</option>
            {form.productId && !products.some((p) => p.id === form.productId) && (
              <option value={form.productId}>{initial?.productName ?? form.productId}</option>
            )}
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.code}) — {p.status}</option>
            ))}
          </select>
        </label>
        <label>
          <span className={labelClass}>{t('fields.variant')}</span>
          <select className={inputClass} disabled={identityLocked || loadingReferences || mutation.saving}
            value={form.productVariantId ?? ''} onChange={(event) => selectVariant(event.target.value)}>
            <option value="">—</option>
            {form.productVariantId && !variants.some((v) => v.id === form.productVariantId) && (
              <option value={form.productVariantId}>{initial?.variantName ?? form.productVariantId}</option>
            )}
            {variants.filter((v) => v.status !== 'ARCHIVED').map((v) => (
              <option key={v.id} value={v.id}>
                {v.displayName ?? v.name ?? v.variantKey} ({v.status})
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className={labelClass}>{t('fields.unit')}</span>
          <select required className={inputClass} disabled={identityLocked || loadingReferences || mutation.saving}
            value={form.unitId && form.unitOwnerKey ? `${form.unitOwnerKey}:${form.unitId}` : ''}
            onChange={(event) => selectUnit(event.target.value)}>
            <option value="">—</option>
            {form.unitId && !uniqueUnits.some((u) => u.unitId === form.unitId && u.unitOwnerKey === form.unitOwnerKey) && (
              <option value={`${form.unitOwnerKey}:${form.unitId}`}>{initial?.unitName ?? form.unitId}</option>
            )}
            {uniqueUnits.map((u) => (
              <option key={u.id} value={`${u.unitOwnerKey}:${u.unitId}`}>
                {u.unitName}{u.unitSymbol ? ` (${u.unitSymbol})` : ''}
              </option>
            ))}
          </select>
        </label>
        {([
          ['unitPriceScaled', 'unitPrice'], ['compareAtPriceScaled', 'compareAtPrice'],
          ['minimumAllowedPriceScaled', 'minimumAllowedPrice'],
          ['maximumAllowedPriceScaled', 'maximumAllowedPrice'],
          ['minimumQuantityScaled', 'minimumQuantity']
        ] as const).map(([key, label]) => (
          <label key={key}>
            <span className={labelClass}>{t(`fields.${label}`)} ({key === 'minimumQuantityScaled' ? t('fields.quantityScale') : priceList.currencyCode})</span>
            <input className={inputClass} required={key === 'unitPriceScaled' || key === 'minimumQuantityScaled'}
              value={decimals[key]} dir="ltr" inputMode="decimal" maxLength={48}
              disabled={mutation.saving || (identityLocked && key === 'minimumQuantityScaled')}
              onChange={(event) => setDecimals((current) => ({ ...current, [key]: event.target.value }))}
              placeholder="0.00"/>
          </label>
        ))}
        <label>
          <span className={labelClass}>{t('fields.priority')}</span>
          <input className={inputClass} type="number" step={1} min={-100000} max={100000}
            value={form.priority} disabled={mutation.saving}
            onChange={(event) => set('priority', Number(event.target.value))}/>
        </label>
        <label>
          <span className={labelClass}>{t('fields.sortOrder')}</span>
          <input className={inputClass} type="number" step={1} min={-100000} max={100000}
            value={form.sortOrder} disabled={mutation.saving}
            onChange={(event) => set('sortOrder', Number(event.target.value))}/>
        </label>
        <label>
          <span className={labelClass}>{t('fields.effectiveFrom')}</span>
          <input className={inputClass} type="datetime-local" required value={fromInput}
            disabled={identityLocked || mutation.saving} onChange={(event) => setFromInput(event.target.value)}/>
        </label>
        <label>
          <span className={labelClass}>{t('fields.effectiveUntil')}</span>
          <input className={inputClass} type="datetime-local" value={untilInput}
            disabled={mutation.saving} onChange={(event) => setUntilInput(event.target.value)}/>
        </label>
        <label>
          <span className={labelClass}>{t('fields.sourceReference')}</span>
          <input className={inputClass} maxLength={180} value={form.sourceReference ?? ''}
            disabled={mutation.saving} onChange={(event) => set('sourceReference', event.target.value || null)}/>
        </label>
      </div>
      <label className="block">
        <span className={labelClass}>{t('fields.internalNotes')}</span>
        <textarea className={`${inputClass} py-3`} rows={3} maxLength={4000}
          value={form.internalNotes ?? ''} disabled={mutation.saving}
          onChange={(event) => set('internalNotes', event.target.value || null)}/>
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        {([
          ['taxIncluded', 'taxIncluded'],
          ['allowDiscount', 'allowDiscount'],
          ['requiresApprovalBelowMinimum', 'requiresApprovalBelowMinimum']
        ] as const).map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 rounded-xl border border-line p-3 text-sm">
            <input type="checkbox" checked={form[key]} disabled={mutation.saving}
              onChange={(event) => set(key, event.target.checked)} className="size-4 accent-brand"/>
            {t(`fields.${label}`)}
          </label>
        ))}
      </div>
      <p className="text-xs text-content-secondary">
        {t('messages.amountsAreExact')} · {t('fields.unitPriceScale')}: {form.unitPriceScale} · {t('fields.quantityScale')}: {form.quantityScale}
      </p>
      {referencesError && <p role="alert" className="text-sm text-danger">{t(referencesError)}</p>}
      {(formError || mutation.error) && <p role="alert" className="text-sm text-danger">
        {t(formError ?? mutation.error ?? 'errors.unknown')}
      </p>}
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" disabled={mutation.saving} onClick={onCancel}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-5 text-sm">
          <X size={16} aria-hidden="true"/>{t('actions.cancel')}
        </button>
        {!locked && <button type="submit" disabled={mutation.saving || loadingProducts || loadingReferences || !!referencesError}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white disabled:opacity-50">
          <Save size={16} aria-hidden="true"/>{t(mutation.saving ? 'actions.saving' : 'actions.save')}
        </button>}
      </div>
    </form>
  )
}
