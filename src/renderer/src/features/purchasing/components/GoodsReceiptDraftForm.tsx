import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/purchasing/components/GoodsReceiptDraftForm.tsx
import { useMemo, useRef, useState } from 'react'
import { CheckCheck, PackageCheck, Save, X } from 'lucide-react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { isCreateGoodsReceiptDraftRequest } from '../../../../../shared/contracts/goods-receipt-drafts'
import type { CreateGoodsReceiptDraftRequest, GoodsReceiptDraftRecord } from '../../../../../shared/contracts/goods-receipt-drafts'
import type { PurchaseOrderRecord } from '../../../../../shared/contracts/purchase-orders'
import { parsePurchaseDecimal } from '../../../../../shared/contracts/purchase-order-options'
import { isInventoryUuid } from '../../../../../shared/contracts/purchasing-validation'
import { findPresetUnit } from '../../../../../shared/contracts/product-presets'
import { formatPurchaseScaled, purchasingApi, purchasingErrorKey, purchasingUiButton, purchasingUiCard, purchasingUiControl, usePurchasingMutation } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'

export interface GoodsReceiptDraftFormProps {
  readonly scope: PurchasingBranchScope
  readonly order: PurchaseOrderRecord
  readonly canManage: boolean
  readonly onSaved: (receipt: GoodsReceiptDraftRecord) => void
  readonly onCancel: () => void
}

const labels = {
  fa: { remaining: 'باقی‌مانده سفارش', quantity: 'مقدار دریافتی', all: 'تمام باقی‌مانده',
    confirm: 'تأیید می‌کنم اجناس انتخاب‌شده را به مقدار درج‌شده، سالم دریافت کرده‌ام.',
    post: 'ثبت نهایی دریافت', draft: 'ذخیره برای بررسی', invalid: 'مقدار دریافتی معتبر نیست.',
    retry: 'تلاش مجدد', uncertain: 'نتیجه ثبت تأیید نشد. برای جلوگیری از ثبت تکراری همین درخواست را دوباره ارسال کنید.',
    noStock: 'ثبت نهایی موجودی را افزایش می‌دهد؛ ذخیره برای بررسی موجودی را تغییر نمی‌دهد.',
    noRemaining: 'مقدار قابل دریافت باقی نمانده است.' },
  ps: { remaining: 'د فرمایش پاتې مقدار', quantity: 'ترلاسه شوی مقدار', all: 'ټول پاتې مقدار',
    confirm: 'تاییدوم چې ټاکل شوي توکي مې په لیکل شوي مقدار سالم ترلاسه کړي دي.',
    post: 'ترلاسه شوي توکي ثبتول', draft: 'د کتنې لپاره خوندي کول', invalid: 'ترلاسه شوی مقدار سم نه دی.',
    retry: 'بیا هڅه', uncertain: 'د ثبت پایله تایید نه شوه. د تکراري ثبت د مخنیوي لپاره همدا غوښتنه بیا واستوئ.',
    noStock: 'وروستی ثبت زېرمه زیاتوي؛ د کتنې لپاره خوندي کول زېرمه نه بدلوي.',
    noRemaining: 'د ترلاسه کولو لپاره مقدار نه دی پاتې.' },
  en: { remaining: 'Remaining order quantity', quantity: 'Received quantity', all: 'All remaining',
    confirm: 'I confirm that the selected goods were received in good condition in the quantities entered.',
    post: 'Post receipt', draft: 'Save for review', invalid: 'Enter a valid received quantity.',
    retry: 'Retry', uncertain: 'The result was not confirmed. Retry the same request to avoid a duplicate.',
    noStock: 'Posting increases stock; saving for review does not change stock.',
    noRemaining: 'No quantities remain to receive.' }
} as const

