// src/renderer/src/features/pricing/components/PriceListForm.tsx
// Fully controlled PriceList editor with optimistic-version writes.

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Save, X } from 'lucide-react'
import {
  PRICE_LIST_TYPES,
  isCreatePriceListRequest,
  isUpdatePriceListRequest
} from '../../../../../shared/contracts/pricing'
import type {
  PriceListRecord,
  PriceListType,
  PriceListValues
} from '../../../../../shared/contracts/pricing'
import {
  MONEY_ROUNDING_MODES
} from '../../../../../shared/contracts/money'
import type { MoneyRoundingMode } from '../../../../../shared/contracts/money'
import CurrencyPicker from './CurrencyPicker'
import { priceListsApi, usePriceListMutation } from '../hooks/usePriceLists'

export interface PriceListFormProps {
  readonly priceList: PriceListRecord | null
  readonly identityKey: string
  readonly canManage: boolean
  readonly onSaved: (saved: PriceListRecord) => void
  readonly onCancel: () => void
}

const inputClass =
  'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50'
const labelClass = 'mb-2 block text-xs font-semibold text-content-secondary'

function blankValues(): PriceListValues {
  return {
    code: '', name: '', description: null,
    legalEntityId: null, currencyCode: '', type: 'RETAIL',
    customerGroupKey: null, contractReference: null,
    isDefault: false, taxIncluded: false, priority: 0,
    unitPriceScale: 6, roundingMode: 'HALF_UP',
    effectiveFrom: null, effectiveUntil: null
  }
}

function fromRecord(row: PriceListRecord): PriceListValues {
  return {
    code: row.code, name: row.name, description: row.description,
    legalEntityId: row.legalEntityId, currencyCode: row.currencyCode,
    type: row.type, customerGroupKey: row.customerGroupKey,
    contractReference: row.contractReference,
    isDefault: row.isDefault, taxIncluded: row.taxIncluded,
    priority: row.priority, unitPriceScale: row.unitPriceScale,
    roundingMode: row.roundingMode,
    effectiveFrom: row.effectiveFrom, effectiveUntil: row.effectiveUntil
  }
}

function localDate(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString().slice(0, 16)
}

function isoDate(value: string): string | null | undefined {
  if (!value) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined
}

function nullable(value: string): string | null {
  return value.trim() || null
}

