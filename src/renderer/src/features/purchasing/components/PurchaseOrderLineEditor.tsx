// src/renderer/src/features/purchasing/components/PurchaseOrderLineEditor.tsx
import { useEffect, useRef, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PURCHASE_ORDER_METHODS } from '../../../../../shared/contracts/purchase-orders'
import type { PurchaseOrderLineDraft } from '../../../../../shared/contracts/purchase-orders'
import { isMatchingPurchaseUnits, parsePurchaseDecimal, validPurchaseUnitQuantity } from '../../../../../shared/contracts/purchase-order-options'
import type { PurchaseResourceOption, PurchaseUnitsRequest, PurchaseUnitOption } from '../../../../../shared/contracts/purchase-order-options'
import { isPurchaseCurrency, exactPurchaseSubtotalMinor } from '../../../../../shared/contracts/purchasing-validation'
import { findPresetUnit } from '../../../../../shared/contracts/product-presets'
import { formatPurchaseScaled, purchasingErrorKey, purchasingUiButton, purchasingUiControl } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchaseResourcePicker, { purchaseResourcesInvalidated, usePurchaseResources } from './PurchaseResourcePicker'

const pendingUnits = new Map<string, Promise<unknown>>()

function readUnits(identityKey: string, request: PurchaseUnitsRequest): Promise<unknown> {
  const key = JSON.stringify([identityKey, request])
  const existing = pendingUnits.get(key)
  if (existing) return existing
  const pending = window.api.rpc.invoke<unknown>(PURCHASE_ORDER_METHODS.UNITS, request)
  pendingUnits.set(key, pending)
  void pending.then(() => { if (pendingUnits.get(key) === pending) pendingUnits.delete(key) },
    () => { if (pendingUnits.get(key) === pending) pendingUnits.delete(key) })
  return pending
}

export interface PurchaseOrderLineEditorProps {
  readonly identityKey: string
  readonly scope: PurchasingBranchScope
  readonly lines: readonly PurchaseOrderLineDraft[]
  readonly disabled: boolean
  readonly maxLines?: number
  readonly baseCurrencyOnly?: boolean
  readonly onChange: (lines: readonly PurchaseOrderLineDraft[]) => void
}

export function newPurchaseOrderLine(): PurchaseOrderLineDraft {
  return { lineKey: crypto.randomUUID(), productId: '', productVariantId: null, unitId: '',
    currencyCode: '', orderedQuantityScaled: '', quantityScale: 0, baseQuantityScale: 0,
    conversionNumerator: '1', conversionDenominator: '1', unitPriceScaled: '', unitPriceScale: 0 }
}

const labels = {
  fa: { product: 'جنس', unit: 'واحد', quantity: 'مقدار', price: 'قیمت خرید واحد', total: 'مجموع', currency: 'ارز', choose: 'انتخاب کنید', invalid: 'مقدار معتبر وارد کنید.', noUnit: 'واحد معتبر خرید برای این جنس پیدا نشد.', invalidTotal: 'مقدار یا قیمت با دقت ارز سازگار نیست.' },
  ps: { product: 'جنس', unit: 'واحد', quantity: 'مقدار', price: 'د پېرلو واحد بیه', total: 'مجموعه', currency: 'اسعار', choose: 'وټاکئ', invalid: 'معتبر مقدار ولیکئ.', noUnit: 'د دې جنس لپاره د پېرلو معتبر واحد ونه موندل شو.', invalidTotal: 'مقدار یا بیه د اسعارو له دقت سره سمه نه ده.' },
  en: { product: 'Product', unit: 'Unit', quantity: 'Quantity', price: 'Purchase unit price', total: 'Subtotal', currency: 'Currency', choose: 'Select', invalid: 'Enter a valid quantity.', noUnit: 'No eligible purchase unit was found.', invalidTotal: 'Quantity or price is not compatible with currency precision.' }
} as const

function decimal(raw: string, scale: number): string {
  return raw === '' ? '' : formatPurchaseScaled(raw, scale)
}

