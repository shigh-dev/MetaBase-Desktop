// src/renderer/src/features/sales/components/DirectSalesForm.tsx
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SALES_ORDER_METHODS, isCreateSalesOrderRequest } from '../../../../../shared/contracts/sales/sales-orders'
import type { SalesOrderLineDraft } from '../../../../../shared/contracts/sales/sales-orders'
import { isMatchingSalesLineQuote } from '../../../../../shared/contracts/sales/sales-order-options'
import { SALES_DIRECT_METHODS, isDirectSaleRequest, isMatchingDirectSaleResult } from '../../../../../shared/contracts/sales/sales-direct'
import type { DirectSaleMode, DirectSaleRequest, DirectSaleResult, DirectSaleExpectedLine } from '../../../../../shared/contracts/sales/sales-direct'
import { SALES_RPC_ERROR_CODES } from '../../../../../shared/contracts/rpc'
import { STOCK_BALANCE_METHODS } from '../../../../../shared/contracts/stock-balances'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import { formatSalesScaled, salesErrorKey, salesUiButton, salesUiCard, salesUiControl } from '../hooks/useSalesOrderResources'
import SalesCustomerPicker from './SalesCustomerPicker'
import type { SalesCustomerAccess } from './SalesCustomerPicker'
import SalesResourcePicker, {
  SalesLineEditor, directStockRequest, ordinarySalesStock,
  salesStockEnough, validSalesStockResponse
} from './SalesResourcePicker'
import { parseLaborMinor } from '../../../../../shared/contracts/invoice-labor'
import { parseSalesReceiptAmount } from './SalesSettlementPanel'

interface Props {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly customerAccess: SalesCustomerAccess
  readonly canSell: boolean
  readonly canCollect: boolean
  readonly canSetupAccounting: boolean
  readonly canSetupReceipt: boolean
  readonly onPosted: (result: DirectSaleResult) => void
}

const MAX_INT64 = 9223372036854775807n

function blank(priceListId?: string, currencyCode = 'AFN'): SalesOrderLineDraft {
  return {
    lineKey: crypto.randomUUID(), productId: '', productVariantId: '', unitId: '',
    currencyCode, priceListId:priceListId??null, orderedQuantityScaled: '', quantityScale: 0,
    baseQuantityScale: 0, conversionNumerator: '1', conversionDenominator: '1'
  }
}

async function runLimited<T>(items: readonly T[], operation: (item: T) => Promise<void>, current: () => boolean): Promise<void> {
  for (let start = 0; start < items.length; start += 3) {
    if (!current()) return
    await Promise.all(items.slice(start, start + 3).map(operation))
  }
}

export default function DirectSalesForm(props: Props): React.JSX.Element {
  return <Form key={`${props.identityKey}:${props.scope.legalEntityId}:${props.scope.branchId}:${props.customerAccess.tenantId}`} {...props}/>
}

