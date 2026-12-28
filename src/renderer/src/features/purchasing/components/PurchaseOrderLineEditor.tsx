import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/purchasing/components/PurchaseOrderLineEditor.tsx
import { useEffect, useRef, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PURCHASE_ORDER_METHODS } from '../../../../../shared/contracts/purchase-orders'
import type { PurchaseOrderLineDraft } from '../../../../../shared/contracts/purchase-orders'
import { isMatchingPurchaseUnits, parsePurchaseDecimal, validPurchaseUnitQuantity, isMatchingPurchaseLineQuote } from '../../../../../shared/contracts/purchase-order-options'
import type { PurchaseResourceOption, PurchaseUnitsRequest, PurchaseUnitOption, PurchaseLineQuoteRequest } from '../../../../../shared/contracts/purchase-order-options'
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
  readonly singleCurrency?: boolean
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
  const [quantity, setQuantity] = useState(line.orderedQuantityScaled ? decimal(line.orderedQuantityScaled, line.quantityScale) : '1')
  const [price, setPrice] = useState(decimal(line.unitPriceScaled, line.unitPriceScale))
  const [quoteError,setQuoteError]=useState<string|null>(null)
  const [quoteRevision,setQuoteRevision]=useState(0)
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
  const subtotal = currency?.minorUnits != null && line.unitPriceScaled!=='' ? exactPurchaseSubtotalMinor(line.orderedQuantityScaled,
    line.quantityScale, line.unitPriceScaled, line.unitPriceScale, currency.minorUnits) : null
  const validUnit = selected && selected.quantityScale === line.quantityScale &&
    selected.baseQuantityScale === line.baseQuantityScale && selected.numerator === line.conversionNumerator &&
    selected.denominator === line.conversionDenominator
  const quantityValid = validUnit && validPurchaseUnitQuantity(line.orderedQuantityScaled, selected)

  const target=validUnit?{productId:line.productId,productVariantId:line.productVariantId,unitId:line.unitId}:undefined
  const tr=(fa:string,ps:string,en:string)=>lang==='fa'?fa:lang==='ps'?ps:en
  const quoteRequest:PurchaseLineQuoteRequest|null=!disabled&&quantityValid&&line.priceSelectionMode==='LIST'&&line.priceListId&&currency?
    {...scope,line:{...line,unitPriceScaled:'0',unitPriceScale:0}}:null
  const quoteKey=quoteRequest?JSON.stringify(quoteRequest):null
  useEffect(()=>{
    if(!quoteKey)return
    let active=true
    setQuoteError(null)
    const input=JSON.parse(quoteKey) as PurchaseLineQuoteRequest
    const timer=window.setTimeout(()=>{
      void window.api.rpc.invoke<unknown>(PURCHASE_ORDER_METHODS.QUOTE,input).then(value=>{
        if(!active)return
        if(!isMatchingPurchaseLineQuote(value,input,identityKey.split(':')[0]))throw new Error('INVALID_RESPONSE')
        const now=latest.current
        if(now.disabled||now.line.priceListId!==input.line.priceListId||now.line.lineKey!==input.line.lineKey||
          now.line.orderedQuantityScaled!==input.line.orderedQuantityScaled||now.line.unitId!==input.line.unitId||
          now.line.currencyCode!==input.line.currencyCode||now.line.productId!==input.line.productId||
          now.line.productVariantId!==input.line.productVariantId||now.line.warehouseId!==input.line.warehouseId)return
        if(now.line.unitPriceScaled!==value.unitPriceScaled||now.line.unitPriceScale!==value.unitPriceScale)
          now.onChange({...now.line,unitPriceScaled:value.unitPriceScaled,unitPriceScale:value.unitPriceScale})
      }).catch(err=>{if(active){setQuoteError(purchasingErrorKey(err));const now=latest.current;if(now.line.priceSelectionMode==='LIST'&&now.line.unitPriceScaled!=='')now.onChange({...now.line,unitPriceScaled:'',unitPriceScale:0})}})
    },250)
    return()=>{active=false;window.clearTimeout(timer)}
  },[quoteKey,identityKey,quoteRevision])
  function resetPrice(next:PurchaseOrderLineDraft){
    setPrice('')
    const {warehouseId:_warehouse,priceSelectionMode:_mode,...rest}=next
    onChange({...rest,priceListId:null,unitPriceScaled:'',unitPriceScale:0})
  }
  return <fieldset disabled={disabled} className="space-y-2 rounded-app-md border border-line p-3">
    <legend className="px-2 text-sm font-medium">{t('fields.line')} {index + 1}</legend>
    <PurchaseResourcePicker key={JSON.stringify([identityKey, scope.legalEntityId, scope.branchId, line.lineKey])} identityKey={identityKey} scope={scope} kind="PRODUCT"
      label={text.product} value={line.productVariantId ?? line.productId} disabled={disabled} onSelect={row => {
        if (!row?.productId || (row.productId === line.productId && row.productVariantId === line.productVariantId)) return
        setQuantity('1'); setPrice('')
        resetPrice({ ...line, productId: row.productId, productVariantId: row.productVariantId, unitId: '',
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
            if (unit.id !== line.unitId) resetPrice(next)
            else onChange(next)
          }}>
          <option value="">{text.choose}</option>
          {units.map(row => <option key={row.id} value={row.id}>{findPresetUnit(row.code)?.names[lang] ?? row.name}</option>)}
        </select>
      </label>
      <label className="text-sm">{text.quantity} *
        <input className={`${purchasingUiControl} rounded-app-md!`} inputMode="decimal" dir="ltr" maxLength={48} value={quantity}
          disabled={!validUnit} aria-invalid={!!quantity && !!validUnit && !quantityValid}
          onChange={e => { setQuantity(e.target.value); if (selected) {const next=withUnit(line,selected,e.target.value);onChange(line.priceSelectionMode==='LIST'?{...next,unitPriceScaled:'',unitPriceScale:0}:next)} }}/>
      </label>
      <PurchaseResourcePicker identityKey={identityKey} scope={scope} kind="WAREHOUSE" label={tr('گدام مقصد','د مقصد ګدام','Receiving warehouse')} value={line.warehouseId??''} priceTarget={target} disabled={disabled||!target} onSelect={row=>{if(row)onChange({...line,warehouseId:row.id})}}/>
      <div className="space-y-1">
        <PurchaseResourcePicker identityKey={identityKey} scope={scope} kind="PRICE_LIST" label={tr('لیست قیمت','د بیو لېست','Price list')} value={line.priceListId??''} customOption={{label:tr('تخفیف / قیمت اختصاصی','تخفیف / ځانګړې بیه','Discount / custom price'),selected:line.priceSelectionMode==='MANUAL',onSelect:()=>{setPrice('');onChange({...line,priceListId:null,priceSelectionMode:'MANUAL',unitPriceScaled:'',unitPriceScale:0})}}} priceTarget={target} currencyFilter={baseCurrencyOnly?baseCurrency?.code:undefined} disabled={disabled||!target||(baseCurrencyOnly&&!baseCurrency)} onSelect={row=>{if(!row?.currencyCode)return;setPrice('');onChange({...line,currencyCode:row.currencyCode,priceListId:row.id,priceSelectionMode:'LIST',unitPriceScaled:'',unitPriceScale:0})}}/>

      </div>
      <label className="text-sm">{text.price} *
        <input className={`${purchasingUiControl} rounded-app-md!`} inputMode="decimal" dir="ltr" maxLength={48} value={line.priceSelectionMode==='LIST'?decimal(line.unitPriceScaled,line.unitPriceScale):price} readOnly={line.priceSelectionMode==='LIST'} disabled={!currency||!target||line.priceSelectionMode===undefined}
          onChange={e => { if(line.priceSelectionMode==='LIST')return; setPrice(e.target.value); const parsed = parsePurchaseDecimal(e.target.value);
            onChange({ ...line, unitPriceScaled: parsed?.scaled ?? '', unitPriceScale: parsed?.scale ?? 0 }) }}/>
      </label>
      {baseCurrencyOnly || line.priceSelectionMode !== 'MANUAL' ? <div className="text-sm">{text.currency} *
        <div className={`${purchasingUiControl} rounded-app-md!`}>{line.currencyCode ? <bdi>{line.currencyCode}</bdi> : '—'}</div>
      </div> : <PurchaseResourcePicker identityKey={identityKey} scope={scope} kind="CURRENCY"
        label={text.currency} value={line.currencyCode} disabled={disabled||line.priceSelectionMode!=='MANUAL'} onSelect={row => {
          if (!row || !isPurchaseCurrency(row.code) || row.code === line.currencyCode) return
          setPrice('')
          onChange({ ...line, currencyCode: row.code, priceListId:null,priceSelectionMode:'MANUAL',unitPriceScaled: '', unitPriceScale: 0 })
        }}/>}
    </div>
    {quoteError&&line.priceSelectionMode==='LIST'&&<div role="alert" className="flex items-center gap-2 text-xs text-danger">{t(quoteError)}<button type="button" className={purchasingUiButton} onClick={()=>setQuoteRevision(n=>n+1)}>{t('actions.refresh')}</button></div>}
    {loading && <p role="status" className="text-xs">{t('messages.loading')}</p>}
    {current?.error && <div className="flex items-center gap-2"><p role="alert" className="text-xs text-danger">{t(current.error)}</p>
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} onClick={() => setReload(n => n + 1)}>{t('actions.refresh')}</button></div>}
    {current && !current.error && !units.length && <p role="status" className="text-xs">{text.noUnit}</p>}
    {validUnit && quantity && !quantityValid && <p role="alert" className="text-xs text-danger">{text.invalid}</p>}
    {quantityValid && line.unitPriceScaled && currency && subtotal === null && <p role="alert" className="text-xs text-danger">{text.invalidTotal}</p>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm">{text.total}: <bdi className="font-semibold">{subtotal !== null && currency?.minorUnits != null
        ? `${formatDisplayScaled(subtotal.toString(), currency.minorUnits)} ${currency.code}` : '—'}</bdi></span>
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={!removable || disabled} aria-label={t('actions.removeLine')} title={t('actions.removeLine')} onClick={onRemove}><Trash2 size={16} aria-hidden="true"/></button>
    </div>
  </fieldset>
}