export default function GoodsReceiptDraftForm({ scope, order, canManage, onSaved, onCancel }: GoodsReceiptDraftFormProps) {
  const { t, i18n } = useTranslation('purchasing')
  const lang = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'
  const text = labels[lang]
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [confirmed, setConfirmed] = useState(false)
  const [idempotencyKey] = useState(() => crypto.randomUUID())
  const [lineKeys] = useState(() => Object.fromEntries(order.lines.map(line => [line.id, crypto.randomUUID()])))
  const [validation, setValidation] = useState<string | null>(null)
  const [pending, setPending] = useState<CreateGoodsReceiptDraftRequest | null>(null)
  const busy = useRef(false)
  const mutation = usePurchasingMutation()
  const allEligible = useMemo(() => order.lines.flatMap(line => {
    if (!/^\d+$/.test(line.orderedQuantityScaled) || !/^\d+$/.test(line.receivedQuantityScaled ?? '')) return []
    const remaining = BigInt(line.orderedQuantityScaled) - BigInt(line.receivedQuantityScaled!)
    return remaining > 0n ? [{ line, remaining }] : []
  }), [order.lines])
  const warehouses=[...new Set(allEligible.flatMap(({line})=>{const id=line.warehouseId??order.receivingWarehouseId;return id?[id]:[]}))]
  const [chosenWarehouse,setChosenWarehouse]=useState('')
  const warehouseId=warehouses.includes(chosenWarehouse)?chosenWarehouse:warehouses[0]??''
  // This form receives one warehouse group per document. Names are resolved from the scoped resource list.
  const eligible=allEligible.filter(({line})=>(line.warehouseId??order.receivingWarehouseId)===warehouseId)
  const allowed = order.legalEntityId === scope.legalEntityId && order.branchId === scope.branchId &&
    ['APPROVED', 'SENT', 'PARTIALLY_RECEIVED'].includes(order.status) && !!warehouseId
  const selected = eligible.filter(({ line }) => (amounts[line.id] ?? '').trim() !== '')
  const parsed = selected.map(({ line, remaining }) => {
    const value = parsePurchaseDecimal(amounts[line.id], line.quantityScale)
    return { line, remaining, value, valid: value !== null && BigInt(value.scaled) > 0n && BigInt(value.scaled) <= remaining }
  })
  const parsedById = new Map(parsed.map(row => [row.line.id, row]))
  const ready = parsed.length > 0 && parsed.every(row => row.valid) &&
    (order.allowPartialDelivery || (parsed.length === eligible.length && parsed.every(row => BigInt(row.value!.scaled) === row.remaining)))

  function update(id: string, value: string): void {
    setAmounts(old => ({ ...old, [id]: value }))
    setConfirmed(false)
    setValidation(null)
  }

  async function save(local: boolean): Promise<void> {
    if (!canManage || !allowed || busy.current || mutation.saving) return
    let request = pending
    if (!request) {
      if (!ready || (local && !confirmed) || !warehouseId) return
      request = { ...scope, purchaseOrderId: order.id, warehouseId,
        idempotencyKey, ...(local ? { confirmGoodAndPost: true as const } : {}),
        lines: parsed.map(({ line, value }) => ({ lineKey: lineKeys[line.id],
          purchaseOrderLineId: line.id, physicallyReceivedQuantityScaled: value!.scaled })) }
      if (!isCreateGoodsReceiptDraftRequest(request)) { setValidation('errors.invalidForm'); return }
      setPending(request)
    }
    const fixed = request
    busy.current = true
    setValidation(null)
    try {
      const receipt = await mutation.execute(async () => {
        const result = await purchasingApi.createReceipt(fixed)
        if (!result || !isInventoryUuid(result.id) || result.purchaseOrderId !== order.id ||
          result.legalEntityId !== scope.legalEntityId || result.branchId !== scope.branchId ||
          result.warehouseId !== fixed.warehouseId || !/^GR-\d{6,12}$/.test(result.receiptCode) ||
          result.status !== (fixed.confirmGoodAndPost ? 'POSTED' : 'DRAFT') ||
          result.version !== (fixed.confirmGoodAndPost ? 3 : 1) ||
          result.expectedLineCount !== fixed.lines.length || !Array.isArray(result.lines) ||
          result.lines.length !== fixed.lines.length || !fixed.lines.every(input =>
            result.lines.some(line => line.lineKey === input.lineKey &&
              line.purchaseOrderLineId === input.purchaseOrderLineId &&
              line.physicallyReceivedQuantityScaled === input.physicallyReceivedQuantityScaled &&
              line.status === (fixed.confirmGoodAndPost ? 'POSTED' : 'DRAFT')))) throw new Error('INVALID_RESPONSE')
        return result
      })
      onSaved(receipt)
    } catch (error: unknown) {
      if (['errors.ACCESS_DENIED', 'errors.INVALID_REQUEST', 'errors.INVALID_PAYLOAD'].includes(purchasingErrorKey(error))) {
        setPending(null)
        setConfirmed(false)
      }
      return
    } finally { busy.current = false }
  }

  if (!allowed) return <p role="alert" className={`${purchasingUiCard} mb-panel p-3!`}>{t('errors.receiptNotEligible')}</p>
  return <form onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault() }} className={`${purchasingUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
    <header><h2 className="text-lg font-bold">{t('forms.createReceipt')}</h2>
      <p className="text-sm">{t('fields.purchaseOrder')}: <bdi>{order.orderCode}</bdi></p>
      <label className="block text-sm">{lang==='fa'?'گدام مقصد':lang==='ps'?'د مقصد ګدام':'Receiving warehouse'}<select className={purchasingUiControl} value={warehouseId} disabled={!!pending||mutation.saving} onChange={e=>{setChosenWarehouse(e.target.value);setAmounts({});setConfirmed(false);setValidation(null)}}>{warehouses.map((id,index)=><option key={id} value={id}>{order.lines.find(line=>(line.warehouseId??order.receivingWarehouseId)===id)?.warehouseName??(id===order.receivingWarehouseId?order.warehouseName:null)??`${lang==='fa'?'گدام':lang==='ps'?'ګدام':'Warehouse'} ${index+1}`}</option>)}</select></label>
    </header>
    <fieldset disabled={!canManage || mutation.saving || !!pending} className="space-y-3">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <h3 className="font-semibold">{t('sections.receiptLines')}</h3>
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={!eligible.length} onClick={() => {
          setAmounts(Object.fromEntries(eligible.map(({ line, remaining }) => [line.id, formatPurchaseScaled(remaining.toString(), line.quantityScale)])))
          setConfirmed(false)
        }}><CheckCheck size={16} aria-hidden className="inline me-2"/>{text.all}</button>
      </div>
      {!eligible.length && <p>{text.noRemaining}</p>}
      {eligible.map(({ line, remaining }) => {
        const invalid = parsedById.get(line.id)?.valid === false
        const unit = findPresetUnit(line.unitCodeSnapshot ?? undefined)?.names[lang] ?? line.unitNameSnapshot ?? ''
        return <div key={line.id} className="grid gap-2 rounded-app-sm border border-line p-3 sm:grid-cols-2">
          <div><p className="font-medium">{line.productNameSnapshot}</p>
            <p className="text-xs text-content-secondary">{[line.productCodeSnapshot, line.variantNameSnapshot].filter(Boolean).join(' · ')}</p>
            <p className="text-sm">{text.remaining}: <bdi>{formatDisplayScaled(remaining.toString(), line.quantityScale)} {unit}</bdi></p>
          </div>
          <label className="text-sm">{text.quantity} {unit && `(${unit})`}
            <input className={`${purchasingUiControl} rounded-app-md!`} dir="ltr" inputMode="decimal" maxLength={48} placeholder="0"
              aria-invalid={invalid} value={amounts[line.id] ?? ''} onChange={e => update(line.id, e.target.value)} />
            {invalid && <span className="text-xs text-danger">{text.invalid}</span>}
          </label>
        </div>
      })}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed}
        onChange={e => setConfirmed(e.target.checked)} />{text.confirm}</label>
      <p className="text-xs text-content-secondary">{text.noStock}</p>
    </fieldset>
    {pending && !mutation.saving && <p role="status" className="text-sm">{text.uncertain}</p>}
    <PurchasingWorkflowFeedback saving={mutation.saving} error={validation ?? mutation.error} />
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={mutation.saving || !!pending} onClick={onCancel}><X size={16} aria-hidden className="inline me-2"/>{t('actions.cancel')}</button>
      {pending ? <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={mutation.saving || !canManage}
        onClick={() => void save(pending.confirmGoodAndPost === true)}>{text.retry}</button> : <>
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={!canManage || !ready || mutation.saving}
          onClick={() => void save(false)}><Save size={16} aria-hidden className="inline me-2"/>{text.draft}</button>
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={!canManage || !ready || !confirmed || mutation.saving}
          onClick={() => void save(true)}><PackageCheck size={16} aria-hidden className="inline me-2"/>{text.post}</button>
      </>}
    </div>
  </form>
}