function Form({identityKey, scope, customerAccess, canSell, canCollect,
  canSetupAccounting, canSetupReceipt, onPosted}: Props): React.JSX.Element {
  const {t, i18n} = useTranslation('sales')
  const tr = (fa: string, ps: string, en: string): string =>
    i18n.language.startsWith('ps') ? ps : i18n.language.startsWith('en') ? en : fa
  const [customer, setCustomer] = useState('')
  const [validated, setValidated] = useState('')
  const [warehouse, setWarehouse] = useState('')
  const [priceList,setPriceList]=useState<{id:string;currencyCode:string}|null>(null)
  const [lines, setLines] = useState<SalesOrderLineDraft[]>(() => [blank()])
  const [mode, setMode] = useState<DirectSaleMode>(() => canCollect ? 'FULL' : 'CREDIT')
  const [amount, setAmount] = useState('')
  const [laborInput, setLaborInput] = useState('')
  const [quote, setQuote] = useState<{
    totalMinor: string; laborMinor: string; minorUnits: number; currencyCode: string; expectedLines: DirectSaleExpectedLine[]
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copyFailed, setCopyFailed] = useState(false)
  const [retry, setRetry] = useState<DirectSaleRequest | null>(null)
  const [result, setResult] = useState<DirectSaleResult | null>(null)
  const pending = useRef(false)
  const quoteRevision = useRef(0)
  const mounted = useRef(false)
  const activePermission = useRef(canSell)
  activePermission.current = canSell

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    if (!canCollect && mode !== 'CREDIT' && !retry) {
      setMode('CREDIT')
      setAmount('')
    }
  }, [canCollect, mode, retry])

  const edit = canSell && !busy && !retry && !result
  const paymentAllowed = (retry?.mode ?? mode) === 'CREDIT' || canCollect
  const setupAllowed = canSetupAccounting && ((retry?.mode ?? mode) === 'CREDIT' || canSetupReceipt)
  const ready = customerAccess.canView && !!customer && validated === customer && !!warehouse && !!priceList

  function invalidate(): void {
    quoteRevision.current += 1
    setQuote(null)
    setAmount('')
    setError(null)
  }

  function order() {
    return {
      ...scope, customerPartyId: customer, fulfillmentWarehouseId: warehouse,
      allowPartialDelivery: false as const, lines, idempotencyKey: crypto.randomUUID()
    }
  }

  async function run(operation: () => Promise<void>): Promise<void> {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError(null)
    setCopyFailed(false)
    try {
      await operation()
    } catch (reason: unknown) {
      if (!mounted.current) return
      const local = reason instanceof Error ? reason.message : null
      setError(local === 'STOCK_INSUFFICIENT' || local === 'STOCK_UNVERIFIED'
        ? local : salesErrorKey(reason))
    } finally {
      pending.current = false
      if (mounted.current) setBusy(false)
    }
  }

  async function calculate(): Promise<void> {
    if (!edit || !ready || pending.current) return
    invalidate()
    const revision = quoteRevision.current
    const current = () => mounted.current && activePermission.current && quoteRevision.current === revision
    await run(async () => {
      const draft = order()
      if (!isCreateSalesOrderRequest(draft) || draft.lines.length > 50 ||
        draft.lines.some(line => !line.priceListId || line.currencyCode !== draft.lines[0].currencyCode ||
          line.conversionNumerator !== '1' || line.conversionDenominator !== '1')) {
        throw new Error('INVALID_FORM')
      }
      const demand = new Map<string, SalesOrderLineDraft>()
      for (const line of draft.lines) {
        const key = JSON.stringify([line.productId, line.productVariantId, line.unitId])
        const previous = demand.get(key)
        const scale = Math.max(previous?.quantityScale ?? 0, line.quantityScale)
        const total = BigInt(line.orderedQuantityScaled) * 10n ** BigInt(scale - line.quantityScale) +
          (previous ? BigInt(previous.orderedQuantityScaled) * 10n ** BigInt(scale - previous.quantityScale) : 0n)
        if (total > MAX_INT64) throw new Error('STOCK_INSUFFICIENT')
        demand.set(key, {...line, quantityScale: scale, orderedQuantityScaled: total.toString()})
      }
      await runLimited([...demand.values()], async line => {
        const request = directStockRequest(scope, warehouse, line)
        const response: unknown = await window.api.rpc.invoke(STOCK_BALANCE_METHODS.LIST, request)
        if (!validSalesStockResponse(response, request, customerAccess.tenantId)) {
          throw new Error('INVALID_RESPONSE')
        }
        if (response.total === 0) throw new Error('STOCK_INSUFFICIENT')
        const stock = ordinarySalesStock(response, line.unitId)
        if (!stock) throw new Error('STOCK_UNVERIFIED')
        if (!salesStockEnough(stock, line)) throw new Error('STOCK_INSUFFICIENT')
      }, current)
      if (!current()) return
      const expectedLines: DirectSaleExpectedLine[] = []
      let total = 0n
      let minorUnits: number | null = null
      for (let start = 0; start < draft.lines.length; start += 3) {
        if (!current()) return
        const responses = await Promise.all(draft.lines.slice(start, start + 3).map(async line => {
          const request = {...scope, line}
          const response: unknown = await window.api.rpc.invoke(SALES_ORDER_METHODS.QUOTE, request)
          if (!isMatchingSalesLineQuote(response, request, customerAccess.tenantId)) {
            throw new Error('INVALID_RESPONSE')
          }
          return response
        }))
        for (const response of responses) {
          if (minorUnits !== null && minorUnits !== response.minorUnits) throw new Error('INVALID_RESPONSE')
          minorUnits = response.minorUnits
          expectedLines.push({
            lineKey: response.line.lineKey, fxRateReference:response.fxRateReference, priceListId: response.priceListId, priceListItemId: response.priceListItemId,
            unitPriceScaled: response.unitPriceScaled, unitPriceScale: response.unitPriceScale, grossAmountMinor: response.grossAmountMinor
          })
          total += BigInt(response.grossAmountMinor)
          if (total > MAX_INT64) throw new Error('INVALID_FORM')
        }
      }
      if (total <= 0n || minorUnits === null) throw new Error('INVALID_FORM')
      const fee = parseLaborMinor(laborInput, minorUnits)
      if (fee === null || total + fee > MAX_INT64) throw new Error('INVALID_FORM')
      total += fee
      if (current()) {
        setQuote({totalMinor: total.toString(), laborMinor: fee.toString(), minorUnits, currencyCode: draft.lines[0].currencyCode, expectedLines})
      }
    })
  }

  const minor = mode === 'CREDIT' ? '0' : mode === 'FULL' ? quote?.totalMinor ?? null :
    quote ? parseSalesReceiptAmount(amount, quote.minorUnits) : null
  const valid = paymentAllowed && !!quote && minor !== null &&
    (mode === 'CREDIT' ? minor === '0' : mode === 'FULL' ? minor === quote.totalMinor :
      BigInt(minor) > 0n && BigInt(minor) < BigInt(quote.totalMinor))

  async function submit(): Promise<void> {
    if (!canSell || busy || pending.current || result || !paymentAllowed ||
      (!retry && (!valid || !quote || minor === null || !ready))) return
    const request: DirectSaleRequest | null = retry ?? (quote && minor !== null ? {
      order: order(), currencyCode: quote.currencyCode, expectedTotalMinor: quote.totalMinor,
      receivedMinor: minor, ...(quote.laborMinor !== '0' ? { labor: { currencyCode: quote.currencyCode, amountMinor: quote.laborMinor } } : {}), expectedLines: quote.expectedLines, mode, confirmed: true, allowSetup: setupAllowed
    } : null)
    if (!request || !isDirectSaleRequest(request)) {
      setError('errors.invalidForm')
      return
    }
    await run(async () => {
      setRetry(request)
      let response: unknown
      try {
        response = await window.api.rpc.invoke(SALES_DIRECT_METHODS.EXECUTE, request)
      } catch (caught: unknown) {
        const key = salesErrorKey(caught)
        if (mounted.current && SALES_RPC_ERROR_CODES.some(code => key === `errors.${code}`)) {
          // The backend issues these codes only for failures with a rejected transaction.
          setRetry(null)
          invalidate()
        }
        throw caught
      }
      if (!isMatchingDirectSaleResult(response, request)) throw new Error('INVALID_RESPONSE')
      if (mounted.current) {
        setResult(response)
        setRetry(null)
      }
    })
  }

  const diagnostic = `${SALES_DIRECT_METHODS.EXECUTE} · ${error?.replace(/^errors\./, '') ?? ''}`
  const stockError = error === 'STOCK_INSUFFICIENT' ? tr(
    'موجودی قابل فروش گدام کافی نیست؛ مقدار یا گدام را اصلاح کنید.',
    'په ګدام کې د پلور وړ زېرمه کافي نه ده؛ مقدار یا ګدام بدل کړئ.',
    'Insufficient stock. Reduce the quantity or select another warehouse.'
  ) : error === 'STOCK_UNVERIFIED' ? tr(
    'موجودی این کالا یا واحد قابل تأیید نیست؛ گردش گدام را بررسی کنید.',
    'د توکي یا واحد زېرمه نه شي تاییدېدای؛ د ګدام حرکتونه وګورئ.',
    'Stock cannot be verified for this product and unit. Check warehouse movements.'
  ) : null

  return <section className={`${salesUiCard} mb-panel p-3! space-y-3`}>
    <h3 className="font-semibold">{tr('فروش مستقیم', 'مستقیم پلور', 'Direct sale')}</h3>
    <div className="grid gap-3 sm:grid-cols-2">
      <SalesResourcePicker identityKey={identityKey} tenantId={customerAccess.tenantId} scope={scope}
        kind="PRICE_LIST" label={t('fields.priceList')} value={priceList?.id??''} disabled={!edit}
        onSelect={row=>{if(!row.currencyCode||row.id===priceList?.id)return;setPriceList({id:row.id,currencyCode:row.currencyCode});setLaborInput('');setLines([blank(row.id,row.currencyCode)]);invalidate()}}/>
      <SalesCustomerPicker access={customerAccess} value={customer} disabled={!edit}
        onValidated={setValidated} onChange={id => { setCustomer(id); setValidated(''); invalidate() }}/>
      <SalesResourcePicker identityKey={identityKey} tenantId={customerAccess.tenantId}
        scope={scope} kind="WAREHOUSE" label={tr('گدام فروش', 'د پلور ګدام', 'Sales warehouse')}
        value={warehouse} disabled={!edit||!priceList} onSelect={row => {if(row.id===warehouse)return;setWarehouse(row.id);setLines([blank(priceList?.id,priceList?.currencyCode)]);invalidate()}}/>
    </div>
    <div className="space-y-3">
      {lines.map((line, index) => <SalesLineEditor key={line.lineKey} identityKey={identityKey}
        tenantId={customerAccess.tenantId} scope={scope} warehouseId={warehouse}
        line={line} index={index} disabled={!edit||!priceList||!warehouse} canRemove={lines.length > 1}
        onChange={updated => {
          setLines(old => old.map(item => item.lineKey === updated.lineKey ? updated : item))
          invalidate()
        }}
        onRemove={() => {setLines(old => old.filter(item => item.lineKey !== line.lineKey)); invalidate()}}/>) }
    </div>
    <label className="block text-sm">{t('labor.optional')} {priceList?.currencyCode ?? ''}
      <input className={`${salesUiControl} rounded-app-md!`} inputMode="decimal" dir="ltr" maxLength={30} placeholder="0" disabled={!edit || !priceList} value={laborInput} onChange={e=>{setLaborInput(e.target.value);invalidate()}}/>
    </label>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={!edit || !priceList || !warehouse || lines.length >= 50}
        onClick={() => {setLines(old => [...old, blank(priceList?.id,priceList?.currencyCode)]); invalidate()}}>
        {tr('افزودن قلم', 'توکی زیاتول', 'Add item')}
      </button>
      <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={!edit || !ready}
        onClick={() => void calculate()}>{tr('محاسبه مجموع', 'ټول مبلغ حسابول', 'Calculate total')}</button>
    </div>
    {busy && <p role="status" aria-live="polite" className="text-sm text-content-secondary">
      {tr('در حال بررسی یا ثبت…', 'کتنه یا ثبت روان دی…', 'Checking or posting…')}
    </p>}
    {quote && <div className="space-y-3 rounded-app-md border border-line bg-surface-secondary/50 p-3">
      {quote.laborMinor !== '0' && <p className="flex justify-between gap-2 text-sm"><span>{t('labor.label')}</span><bdi>{formatSalesScaled(quote.laborMinor,quote.minorUnits)} {quote.currencyCode}</bdi></p>}
      <p className="text-xl font-semibold tabular-nums"><bdi>{formatSalesScaled(quote.totalMinor, quote.minorUnits)} {quote.currencyCode}</bdi></p>
      <label className="block text-sm">{tr('نوع پرداخت', 'د تادیې ډول', 'Payment mode')}
        <select className={`${salesUiControl} rounded-app-md!`} disabled={!edit} value={mode}
          onChange={event => {
            const value = event.target.value
            if (value === 'FULL' || value === 'PARTIAL' || value === 'CREDIT') {
              setMode(value); setAmount('')
            }
          }}>
          <option value="FULL" disabled={!canCollect}>{tr('نقدی کامل', 'بشپړ نقدي', 'Full cash')}</option>
          <option value="PARTIAL" disabled={!canCollect}>{tr('نقدی جزئی', 'جزوي نقدي', 'Partial cash')}</option>
          <option value="CREDIT">{tr('نسیه', 'پور', 'Credit')}</option>
        </select>
      </label>
      {!paymentAllowed && <p role="alert" className="text-sm text-danger">{tr(
        'برای دریافت نقدی مجوز ثبت دریافت وجه لازم است؛ فروش نسیه همچنان قابل انتخاب است.',
        'د نقدي پیسو ترلاسه کولو اجازه اړینه ده؛ پور پلور لا هم ټاکل کېدای شي.',
        'Cash receipt permission is required for cash sale; credit sale remains available.'
      )}</p>}
      {mode !== 'CREDIT' && <label className="block text-sm">
        {tr('مبلغ دریافت‌شده', 'ترلاسه شوې پیسې', 'Cash received')}
        <input className={`${salesUiControl} rounded-app-md!`} inputMode="decimal" dir="ltr" disabled={!edit || !canCollect}
          value={mode==='FULL'?formatSalesScaled(quote.totalMinor,quote.minorUnits):amount} readOnly={mode==='FULL'} onChange={event => setAmount(event.target.value)}/>
      </label>}
      {valid && minor !== null && <p className="text-sm">{tr('مانده بدهی', 'پاتې پور', 'Outstanding')}:{' '}
        <bdi>{formatSalesScaled((BigInt(quote.totalMinor) - BigInt(minor)).toString(), quote.minorUnits)} {quote.currencyCode}</bdi>
      </p>}
    </div>}
    {error && <div role="alert" aria-live="assertive" className="space-y-2 text-sm text-danger">
      <p>{stockError ?? t(error, {defaultValue: t('errors.INTERNAL_ERROR', {defaultValue: 'Operation failed.'})})}</p>
      <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} onClick={() => {
        if (!navigator.clipboard) {setCopyFailed(true); return}
        void navigator.clipboard.writeText(diagnostic).then(() => setCopyFailed(false)).catch(() => setCopyFailed(true))
      }}>{tr('کپی کد خطا', 'د تېروتنې کوډ کاپي', 'Copy error code')}</button>
      {copyFailed && <input readOnly className={`${salesUiControl} rounded-app-md!`} dir="ltr" value={diagnostic}
        onFocus={event => event.currentTarget.select()}/>} 
    </div>}
    {retry && <p role="status" className="text-sm text-content-secondary">{tr(
      'نتیجه ثبت هنوز قطعی نیست. فقط همان درخواست را تکرار کنید؛ فروش تازه ایجاد نکنید.',
      'د ثبت پایله لا نه ده معلومه؛ هماغه غوښتنه بیا واستوئ، نوی پلور مه جوړوئ.',
      'Posting outcome is uncertain. Retry only the identical request, not a new sale.'
    )}</p>}
    {result ? <div role="status" className="space-y-2 text-sm">
      <p>{tr('فروش ثبت شد', 'پلور ثبت شو', 'Sale posted')} ·{' '}
        <bdi>{result.invoiceCode} / {result.journalCode} {result.receiptCode ?? ''}</bdi></p>
      <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} onClick={() => onPosted(result)}>
        {tr('نمایش فاکتور', 'بل وګورئ', 'View invoice')}
      </button>
    </div> : <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`}
      disabled={!canSell || !paymentAllowed || busy || (!retry && (!valid || !ready))}
      onClick={() => void submit()}>{busy ? tr('در حال پردازش', 'پروسس روان دی', 'Processing') : retry ?
        tr('تکرار همان درخواست', 'هماغه غوښتنه بیا واستوئ', 'Retry same request') :
        tr('ثبت نهایی فروش', 'پلور ثبتول', 'Post sale')}</button>}
  </section>
}
