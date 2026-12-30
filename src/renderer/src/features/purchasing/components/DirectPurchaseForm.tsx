import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/purchasing/components/DirectPurchaseForm.tsx
import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, ChevronLeft, PackagePlus, ShoppingCart, Wallet } from 'lucide-react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { PURCHASE_DIRECT_METHOD, PURCHASE_DIRECT_CASH_METHOD, isMatchingDirectPurchaseCash, MAX_DIRECT_PURCHASE_LINES, isDirectPurchaseRequest,
  isMatchingDirectPurchase, matchesDirectPurchasePaymentTotal } from '../../../../../shared/contracts/purchase-direct'
import type { DirectPurchaseRequest, DirectPurchaseResult, DirectPurchaseCashRequest, DirectPurchaseCashResult } from '../../../../../shared/contracts/purchase-direct'
import { parsePurchaseDecimal } from '../../../../../shared/contracts/purchase-order-options'
import type { PurchaseOrderLineDraft } from '../../../../../shared/contracts/purchase-orders'
import { purchasingUiButton, purchasingUiControl, purchasingUiCard, usePurchasingMutation, usePurchasingRecord } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchaseResourcePicker, { usePurchaseResources } from './PurchaseResourcePicker'
import { parseLaborMinor, MAX_INVOICE_MINOR } from '../../../../../shared/contracts/invoice-labor'
import { exactPurchaseSubtotalMinor, isPurchaseCurrency, isInventoryPositiveInt64 } from '../../../../../shared/contracts/purchasing-validation'
import { formatPurchaseScaled } from '../hooks/usePurchasingResources'
import PurchaseOrderLineEditor, { newPurchaseOrderLine } from './PurchaseOrderLineEditor'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'
import ProductForm from '../../products/components/ProductForm'
import { ensureProductsTranslations } from '../../products/routes'

ensureProductsTranslations()

async function readCash(request: DirectPurchaseCashRequest): Promise<(DirectPurchaseCashResult & {id:string}) | null> {
  const result=await window.api.rpc.invoke<unknown>(PURCHASE_DIRECT_CASH_METHOD,request)
  if(!isMatchingDirectPurchaseCash(result,request))throw new Error('INVALID_RESPONSE')
  return {...result,id:request.branchId}
}


const labels = {
  fa: { title: 'خرید مستقیم', supplier: 'فروشنده', warehouse: 'گدام مقصد', notes: 'توضیحات (اختیاری)',
    hint: 'خرید به یک ارز فعال ثبت می‌شود؛ حسابداری در صورت داشتن مجوز لازم آماده می‌شود.',
    confirm: 'تمام اجناس سالم دریافت شده‌اند و مقدار و قیمت را برای ثبت نهایی خرید تأیید می‌کنم.',
    save: 'ثبت نهایی خرید', retry: 'تلاش مجدد همان خرید', close: 'بستن و بررسی اسناد',
    invalid: 'فروشنده، گدام و اقلام معتبر به یک ارز انتخاب کنید. هر جنس و واحد فقط یک بار و حداکثر ۲۰ قلم.',
    failed: 'ثبت تأیید نشد. حسابداری، مجوزها و اقلام را بررسی کنید. برای جلوگیری از ثبت دوباره، ابتدا همان درخواست را تکرار کنید یا اسناد را بررسی کنید.' },
  ps: { title: 'مستقیم پېرود', supplier: 'پلورونکی', warehouse: 'د مقصد ګدام', notes: 'توضیحات (اختیاري)',
    hint: 'پېرود په یوه فعال اسعارو ثبتېږي؛ حسابداري د لازمو اجازو په شتون کې چمتو کېږي.',
    confirm: 'ټول روغ توکي ترلاسه شوي او د وروستي ثبت لپاره مقدار او بیه تاییدوم.',
    save: 'د پېرود وروستی ثبت', retry: 'هماغه پېرود بیا هڅه کول', close: 'تړل او اسناد کتل',
    invalid: 'پلورونکی، ګدام او په یوه اسعارو معتبر توکي وټاکئ. هر جنس او واحد یو ځل، تر ۲۰ قلمونو.',
    failed: 'ثبت تایید نه شو. حسابداري، اجازې او توکي وګورئ. د دوه ځلي ثبت د مخنیوي لپاره هماغه غوښتنه بیا وازمویئ یا اسناد وګورئ.' },
  en: { title: 'Direct purchase', supplier: 'Supplier', warehouse: 'Receiving warehouse', notes: 'Description (optional)',
    hint: 'Purchase in one enabled currency. Accounting setup is prepared when the required permissions are available.',
    confirm: 'All goods have been received in good condition. I confirm quantities and prices for final posting.',
    save: 'Post purchase', retry: 'Retry same purchase', close: 'Close and review documents',
    invalid: 'Select a supplier, warehouse and valid lines in one currency. Each product and unit once; maximum 20 lines.',
    failed: 'Posting was not confirmed. Check accounting, permissions and items. Retry the same request or review documents before creating another purchase.' }
} as const

