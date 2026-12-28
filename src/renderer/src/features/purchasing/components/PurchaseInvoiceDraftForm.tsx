import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/purchasing/components/PurchaseInvoiceDraftForm.tsx
import { useRef, useState } from 'react'
import { Calculator, Save, X } from 'lucide-react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { isCreatePurchaseInvoiceFromReceiptRequest, PURCHASE_INVOICE_METHODS, isMatchingPurchaseInvoicePricingPreview } from '../../../../../shared/contracts/purchase-invoices'
import type { PurchaseInvoiceRecord, PurchaseInvoicePricingPreview, CreatePurchaseInvoiceFromReceiptRequest } from '../../../../../shared/contracts/purchase-invoices'
import type { GoodsReceiptDraftRecord } from '../../../../../shared/contracts/goods-receipt-drafts'
import { parseLaborMinor } from '../../../../../shared/contracts/invoice-labor'
import { parsePurchaseDecimal } from '../../../../../shared/contracts/purchase-order-options'
import { purchasingApi, purchasingUiButton, purchasingUiCard, purchasingUiControl, usePurchasingMutation } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'
import PurchaseAccountingSetupPanel from './PurchaseAccountingSetupPanel'

export interface PurchaseInvoiceDraftFormProps {
  readonly scope: PurchasingBranchScope
  readonly receipt: GoodsReceiptDraftRecord
  readonly canManage: boolean
  readonly onSaved: (invoice: PurchaseInvoiceRecord) => void
  readonly onCancel: () => void
}