function withUnit(line: PurchaseOrderLineDraft, unit: PurchaseUnitOption, raw: string): PurchaseOrderLineDraft {
  const quantity = parsePurchaseDecimal(raw, unit.quantityScale)
  return { ...line, unitId: unit.id, quantityScale: unit.quantityScale,
    baseQuantityScale: unit.baseQuantityScale, conversionNumerator: unit.numerator,
    conversionDenominator: unit.denominator, orderedQuantityScaled: quantity &&
      validPurchaseUnitQuantity(quantity.scaled, unit) ? quantity.scaled : '' }
}

interface RowProps {
  identityKey: string
  scope: PurchasingBranchScope
  line: PurchaseOrderLineDraft
  index: number
  baseCurrency: PurchaseResourceOption | undefined
  baseCurrencyOnly: boolean
  disabled: boolean
  removable: boolean
  onChange: (line: PurchaseOrderLineDraft) => void
  onRemove: () => void
}

function Line({ identityKey, scope, line, index, baseCurrency, baseCurrencyOnly, disabled, removable, onChange, onRemove }: RowProps) {
  const { t, i18n } = useTranslation('purchasing')
  const lang = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'
  const text = labels[lang]
  const [quantity, setQuantity] = useState(line.productId ? decimal(line.orderedQuantityScaled, line.quantityScale) : '1')
  const [price, setPrice] = useState(decimal(line.unitPriceScaled, line.unitPriceScale))
  const [reload, setReload] = useState(0)
  const [state, setState] = useState<{ key: string; items: readonly PurchaseUnitOption[]; error: string | null } | null>(null)
  const latest = useRef({ line, quantity, onChange, disabled })
  latest.current = { line, quantity, onChange, disabled }
  const key = JSON.stringify([identityKey, scope.legalEntityId, scope.branchId, line.productId, line.productVariantId, reload])
  const requestKey = line.productId && !disabled ? key : null
  const currentRequest = useRef(requestKey)
  currentRequest.current = requestKey
  useEffect(() => {
    if (disabled) return
    return window.api?.businessEvents?.subscribe(event => {
      if (purchaseResourcesInvalidated(event)) { pendingUnits.clear(); setReload(n => n + 1) }
    })
  }, [disabled])

  useEffect(() => {
    if (!requestKey) return
    let active = true
    const request: PurchaseUnitsRequest = { legalEntityId: scope.legalEntityId, branchId: scope.branchId,
      productId: line.productId, productVariantId: line.productVariantId }
    void readUnits(identityKey, request).then(value => {
      if (!active || currentRequest.current !== requestKey) return
      if (!isMatchingPurchaseUnits(value, request, identityKey.split(':')[0])) throw new Error('INVALID_RESPONSE')
      setState({ key: requestKey, items: value.items, error: null })
      const current = latest.current
      const preferred = value.items.filter(row => row.preferred)
      const automatic = preferred.length === 1 ? preferred[0] : value.items.length === 1 ? value.items[0] : null
      if (automatic && !current.disabled && !current.line.unitId && current.line.productId === request.productId &&
        current.line.productVariantId === request.productVariantId) {
        current.onChange(withUnit(current.line, automatic, current.quantity))
      }
    }).catch(error => { if (active) setState({ key: requestKey, items: [], error: purchasingErrorKey(error) }) })
    return () => { active = false }
  }, [requestKey, scope.legalEntityId, scope.branchId, line.productId, line.productVariantId, identityKey])

  const current = state?.key === key ? state : null
  const loading = requestKey !== null && current === null
  const units = current?.items ?? []
  const selected = units.find(row => row.id === line.unitId)
  const baseMatch = baseCurrency?.code === line.currencyCode ? baseCurrency : undefined
  const currencyLookup = usePurchaseResources(identityKey, !disabled && !baseCurrencyOnly && !baseMatch && isPurchaseCurrency(line.currencyCode)
    ? { ...scope, kind: 'CURRENCY', page: 1, pageSize: 1, search: '', selectedCode: line.currencyCode } : null)
  const currency = baseMatch ?? currencyLookup.items.find(row => row.code === line.currencyCode)
  const subtotal = currency?.minorUnits != null ? exactPurchaseSubtotalMinor(line.orderedQuantityScaled,
    line.quantityScale, line.unitPriceScaled, line.unitPriceScale, currency.minorUnits) : null
  const validUnit = selected && selected.quantityScale === line.quantityScale &&
    selected.baseQuantityScale === line.baseQuantityScale && selected.numerator === line.conversionNumerator &&
    selected.denominator === line.conversionDenominator
  const quantityValid = validUnit && validPurchaseUnitQuantity(line.orderedQuantityScaled, selected)

  return <fieldset disabled={disabled} className="space-y-2 rounded-app-md border border-line p-3">
    <legend className="px-2 text-sm font-medium">{t('fields.line')} {index + 1}</legend>
    <PurchaseResourcePicker key={JSON.stringify([identityKey, scope.legalEntityId, scope.branchId, line.lineKey])} identityKey={identityKey} scope={scope} kind="PRODUCT"
      label={text.product} value={line.productVariantId ?? line.productId} disabled={disabled} onSelect={row => {
        if (!row?.productId || (row.productId === line.productId && row.productVariantId === line.productVariantId)) return
        setQuantity('1'); setPrice('')
        onChange({ ...line, productId: row.productId, productVariantId: row.productVariantId, unitId: '',
          orderedQuantityScaled: '', quantityScale: 0, baseQuantityScale: 0,
          conversionNumerator: '1', conversionDenominator: '1', unitPriceScaled: '', unitPriceScale: 0 })
      }}/>
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      <label className="text-sm">{text.unit} *
        <select className={`${purchasingUiControl} rounded-app-md!`} value={validUnit ? line.unitId : ''} disabled={!line.productId || loading || !!current?.error}
          onChange={e => {
            const unit = units.find(row => row.id === e.target.value)
            if (!unit) return
            const next = withUnit(line, unit, quantity)
            if (unit.id !== line.unitId) { setPrice(''); onChange({ ...next, unitPriceScaled: '', unitPriceScale: 0 }) }
            else onChange(next)
          }}>
          <option value="">{text.choose}</option>
          {units.map(row => <option key={row.id} value={row.id}>{findPresetUnit(row.code)?.names[lang] ?? row.name}</option>)}
        </select>
      </label>
      <label className="text-sm">{text.quantity} *
        <input className={`${purchasingUiControl} rounded-app-md!`} inputMode="decimal" dir="ltr" maxLength={48} value={quantity}
          disabled={!validUnit} aria-invalid={!!quantity && !!validUnit && !quantityValid}
          onChange={e => { setQuantity(e.target.value); if (selected) onChange(withUnit(line, selected, e.target.value)) }}/>
      </label>
      <label className="text-sm">{text.price} *
        <input className={`${purchasingUiControl} rounded-app-md!`} inputMode="decimal" dir="ltr" maxLength={48} value={price} disabled={!currency}
          onChange={e => { setPrice(e.target.value); const parsed = parsePurchaseDecimal(e.target.value);
            onChange({ ...line, unitPriceScaled: parsed?.scaled ?? '', unitPriceScale: parsed?.scale ?? 0 }) }}/>
      </label>
      {baseCurrencyOnly ? <div className="text-sm">{text.currency} *
        <div className={`${purchasingUiControl} rounded-app-md!`}>{baseMatch ? <bdi>{baseMatch.code}</bdi> : '—'}</div>
      </div> : <PurchaseResourcePicker identityKey={identityKey} scope={scope} kind="CURRENCY"
        label={text.currency} value={line.currencyCode} disabled={disabled} onSelect={row => {
          if (!row || !isPurchaseCurrency(row.code) || row.code === line.currencyCode) return
          setPrice('')
          onChange({ ...line, currencyCode: row.code, unitPriceScaled: '', unitPriceScale: 0 })
        }}/>}
    </div>
    {loading && <p role="status" className="text-xs">{t('messages.loading')}</p>}
    {current?.error && <div className="flex items-center gap-2"><p role="alert" className="text-xs text-danger">{t(current.error)}</p>
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5!`} onClick={() => setReload(n => n + 1)}>{t('actions.refresh')}</button></div>}
    {current && !current.error && !units.length && <p role="status" className="text-xs">{text.noUnit}</p>}
    {validUnit && quantity && !quantityValid && <p role="alert" className="text-xs text-danger">{text.invalid}</p>}
    {quantityValid && price && currency && subtotal === null && <p role="alert" className="text-xs text-danger">{text.invalidTotal}</p>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm">{text.total}: <bdi className="font-semibold">{subtotal !== null && currency?.minorUnits != null
        ? `${formatPurchaseScaled(subtotal.toString(), currency.minorUnits)} ${currency.code}` : '—'}</bdi></span>
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={!removable || disabled} aria-label={t('actions.removeLine')} title={t('actions.removeLine')} onClick={onRemove}><Trash2 size={16} aria-hidden="true"/></button>
    </div>
  </fieldset>
}

export default function PurchaseOrderLineEditor({ identityKey, scope, lines, disabled, maxLines = 100, baseCurrencyOnly = false, onChange }: PurchaseOrderLineEditorProps) {
  const { t, i18n } = useTranslation('purchasing')
  const language = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'
  const currencyHint = {
    fa: 'حداکثر دو ارز در سفارش؛ ثبت مالی فعلاً فقط برای فاکتور تک‌ارزی به ارز پایه ممکن است.',
    ps: 'په امر کې تر دوو اسعارو؛ مالي ثبت اوس یوازې په بنسټیزو اسعارو د یوه اسعارو بیل لپاره ممکن دی.',
    en: 'At most two currencies per order. Financial posting currently requires a single-currency invoice in the base currency.'
  }[language]
  const currencies = usePurchaseResources(identityKey, { ...scope, kind: 'CURRENCY', page: 1, pageSize: 1, search: '', baseOnly: true })
  const baseCurrency = !currencies.loading && !currencies.error ? currencies.items[0] : undefined
  const latest = useRef(lines)
  latest.current = lines
  function update(next: readonly PurchaseOrderLineDraft[]): void {
    latest.current = next
    onChange(next)
  }
  useEffect(() => {
    if (disabled || !baseCurrency || !isPurchaseCurrency(baseCurrency.code)) return
    const current = latest.current
    if (!current.some(row => row.currencyCode === '')) return
    update(current.map(row => row.currencyCode === '' ? { ...row, currencyCode: baseCurrency.code } : row))
  }, [baseCurrency, disabled, lines])
  return <section className="space-y-3" aria-label={t('sections.orderLines')}>
    <div className="flex items-center justify-between gap-3">
      <h3 className="font-semibold">{t('sections.orderLines')}</h3>
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={disabled || lines.length >= maxLines}
        onClick={() => { if (latest.current.length < maxLines) update([...latest.current, newPurchaseOrderLine()]) }}><span className="inline-flex items-center gap-2"><Plus size={16} aria-hidden="true"/>{t('actions.addLine')}</span></button>
    </div>
    {!baseCurrencyOnly && <p className="text-xs text-content-secondary">{currencyHint}</p>}
    {baseCurrencyOnly && !currencies.loading && !currencies.error && !baseCurrency &&
      <p role="alert" className="text-sm text-danger">{t('messages.noRecords')}</p>}
    {currencies.loading && <p role="status" className="text-xs">{t('messages.loading')}</p>}
    {currencies.error && <div className="flex items-center gap-2"><p role="alert" className="text-xs text-danger">{t(currencies.error)}</p>
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5!`} onClick={currencies.refresh}>{t('actions.refresh')}</button></div>}
    {lines.map((line, index) => <Line key={JSON.stringify([identityKey, scope.legalEntityId, scope.branchId, line.lineKey])} identityKey={identityKey} scope={scope} line={line} index={index}
      baseCurrency={baseCurrency} baseCurrencyOnly={baseCurrencyOnly} disabled={disabled} removable={lines.length > 1}
      onChange={value => update(latest.current.map(row => row.lineKey === value.lineKey ? value : row))}
      onRemove={() => update(latest.current.filter(row => row.lineKey !== line.lineKey))}/>)}
  </section>
}