export default function PriceListForm({
  priceList, identityKey, canManage, onSaved, onCancel
}: PriceListFormProps): React.JSX.Element {
  const { t } = useTranslation('pricing')
  const mutation = usePriceListMutation()
  const [values, setValues] = useState<PriceListValues>(() =>
    priceList ? fromRecord(priceList) : blankValues()
  )
  const [startInput, setStartInput] = useState(() => localDate(priceList?.effectiveFrom ?? null))
  const [endInput, setEndInput] = useState(() => localDate(priceList?.effectiveUntil ?? null))
  const [localError, setLocalError] = useState<string | null>(null)

  useEffect(() => {
    setValues(priceList ? fromRecord(priceList) : blankValues())
    setStartInput(localDate(priceList?.effectiveFrom ?? null))
    setEndInput(localDate(priceList?.effectiveUntil ?? null))
    setLocalError(null)
    mutation.clearError()
  }, [identityKey, priceList?.id, priceList?.version])

  const locked = !canManage || priceList?.isSystemProtected === true ||
    priceList?.status === 'ARCHIVED' || priceList?.status === 'EXPIRED'

  // Identity-affecting fields are immutable after activation or adding items.
  const financialLocked = locked || (
    priceList !== null &&
    (priceList.status !== 'DRAFT' || priceList.itemCount > 0)
  )

  const set = <K extends keyof PriceListValues>(
    key: K, value: PriceListValues[K]
  ): void => {
    setValues((current) => ({ ...current, [key]: value }))
    setLocalError(null)
  }

  const save = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (locked || mutation.saving) return

    // Preserve exact persisted instants when a datetime-local field was not
    // modified; the HTML input only represents minutes, not seconds/millis.
    const from = priceList && (financialLocked ||
        startInput === localDate(priceList.effectiveFrom))
      ? priceList.effectiveFrom
      : isoDate(startInput)
    const until = priceList && endInput === localDate(priceList.effectiveUntil)
      ? priceList.effectiveUntil
      : isoDate(endInput)
    if (from === undefined || until === undefined ||
        (from !== null && until !== null && Date.parse(from) >= Date.parse(until))) {
      setLocalError('errors.invalidPeriod')
      return
    }

    const next: PriceListValues = {
      ...values,
      code: values.code.trim().toUpperCase(),
      name: values.name.trim(),
      description: nullable(values.description ?? ''),
      customerGroupKey: nullable(values.customerGroupKey ?? ''),
      contractReference: nullable(values.contractReference ?? ''),
      legalEntityId: nullable(values.legalEntityId ?? ''),
      effectiveFrom: from,
      effectiveUntil: until
    }

    const request = priceList
      ? { ...next, priceListId: priceList.id, version: priceList.version }
      : next
    const valid = priceList
      ? isUpdatePriceListRequest(request)
      : isCreatePriceListRequest(request)
    if (!valid) {
      setLocalError('errors.invalidRequest')
      return
    }

    try {
      const result = priceList
        ? await mutation.execute(() => priceListsApi.update({
            ...next, priceListId: priceList.id, version: priceList.version
          }))
        : await mutation.execute(() => priceListsApi.create(next))
      onSaved(result)
    } catch {
      // usePriceListMutation owns the server error.
    }
  }

  return (
    <form onSubmit={(event) => void save(event)} className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block">
          <span className={labelClass}>{t('fields.code')}</span>
          <input required minLength={2} maxLength={40}
            pattern="[A-Z][A-Z0-9_-]{1,39}" dir="ltr"
            disabled={financialLocked || mutation.saving}
            value={values.code}
            onChange={(event) => set('code', event.target.value.toUpperCase())}
            className={inputClass}/>
        </label>
        <label className="block">
          <span className={labelClass}>{t('fields.name')}</span>
          <input required minLength={1} maxLength={160}
            disabled={locked || mutation.saving}
            value={values.name}
            onChange={(event) => set('name', event.target.value)}
            className={inputClass}/>
        </label>
        <label className="block">
          <span className={labelClass}>{t('fields.type')}</span>
          <select value={values.type} disabled={financialLocked || mutation.saving}
            onChange={(event) => set('type', event.target.value as PriceListType)}
            className={inputClass}>
            {PRICE_LIST_TYPES.map((type) => (
              <option key={type} value={type}>{t(`types.${type}`)}</option>
            ))}
          </select>
        </label>
        <CurrencyPicker
          identityKey={identityKey}
          value={values.currencyCode || null}
          onChange={(code) => set('currencyCode', code ?? '')}
          required
          onlyActive={!financialLocked}
          disabled={financialLocked || mutation.saving}
          label={t('fields.currency')}
        />
        <label className="block">
          <span className={labelClass}>{t('fields.legalEntity')}</span>
          <input
            type="text" dir="ltr" maxLength={36}
            pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
            placeholder="UUID"
            disabled={financialLocked || mutation.saving}
            value={values.legalEntityId ?? ''}
            onChange={(event) => set('legalEntityId', event.target.value || null)}
            className={inputClass}/>
        </label>
        <label className="block">
          <span className={labelClass}>{t('fields.customerGroupKey')}</span>
          <input maxLength={120} disabled={financialLocked || mutation.saving}
            value={values.customerGroupKey ?? ''}
            onChange={(event) => set('customerGroupKey', nullable(event.target.value))}
            className={inputClass}/>
        </label>
        <label className="block">
          <span className={labelClass}>{t('fields.contractReference')}</span>
          <input maxLength={160} disabled={financialLocked || mutation.saving}
            value={values.contractReference ?? ''}
            onChange={(event) => set('contractReference', nullable(event.target.value))}
            className={inputClass}/>
        </label>
        <label className="block">
          <span className={labelClass}>{t('fields.priority')}</span>
          <input type="number" step={1} min={-100000} max={100000}
            disabled={locked || mutation.saving} value={values.priority}
            onChange={(event) => set('priority', Number(event.target.value))}
            className={inputClass}/>
        </label>
        <label className="block">
          <span className={labelClass}>{t('fields.unitPriceScale')}</span>
          <input type="number" required step={1} min={0} max={12}
            disabled={financialLocked || mutation.saving}
            value={values.unitPriceScale}
            onChange={(event) => set('unitPriceScale', Number(event.target.value))}
            className={inputClass}/>
        </label>
        <label className="block">
          <span className={labelClass}>{t('fields.roundingMode')}</span>
          <select value={values.roundingMode}
            disabled={financialLocked || mutation.saving}
            onChange={(event) => set('roundingMode', event.target.value as MoneyRoundingMode)}
            className={inputClass}>
            {MONEY_ROUNDING_MODES.map((mode) => (
              <option key={mode} value={mode}>{t(`rounding.${mode}`)}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={labelClass}>{t('fields.effectiveFrom')}</span>
          <input type="datetime-local" value={startInput}
            disabled={financialLocked || mutation.saving}
            onChange={(event) => setStartInput(event.target.value)}
            className={inputClass}/>
        </label>
        <label className="block">
          <span className={labelClass}>{t('fields.effectiveUntil')}</span>
          <input type="datetime-local" value={endInput}
            disabled={locked || mutation.saving}
            onChange={(event) => setEndInput(event.target.value)}
            className={inputClass}/>
        </label>
        <label className="block md:col-span-2">
          <span className={labelClass}>{t('fields.description')}</span>
          <textarea rows={3} maxLength={4000}
            disabled={locked || mutation.saving}
            value={values.description ?? ''}
            onChange={(event) => set('description', nullable(event.target.value))}
            className={`${inputClass} py-3`}/>
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex min-h-12 items-center gap-3 rounded-xl border border-line px-4 text-sm">
          <input type="checkbox" className="size-4 accent-brand"
            checked={values.isDefault}
            disabled={locked || mutation.saving}
            onChange={(event) => set('isDefault', event.target.checked)}/>
          {t('fields.isDefault')}
        </label>
        <label className="flex min-h-12 items-center gap-3 rounded-xl border border-line px-4 text-sm">
          <input type="checkbox" className="size-4 accent-brand"
            checked={values.taxIncluded}
            disabled={financialLocked || mutation.saving}
            onChange={(event) => set('taxIncluded', event.target.checked)}/>
          {t('fields.taxIncluded')}
        </label>
      </div>

      {(localError || mutation.error) && (
        <p role="alert" className="rounded-xl border border-line p-3 text-sm text-danger">
          {t(localError ?? mutation.error ?? 'errors.unknown')}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" onClick={onCancel} disabled={mutation.saving}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-5 text-sm">
          <X size={16} aria-hidden="true"/>{t('actions.cancel')}
        </button>
        {!locked && (
          <button type="submit" disabled={mutation.saving}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white disabled:opacity-50">
            <Save size={16} aria-hidden="true"/>
            {t(mutation.saving ? 'actions.saving' : 'actions.save')}
          </button>
        )}
      </div>
    </form>
  )
}