export default function PurchaseInvoiceDraftForm({ scope, receipt, canManage, onSaved, onCancel }: PurchaseInvoiceDraftFormProps) {
  const { t, i18n } = useTranslation('purchasing')
  const dateLabel = i18n.language.startsWith('ps') ? 'د پلورونکي د بل نېټه (اختیاري)' : i18n.language.startsWith('en') ? 'Supplier invoice date (optional)' : 'تاریخ فاکتور فروشنده (اختیاری)'
  const [supplierInvoiceDate, setSupplierInvoiceDate] = useState('')
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState('')
  const [description, setDescription] = useState('')
  const [discount, setDiscount] = useState('0')
  const [laborInput,setLaborInput] = useState('')
  const [laborCurrency,setLaborCurrency] = useState('')
  const [laborCurrencies,setLaborCurrencies] = useState<PurchaseInvoicePricingPreview['currencies']>([])
  const [preview, setPreview] = useState<PurchaseInvoicePricingPreview | null>(null)
  const [previewKey, setPreviewKey] = useState('')
  const [submitted, setSubmitted] = useState<CreatePurchaseInvoiceFromReceiptRequest | null>(null)
  const lang = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'
  const labels = {
    fa: { discount: 'تخفیف هر قلم (%)', preview: 'محاسبه مبلغ و مالیات', gross: 'مبلغ اولیه', tax: 'مالیات', withholding: 'مالیات تکلیفی', total: 'مبلغ قابل پرداخت', blocked: 'ثبت این مبلغ فعلاً ممکن نیست: مالیات تکلیفی یا مبلغ صفر نیازمند گردش مالی تکمیلی است.', domestic: 'محاسبه برای خرید داخلی، قیمت بدون مالیات، براساس قواعد فعال کشور واحد تجاری.', retry: 'تلاش مجدد همان درخواست' },
    ps: { discount: 'د هر توکي تخفیف (%)', preview: 'مبلغ او مالیه محاسبه کړئ', gross: 'لومړنی مبلغ', tax: 'مالیه', withholding: 'کسر شوې مالیه', total: 'د ورکړې وړ مبلغ', blocked: 'دا مبلغ اوس نه ثبتېږي: کسر شوې مالیه یا صفر مبلغ بشپړ مالي بهیر ته اړتیا لري.', domestic: 'د کورني پېرلو، له مالیې پرته بیې او د سوداګریز واحد د هېواد د فعالو قواعدو محاسبه.', retry: 'هماغه غوښتنه بیا هڅه کړئ' },
    en: { discount: 'Discount per line (%)', preview: 'Calculate amounts and tax', gross: 'Gross', tax: 'Tax', withholding: 'Withholding', total: 'Payable', blocked: 'Creation is unavailable: withholding or zero payable requires additional financial workflow.', domestic: 'Domestic purchases, tax-exclusive prices, using active rules for the legal entity country.', retry: 'Retry the same request' }
  }[lang]
  const [idempotencyKey] = useState(() => crypto.randomUUID())
  const [validation, setValidation] = useState<string | null>(null)
  const busy = useRef(false)
  const [setupBusy, setSetupBusy] = useState(false)
  const mutation = usePurchasingMutation()
  const allowed = receipt.status === 'POSTED' && receipt.legalEntityId === scope.legalEntityId &&
    receipt.branchId === scope.branchId
  const parsed = parsePurchaseDecimal(discount.trim() || '0', 2)
  const basisPoints = parsed && BigInt(parsed.scaled) <= 9999n ? Number(parsed.scaled) : null
  const key = JSON.stringify([scope.legalEntityId, scope.branchId, receipt.id, receipt.version, basisPoints, supplierInvoiceNumber, supplierInvoiceDate, description, laborInput, laborCurrency])
  const current = previewKey === key ? preview : null
  function buildRequest(): CreatePurchaseInvoiceFromReceiptRequest | null {
    const currency = laborCurrencies.find(row => row.currencyCode === laborCurrency)
    const fee = laborInput.trim() ? (currency ? parseLaborMinor(laborInput,currency.minorUnits) : null) : 0n
    if (basisPoints === null || fee === null) return null
    const date = supplierInvoiceDate ? new Date(supplierInvoiceDate + 'T00:00:00') : null
    if (date && !Number.isFinite(date.getTime())) return null
    const request = { ...scope, goodsReceiptId: receipt.id, idempotencyKey, discountBasisPoints: basisPoints, ...(fee > 0n ? { labor: { currencyCode: laborCurrency, amountMinor: fee.toString() } } : {}),
      ...(supplierInvoiceNumber.trim() ? { supplierInvoiceNumber: supplierInvoiceNumber.trim() } : {}),
      ...(date ? { supplierInvoiceDate: date.toISOString() } : {}),
      ...(description.trim() ? { description: description.trim() } : {}) }
    return isCreatePurchaseInvoiceFromReceiptRequest(request) ? request : null
  }
  const calculate = async () => {
    if (!canManage || !allowed || mutation.saving || busy.current || setupBusy || submitted) return
    const request = buildRequest()
    if (!request) { setValidation('errors.invalidForm'); return }
    setPreview(null); setValidation(null)
    busy.current = true
    try {
      const result = await mutation.execute(async () => {
        const value = await window.api.rpc.invoke<unknown>(PURCHASE_INVOICE_METHODS.PRICING_PREVIEW, request)
        if (!isMatchingPurchaseInvoicePricingPreview(value, request)) throw new Error('INVALID_RESPONSE')
        return value
      })
      setLaborCurrencies(result.currencies); setPreview(result); setPreviewKey(key)
    } catch { return } finally { busy.current = false }
  }
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!canManage || !allowed || mutation.saving || busy.current || setupBusy) return
    const fields = buildRequest()
    const request = submitted ?? (fields && current?.canCreate ? { ...fields, expectedPricingFingerprint: current.fingerprint } : null)
    if (!request || !isCreatePurchaseInvoiceFromReceiptRequest(request)) { setValidation('errors.invalidForm'); return }
    setSubmitted(request)
    setValidation(null)
    busy.current = true
    try {
      const result = await mutation.execute(() => purchasingApi.createInvoice(request))
      if (!result || result.goodsReceiptId !== receipt.id || result.legalEntityId !== scope.legalEntityId ||
        result.branchId !== scope.branchId || result.status !== 'DRAFT' ||
        !/^PI-\d{6,12}$/.test(result.invoiceCode)) { setValidation('errors.invalidResponse'); return }
      if (current && (!Array.isArray(result.currencyTotals) ||
        result.currencyTotals.length !== current.currencies.length || !current.currencies.every(row =>
          result.currencyTotals.some(total => total.currencyCode === row.currencyCode &&
            total.grossMinor === row.grossMinor && total.discountMinor === row.discountMinor &&
            total.taxMinor === row.taxMinor && total.laborFeeMinor === row.laborFeeMinor && total.totalMinor === row.totalMinor)))) {
        setValidation('errors.invalidResponse'); return
      }
      onSaved(result)
    } catch { return } finally { busy.current = false }
  }
  if (!allowed) return <p role="alert">{t('errors.receiptNotEligible')}</p>
  return <form onSubmit={(e) => void save(e)} className={`${purchasingUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
    <h2 className="text-lg font-bold">{t('forms.createInvoice')}</h2>
    <p className="text-sm">{t('fields.goodsReceipt')}: {receipt.receiptCode}</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">{t('fields.supplierInvoiceNumber')}
        <input className={`${purchasingUiControl} rounded-app-md!`} maxLength={120} disabled={!canManage || mutation.saving || setupBusy || !!submitted}
          value={supplierInvoiceNumber} onChange={(e) => setSupplierInvoiceNumber(e.target.value)}/></label>
      <label className="text-sm">{dateLabel}
        <input className={`${purchasingUiControl} rounded-app-md!`} type="date" disabled={!canManage || mutation.saving || setupBusy || !!submitted}
          value={supplierInvoiceDate} onChange={e => setSupplierInvoiceDate(e.target.value)}/></label>
      <label className="text-sm sm:col-span-2">{t('fields.description')}
        <textarea className={`${purchasingUiControl} rounded-app-md!`} maxLength={1000} rows={2} disabled={!canManage || mutation.saving || setupBusy || !!submitted}
          value={description} onChange={(e) => setDescription(e.target.value)}/></label>
    </div>
    <div className="space-y-2 border-t border-line pt-3">
      <label className="block text-sm">{labels.discount}<input className={`${purchasingUiControl} rounded-app-md!`} inputMode="decimal" dir="ltr" maxLength={12}
        value={discount} disabled={!canManage || mutation.saving || setupBusy || !!submitted} onChange={e => { setDiscount(e.target.value); setPreview(null) }}/></label>
      {!!laborCurrencies.length && <div className="grid gap-2 sm:grid-cols-2"><label className="text-sm">{t('labor.optional')}<input className={`${purchasingUiControl} rounded-app-md!`} value={laborInput} dir="ltr" inputMode="decimal" maxLength={30} placeholder="0" disabled={!canManage || mutation.saving || setupBusy || !!submitted} onChange={e=>{setLaborInput(e.target.value);if(!laborCurrency)setLaborCurrency(laborCurrencies[0].currencyCode);setPreview(null)}}/></label><label className="text-sm">{t('fields.currencyCode')}<select className={`${purchasingUiControl} rounded-app-md!`} value={laborCurrency || laborCurrencies[0].currencyCode} disabled={!canManage || mutation.saving || setupBusy || !!submitted} onChange={e=>{setLaborCurrency(e.target.value);setLaborInput('');setPreview(null)}}>{laborCurrencies.map(row=><option key={row.currencyCode}>{row.currencyCode}</option>)}</select></label></div>}
      <p className="text-xs text-content-secondary">{labels.domestic}</p>
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={!canManage || mutation.saving || setupBusy || !!submitted || basisPoints === null}
        onClick={() => void calculate()}><Calculator size={16} aria-hidden className="inline me-2"/>{labels.preview}</button>
      {current && <div className="space-y-2 text-sm">{current.currencies.map(row => <div key={row.currencyCode} className="rounded-app-sm border border-line p-3">
        <bdi className="font-semibold">{row.currencyCode}</bdi>
        {[[labels.gross,row.grossMinor],[labels.discount,row.discountMinor],[labels.tax,row.taxMinor],[labels.withholding,row.withholdingMinor],...(row.laborFeeMinor ? [[t('labor.label'),row.laborFeeMinor]] : []),[labels.total,row.totalMinor]].map(([label,amount]) =>
          <p key={label} className="mb-pro-total text-sm"><span>{label}</span><bdi className="mb-pro-number">{formatDisplayScaled(amount,row.minorUnits)}</bdi></p>)}
      </div>)}{!current.canCreate && <p role="alert" className="text-danger">{labels.blocked}</p>}</div>}
    </div>
    <p className="text-xs text-content-secondary">{t('messages.invoiceDraftNoPayables')}</p>
    {canManage && !submitted && <PurchaseAccountingSetupPanel key={`${scope.legalEntityId}:${scope.branchId}:${receipt.id}`} scope={scope}
      goodsReceiptId={receipt.id} disabled={mutation.saving} onBusyChange={setSetupBusy} onApplied={() => { setPreview(null); setPreviewKey('') }}/>}
    <PurchasingWorkflowFeedback saving={mutation.saving} error={validation ?? mutation.error}/>
    <div className="flex gap-2"><button className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} type="submit" disabled={!canManage || mutation.saving || setupBusy || (!submitted && !current?.canCreate)}>
      <Save size={16} aria-hidden className="inline me-2"/>{submitted ? labels.retry : t('actions.createInvoice')}</button><button className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} type="button" disabled={mutation.saving || setupBusy || !!submitted} onClick={onCancel}><X size={16} aria-hidden className="inline me-2"/>{t('actions.cancel')}</button></div>
  </form>
}