export default function PurchaseOrderLineEditor({ identityKey, scope, lines, disabled, maxLines = 100, baseCurrencyOnly = false, singleCurrency = false, onChange }: PurchaseOrderLineEditorProps) {
  const { t, i18n } = useTranslation('purchasing')
  const language = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'
  const currencyHint = {
    fa: 'حداکثر دو ارز در سفارش؛ ثبت مالی برای فاکتور تک‌ارزی ممکن است.',
    ps: 'په امر کې تر دوو اسعارو؛ مالي ثبت د یوه اسعارو بیل لپاره ممکن دی.',
    en: 'At most two currencies per order. Financial posting requires a single-currency invoice.'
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
    const defaultCode = singleCurrency ? current.find(row => isPurchaseCurrency(row.currencyCode))?.currencyCode ?? baseCurrency.code : baseCurrency.code
    update(current.map(row => row.currencyCode === '' ? { ...row, currencyCode: defaultCode } : row))
  }, [baseCurrency, disabled, lines, singleCurrency])
  return <section className="space-y-3" aria-label={t('sections.orderLines')}>
    <div className="flex items-center justify-between gap-3">
      <h3 className="font-semibold">{t('sections.orderLines')}</h3>
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={disabled || lines.length >= maxLines}
        onClick={() => { if (latest.current.length < maxLines) update([...latest.current, newPurchaseOrderLine()]) }}><span className="inline-flex items-center gap-2"><Plus size={16} aria-hidden="true"/>{t('actions.addLine')}</span></button>
    </div>
    {singleCurrency && new Set(lines.filter(row => row.productId && row.priceSelectionMode && row.currencyCode).map(row => row.currencyCode)).size > 1 && <p role="alert" className="text-xs text-danger">{language === 'fa' ? 'تمام اقلام فاکتور باید به یک ارز باشند.' : language === 'ps' ? 'د بیل ټول توکي باید په یوه اسعارو وي.' : 'All invoice lines must use the same currency.'}</p>}
    {!baseCurrencyOnly && !singleCurrency && <p className="text-xs text-content-secondary">{currencyHint}</p>}
    {baseCurrencyOnly && !currencies.loading && !currencies.error && !baseCurrency &&
      <p role="alert" className="text-sm text-danger">{t('messages.noRecords')}</p>}
    {currencies.loading && <p role="status" className="text-xs">{t('messages.loading')}</p>}
    {currencies.error && <div className="flex items-center gap-2"><p role="alert" className="text-xs text-danger">{t(currencies.error)}</p>
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} onClick={currencies.refresh}>{t('actions.refresh')}</button></div>}
    {lines.map((line, index) => <Line key={JSON.stringify([identityKey, scope.legalEntityId, scope.branchId, line.lineKey])} identityKey={identityKey} scope={scope} line={line} index={index}
      baseCurrency={baseCurrency} baseCurrencyOnly={baseCurrencyOnly} disabled={disabled} removable={lines.length > 1}
      onChange={value => update(latest.current.map(row => row.lineKey === value.lineKey ? value : row))}
      onRemove={() => update(latest.current.filter(row => row.lineKey !== line.lineKey))}/>)}
  </section>
}