interface Props { readonly identityKey: string; readonly scope: PurchasingBranchScope;
  readonly initialProduct?: {readonly id:string; readonly code:string; readonly name:string};
  readonly canCreateProduct?: boolean; readonly canPriceProduct?: boolean;
  readonly onSaved: (result: DirectPurchaseResult) => void; readonly onCancel: () => void }
export default function DirectPurchaseForm({ identityKey, scope, initialProduct, canCreateProduct = false, canPriceProduct = false, onSaved, onCancel }: Props): React.JSX.Element {
  const { t, i18n } = useTranslation('purchasing')
  const text = labels[i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa']
  const [supplier, setSupplier] = useState('')
  const [notes, setNotes] = useState('')
  const [discount, setDiscount] = useState('0')
  const [laborInput,setLaborInput] = useState('')
  const discountLabel = i18n.language.startsWith('ps') ? 'د هر توکي تخفیف (%)' : i18n.language.startsWith('en') ? 'Discount per item (%)' : 'تخفیف هر قلم (%)'
  const parsedDiscount = parsePurchaseDecimal(discount.trim() || '0', 2)
  const basisPoints = parsedDiscount && BigInt(parsedDiscount.scaled) <= 9999n ? Number(parsedDiscount.scaled) : null
  const paymentText = i18n.language.startsWith('ps') ? {
    mode: 'د تادیې ډول', credit: 'پور', partial: 'جزوي نغدي', full: 'بشپړه نغدي', amount: 'ورکړل شوې پیسې', total: 'ټول (له مالیې پرته)', due: 'پاتې پور',
    confirm: 'تاییدوم چې دا مبلغ په رښتیا پلورونکي ته ورکړل شوی دی.', hint: 'نغدي تادیه د حسابدارۍ چمتووالي او کافي ثبت شوې نغدي پیسو ته اړتیا لري.'
  } : i18n.language.startsWith('en') ? {
    mode: 'Payment type', credit: 'Credit', partial: 'Partial cash', full: 'Full cash', amount: 'Amount actually paid', total: 'Total (excluding tax)', due: 'Outstanding',
    confirm: 'I confirm this amount has actually been paid to the supplier.', hint: 'Cash payment requires configured accounting and sufficient recorded cash.'
  } : { mode: 'نوع پرداخت', credit: 'قرضی', partial: 'نقدی جزئی', full: 'نقدی کامل', amount: 'مبلغ واقعاً پرداخت‌شده', total: 'مجموع (بدون مالیات)', due: 'باقی‌مانده بدهی',
    confirm: 'تأیید می‌کنم که این مبلغ واقعاً به فروشنده پرداخت شده است.', hint: 'پرداخت نقدی به حسابداری آماده و مانده نقدی ثبت‌شده کافی نیاز دارد.' }
  const [paymentMode, setPaymentMode] = useState<'CREDIT' | 'PARTIAL' | 'FULL'>('CREDIT')
  const [paymentAmount, setPaymentAmount] = useState('')
  
  const [lines, setLines] = useState<readonly PurchaseOrderLineDraft[]>(() => [newPurchaseOrderLine()])
  const [createProduct, setCreateProduct] = useState(false)
  const createDialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (createProduct && createDialog.current && !createDialog.current.open) createDialog.current.showModal() }, [createProduct])
  const selectedCode = lines[0]?.currencyCode
  const currencies = usePurchaseResources(identityKey, { ...scope, kind: 'CURRENCY', page: 1, pageSize: 1, search: '',
    ...(isPurchaseCurrency(selectedCode) ? { selectedCode } : { baseOnly: true }) })
  const currency = !currencies.loading && !currencies.error ? currencies.items.find(row => !selectedCode || row.code === selectedCode) : undefined
  const cashRequest: DirectPurchaseCashRequest | null = currency && isPurchaseCurrency(currency.code) ? {...scope,currencyCode:currency.code} : null
  const cash=usePurchasingRecord(identityKey,cashRequest,readCash,(row,q)=>isMatchingDirectPurchaseCash(row,q),0,true)
  const cashText=i18n.language.startsWith('ps')?{current:'د صندوق اوسنی بیلانس',after:'له پېرود وروسته اټکلي بیلانس',unknown:'د صندوق بیلانس تایید نه شو',loading:'د صندوق بیلانس لوستل کېږي…',refresh:'تازه کول',insufficient:'د صندوق موجودي کافي نه ده.'}:
    i18n.language.startsWith('en')?{current:'Current branch cash',after:'Estimated cash after purchase',unknown:'Cash balance unavailable',loading:'Reading cash balance…',refresh:'Refresh',insufficient:'Insufficient recorded cash.'}:
    {current:'موجودی فعلی صندوق شعبه',after:'موجودی تخمینی صندوق بعد از خرید',unknown:'موجودی صندوق قابل تأیید نیست',loading:'در حال خواندن موجودی صندوق…',refresh:'تازه‌سازی',insufficient:'موجودی ثبت‌شده صندوق کافی نیست.'}
  const newProductLabel = i18n.language.startsWith('ps') ? 'نوی محصول' : i18n.language.startsWith('en') ? 'New product' : 'محصول جدید'
  useEffect(() => { setPaymentAmount(''); setLaborInput('') }, [selectedCode])
  const warehouse=lines[0]?.warehouseId??''
  const initialOptions = usePurchaseResources(identityKey, initialProduct ? {...scope,kind:'PRODUCT',page:1,pageSize:25,search:initialProduct.code} : null)
  useEffect(()=>{
    if(!initialProduct||initialOptions.loading||initialOptions.error)return
    const matching=initialOptions.items.filter(row=>row.productId===initialProduct.id)
    if(matching.length!==1)return
    const row=matching[0]
    setLines(old=>old.length===1&&!old[0].productId?[{...old[0],productId:initialProduct.id,productVariantId:row.productVariantId}]:old)
  },[initialProduct,initialOptions.loading,initialOptions.error,initialOptions.items])
  const selectedProductValid = !initialProduct || lines.every(line=>line.productId===initialProduct.id)
  const replenishmentText = i18n.language.startsWith('en')?'Choose only the selected product; select its variant if needed.':i18n.language.startsWith('ps')?'یوازې ټاکل شوی محصول وټاکئ؛ که اړتیا وي ډول یې وټاکئ.':'فقط محصول انتخاب‌شده را ثبت کنید؛ در صورت نیاز نوع آن را انتخاب کنید.'

  const [attempt, setAttempt] = useState<DirectPurchaseRequest | null>(null)
  const [invalid, setInvalid] = useState(false)
  const [failed, setFailed] = useState(false)
  const [token] = useState(() => crypto.randomUUID())
  const pending = useRef<DirectPurchaseRequest | null>(null)
  const busy = useRef(false)
  const mounted = useRef(false)
  const mutation = usePurchasingMutation()
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const locked = mutation.saving || attempt !== null
  const feeMinor = currency?.minorUnits != null ? parseLaborMinor(laborInput, currency.minorUnits) : null
  const total = useMemo((): bigint | null => {
    if (!currency || currency.minorUnits === null || basisPoints === null) return null
    let sum = 0n
    for (const line of lines) {
      if (line.currencyCode !== currency.code || !line.warehouseId || !line.priceSelectionMode || !isInventoryPositiveInt64(line.unitPriceScaled)) return null
      const gross = exactPurchaseSubtotalMinor(line.orderedQuantityScaled, line.quantityScale, line.unitPriceScaled, line.unitPriceScale, currency.minorUnits)
      if (gross === null) return null
      sum += gross - (gross * BigInt(basisPoints) + 5000n) / 10000n
    }
    return feeMinor === null || sum + feeMinor > MAX_INVOICE_MINOR ? null : sum + feeMinor
  }, [currency, basisPoints, lines, feeMinor])
  const parsedAmount = currency?.minorUnits != null ? (paymentMode === 'FULL' && total !== null
    ? { scaled: total.toString() } : parsePurchaseDecimal(paymentAmount, currency.minorUnits)) : null
  const payment = paymentMode !== 'CREDIT' && parsedAmount ? { mode: paymentMode, amountMinor: parsedAmount.scaled, confirmed: true as const } : undefined
  const validPayment = paymentMode === 'CREDIT' || (payment !== undefined && total !== null && matchesDirectPurchasePaymentTotal(payment, total.toString()))

  const cashAmount=cash.record?.status==='READY'?BigInt(cash.record.amountMinor):null
  const intendedPayment=paymentMode==='CREDIT'?0n:validPayment&&payment?BigInt(payment.amountMinor):null
  const cashAfter=cashAmount!==null&&intendedPayment!==null?cashAmount-intendedPayment:null
  const displayMoney=(amount:bigint)=>currency?.minorUnits!=null?formatDisplayScaled(amount.toString(),currency.minorUnits)+' '+currency.code:'—'

  function changed(): void { setInvalid(false); mutation.clearError() }
  async function save(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault()
    if (busy.current) return
    if (!pending.current && (basisPoints === null || !validPayment || !selectedProductValid || total === null)) { setInvalid(true); return }
    const request = pending.current ?? { order: { ...scope, supplierPartyId: supplier, receivingWarehouseId: warehouse,
      description: notes.trim() || null, lines, idempotencyKey: token }, confirmed: true as const, ...(basisPoints ? { discountBasisPoints: basisPoints } : {}), ...(payment ? { payment } : {}), ...(feeMinor && currency ? { labor: { currencyCode: currency.code, amountMinor: feeMinor.toString() } } : {}) }
    if (!isDirectPurchaseRequest(request)) { setInvalid(true); return }
    pending.current = request; setAttempt(request); setInvalid(false); setFailed(false); busy.current = true
    try {
      const value = await mutation.execute(async () => {
        const result = await window.api.rpc.invoke<unknown>(PURCHASE_DIRECT_METHOD, request)
        if (!isMatchingDirectPurchase(result, request)) throw new Error('INVALID_RESPONSE')
        return result
      })
      if (mounted.current) onSaved(value)
    } catch { if (mounted.current) setFailed(true) }
    finally { busy.current = false }
  }
  return <><form onSubmit={e => void save(e)} className={`${purchasingUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
    <h2 className="flex items-center gap-2 text-lg font-bold"><ShoppingCart size={21} aria-hidden="true"/>{text.title}{initialProduct ? ` · ${initialProduct.name}`:''}</h2>
    {initialProduct&&<p className="text-xs text-content-secondary"><bdi>{initialProduct.code}</bdi> · {replenishmentText}</p>}
    {initialProduct&&initialOptions.error&&<p role="alert" className="text-xs text-danger">{t(initialOptions.error)} · <bdi>{initialProduct.code}</bdi></p>}
    {initialProduct&&!selectedProductValid&&lines.some(line=>line.productId&&line.productId!==initialProduct.id)&&<p role="alert" className="text-sm text-danger">{replenishmentText}</p>}
    <details className="text-xs text-content-secondary"><summary className="cursor-pointer">{t('messages.approvalGate')}</summary><p className="mt-2">{text.hint}</p><p className="mt-1">{paymentText.hint}</p></details>
    <fieldset disabled={locked} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <PurchaseResourcePicker identityKey={identityKey} scope={scope} kind="SUPPLIER" label={text.supplier}
          value={supplier} disabled={locked} onSelect={row => { setSupplier(row?.id ?? ''); changed() }}/>
      </div>
      {canCreateProduct && !initialProduct && <div className="flex justify-end">
        <button type="button" className={`${purchasingUiButton} inline-flex items-center gap-2`} disabled={locked || !supplier || (lines.length >= MAX_DIRECT_PURCHASE_LINES && !lines.some(line => !line.productId))} onClick={() => setCreateProduct(true)}>
          <PackagePlus size={17} aria-hidden="true"/>{newProductLabel}
        </button>
      </div>}
      <PurchaseOrderLineEditor identityKey={identityKey} scope={scope} lines={lines} disabled={locked||!supplier}
        maxLines={initialProduct ? 1 : MAX_DIRECT_PURCHASE_LINES} singleCurrency onChange={value => { setLines(value); changed() }}/>
      <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">{discountLabel}<input className={`${purchasingUiControl} rounded-app-md!`} inputMode="decimal" dir="ltr" maxLength={12}
        value={discount} aria-invalid={basisPoints === null} onChange={e => { setDiscount(e.target.value); changed() }}/></label>
      <label className="block text-sm">{paymentText.mode}
        <select className={`${purchasingUiControl} rounded-app-md!`} value={paymentMode} onChange={e => {
          const mode = e.target.value
          if (mode !== 'CREDIT' && mode !== 'PARTIAL' && mode !== 'FULL') return
          setPaymentMode(mode); setPaymentAmount(''); changed()
        }}><option value="CREDIT">{paymentText.credit}</option><option value="PARTIAL">{paymentText.partial}</option><option value="FULL">{paymentText.full}</option></select>
      </label>
      </div>
      <div className="flex items-center justify-between gap-3 rounded-app-md border border-line bg-surface-secondary p-4">
        <span className="flex items-center gap-2 text-sm"><Wallet size={18} aria-hidden="true"/>{paymentText.total}</span>
        <bdi className="text-xl font-bold tabular-nums">{total !== null && currency?.minorUnits != null ? formatDisplayScaled(total.toString(),currency.minorUnits) : '—'} {currency?.code ?? ''}</bdi>
      </div>
      <label className="block text-sm">{t('labor.optional')} {currency?.code ?? ''}
        <input className={`${purchasingUiControl} rounded-app-md!`} inputMode="decimal" dir="ltr" maxLength={30} placeholder="0" disabled={!currency} value={laborInput} onChange={e=>{setLaborInput(e.target.value);changed()}}/>
      </label>
      {paymentMode !== 'CREDIT' && <div className="space-y-2">
        <label className="block text-sm">{paymentText.amount} ({currency?.code ?? '—'})
          <input className={`${purchasingUiControl} rounded-app-md!`} inputMode="decimal" dir="ltr" maxLength={48} readOnly={paymentMode === 'FULL'} value={paymentMode === 'FULL' && total !== null && currency?.minorUnits != null ? formatPurchaseScaled(total.toString(), currency.minorUnits) : paymentAmount}
            onChange={e => { setPaymentAmount(e.target.value); changed() }}/></label>

      </div>}
      <div className="grid gap-2 sm:grid-cols-2 rounded-app-md border border-line bg-surface-secondary p-3 text-sm" aria-live="polite">
        <div className="flex items-center justify-between gap-2">
          <span>{paymentText.due}</span><bdi className="font-semibold tabular-nums">{total!==null&&intendedPayment!==null?displayMoney(total-intendedPayment):'—'}</bdi>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span>{cashText.current}</span><bdi className="font-semibold tabular-nums">{cashAmount!==null?displayMoney(cashAmount):'—'}</bdi>
        </div>
        {cashAfter!==null&&<div className="flex items-center justify-between gap-2 sm:col-span-2"><span>{cashText.after}</span><bdi className={'font-bold tabular-nums '+(cashAfter<0n?'text-danger':'')}>{displayMoney(cashAfter)}</bdi></div>}
        {cashAfter!==null&&cashAfter<0n&&<p role="alert" className="text-xs text-danger sm:col-span-2">{cashText.insufficient}</p>}
        {cashRequest&&cashAmount===null&&<div className="flex items-center justify-between gap-2 sm:col-span-2 text-xs text-content-secondary"><span>{cash.loading?cashText.loading:cashText.unknown}</span>{!cash.loading&&<button type="button" className={purchasingUiButton} onClick={cash.refresh}>{cashText.refresh}</button>}</div>}
      </div>
      <label className="block text-sm">{text.notes}<textarea className={`${purchasingUiControl} rounded-app-md!`} rows={2} maxLength={1000}
        value={notes} onChange={e => { setNotes(e.target.value); changed() }}/></label>

    </fieldset>
    {invalid && <p role="alert" className="text-danger text-sm">{text.invalid}</p>}
    {failed && <p role="alert" className="text-sm">{text.failed}</p>}
    <PurchasingWorkflowFeedback saving={mutation.saving} error={mutation.error}/>
    <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1! inline-flex items-center gap-2`} disabled={mutation.saving} onClick={onCancel}>
        <ChevronLeft className="rtl:rotate-180" size={16} aria-hidden="true"/>{attempt ? text.close : t('actions.cancel')}</button>
      <button type="submit" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1! inline-flex items-center gap-2 bg-brand! text-on-brand! hover:bg-brand-hover!`}
        disabled={mutation.saving || (!attempt && (!supplier || !warehouse || basisPoints === null || !validPayment || !selectedProductValid || total === null))}>
        <CheckCircle2 size={17} aria-hidden="true"/>{attempt ? text.retry : text.save}</button>
    </div>
  </form>
    {createProduct && canCreateProduct && <dialog ref={createDialog} className="m-auto max-h-[90vh] w-[92vw] max-w-3xl overflow-y-auto rounded-app-lg bg-surface text-content shadow-xl backdrop:bg-black/50" aria-label={newProductLabel} onCancel={event => event.preventDefault()}>
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-app-lg bg-surface shadow-xl">
        <ProductForm identityKey={identityKey} canManage={canCreateProduct} canPrice={canPriceProduct} openingScope={scope} hideOpeningStock
          onCancel={() => setCreateProduct(false)}
          onSaved={product => {
            setLines(current => {
              const available = current.findIndex(row => !row.productId)
              if (available >= 0) return current.map((row, index) => index === available ? { ...newPurchaseOrderLine(), lineKey: row.lineKey, productId: product.id, currencyCode: row.currencyCode } : row)
              return current.length < MAX_DIRECT_PURCHASE_LINES ? [...current, { ...newPurchaseOrderLine(), productId: product.id, currencyCode: current[0]?.currencyCode ?? '' }] : current
            })
            changed(); setCreateProduct(false)
          }}/>
      </div>
    </dialog>}
  </>
}
