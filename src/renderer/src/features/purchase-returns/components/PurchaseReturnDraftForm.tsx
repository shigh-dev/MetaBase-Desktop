import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/purchase-returns/components/PurchaseReturnDraftForm.tsx
import { useEffect, useState, useRef, useMemo } from 'react'
import { Search, Save, X, CheckCheck, ChevronLeft, ChevronRight } from 'lucide-react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { PURCHASE_RETURN_DRAFT_METHODS, PURCHASE_RETURN_REASONS, isCreatePurchaseReturnDraftRequest,
  isReplacePurchaseReturnDraftRequest } from '../../../../../shared/contracts/purchase-returns'
import type { PurchaseReturnRecord, PurchaseReturnReason, PurchaseReturnLineDraft,
  CreatePurchaseReturnDraftRequest, ReplacePurchaseReturnDraftRequest, PurchaseReturnSourceListResult, PurchaseReturnSourceLinesResult, PurchaseReturnSourceLinesRequest } from '../../../../../shared/contracts/purchase-returns'
import { parsePurchaseDecimal } from '../../../../../shared/contracts/purchase-order-options'
import { isInventoryUuid, isInventoryScale, isPurchaseNonnegativeInt64 } from '../../../../../shared/contracts/purchasing-validation'
import { purchaseReturnApi, usePurchaseReturnMutation, purchaseReturnErrorKey, formatPurchaseReturnScaled,
  purchaseReturnUiButton, purchaseReturnUiCard, purchaseReturnUiControl } from '../hooks/usePurchaseReturnResources'
import type { PurchaseReturnScope } from '../hooks/usePurchaseReturnResources'
import PurchaseReturnWorkflowFeedback from './PurchaseReturnWorkflowFeedback'

export interface PurchaseReturnDraftFormProps {
  readonly identityKey: string
  readonly scope: PurchaseReturnScope
  readonly canManage: boolean
  readonly initial?: PurchaseReturnRecord
  readonly onSaved: (record: PurchaseReturnRecord) => void
  readonly onCancel: () => void
  readonly onBusyChange?: (busy: boolean) => void
}
const labels = {
  fa: { invoice: 'فاکتور اصلی خرید', search: 'جستجوی شماره فاکتور یا نام فروشنده', select: 'انتخاب', change: 'تغییر فاکتور', available: 'مقدار قابل برگشت', quantity: 'مقدار برگشت', product: 'جنس', none: 'فاکتور قابل نمایش پیدا نشد.', empty: 'هیچ مقدار قابل برگشت وجود ندارد.', invalid: 'مقدار برگشت را بررسی کنید.', scope: 'فاکتورهای خرید قابل برگشت' },
  ps: { invoice: 'د پېرلو اصلي بل', search: 'د بل شمېره یا د پلورونکي نوم ولټوئ', select: 'ټاکل', change: 'بل بدلول', available: 'د بېرته ستنولو وړ مقدار', quantity: 'د بېرته ستنولو مقدار', product: 'جنس', none: 'بل ونه موندل شو.', empty: 'د بېرته ستنولو وړ مقدار نشته.', invalid: 'مقدار وګورئ.', scope: 'د بېرته ستنولو وړ پېرود بلونه' },
  en: { invoice: 'Original purchase invoice', search: 'Search invoice number or supplier', select: 'Select', change: 'Change invoice', available: 'Returnable quantity', quantity: 'Return quantity', product: 'Product', none: 'No matching invoices.', empty: 'No remaining returnable quantity.', invalid: 'Check the return quantities.', scope: 'Eligible purchase invoices' }
} as const
interface Selection { readonly lineKey: string; readonly quantity: string; readonly reason: PurchaseReturnReason }
const reasons = PURCHASE_RETURN_REASONS.filter(value => !['EXPIRED','PRICE_CORRECTION','AGREEMENT'].includes(value))

function Content({ identityKey, scope, canManage, initial, onSaved, onCancel, onBusyChange }: PurchaseReturnDraftFormProps): React.JSX.Element {
  const { t, i18n } = useTranslation('purchaseReturns')
  const text = labels[i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa']
  const [invoiceId, setInvoiceId] = useState(initial?.originalPurchaseInvoiceId ?? '')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [list, setList] = useState<{ key: string; value: PurchaseReturnSourceListResult } | null>(null)
  const [details, setDetails] = useState<{ key: string; value: PurchaseReturnSourceLinesResult } | null>(null)
  const [readError, setReadError] = useState<{ key: string; message: string } | null>(null)
  const [reason, setReason] = useState<PurchaseReturnReason>(initial?.reason ?? 'DEFECTIVE')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [selection, setSelection] = useState<Record<string, Selection>>(() => Object.fromEntries((initial?.lines ?? []).map(line => [line.originalPurchaseInvoiceLineId, { lineKey: line.lineKey, quantity: formatPurchaseReturnScaled(line.returnedQuantityScaled,line.quantityScale), reason: line.reason }])))
  const [idempotencyKey] = useState(() => crypto.randomUUID())
  const [pending, setPending] = useState<{ create: CreatePurchaseReturnDraftRequest; replace: ReplacePurchaseReturnDraftRequest | null } | null>(null)
  const retryLabel = i18n.language.startsWith('en') ? 'Retry same request' : i18n.language.startsWith('ps') ? 'هماغه غوښتنه بیا هڅه' : 'تلاش مجدد همان درخواست'
  const pendingLabel = i18n.language.startsWith('en') ? 'Result not confirmed. Retry the same request or close and verify the document before creating another.' : i18n.language.startsWith('ps') ? 'پایله نه ده تایید شوې. هماغه غوښتنه بیا واستوئ یا سند وګورئ.' : 'نتیجه تأیید نشده است. همان درخواست را دوباره ارسال کنید یا قبل از ایجاد سند جدید، نتیجه را بررسی کنید.'
  const allLabel = i18n.language.startsWith('en') ? 'All remaining' : i18n.language.startsWith('ps') ? 'ټول پاتې مقدار' : 'تمام باقی‌مانده'
  const [validationError, setValidationError] = useState<string | null>(null)
  const mutation = usePurchaseReturnMutation()
  const locked = useRef(false)
  const editable = canManage && (!initial || (initial.status === 'DRAFT' && initial.legalEntityId === scope.legalEntityId && initial.branchId === scope.branchId))
  const disabled = !editable || mutation.saving || !!pending
  const listKey = JSON.stringify([identityKey,scope.legalEntityId,scope.branchId,query,page,revision])
  const detailKey = JSON.stringify([identityKey,scope.legalEntityId,scope.branchId,invoiceId,initial?.id,revision])
  useEffect(() => {
    const timer = window.setTimeout(() => { setQuery(search.trim()); setPage(1) }, 250)
    return () => window.clearTimeout(timer)
  }, [search])
  useEffect(() => {
    if (!editable || invoiceId || pending) return
    let active = true
    void window.api.rpc.invoke<PurchaseReturnSourceListResult>(PURCHASE_RETURN_DRAFT_METHODS.SOURCE_LIST,
      { ...scope, search: query, page, pageSize: 20 }).then(value => {
        if (!active) return
        if (!value || value.page !== page || value.pageSize !== 20 || !Array.isArray(value.items) ||
          value.items.length > 20 || !Number.isSafeInteger(value.total) || value.total < 0 || value.totalPages !== Math.ceil(value.total / 20) ||
          new Set(value.items.map(row => row?.id)).size !== value.items.length ||
          value.items.some(row => !row || !isInventoryUuid(row.id) || typeof row.invoiceCode !== 'string' || typeof row.supplierName !== 'string')) throw new Error('INVALID_RESPONSE')
        setList({ key: listKey, value })
      }).catch((error: unknown) => { if (active) setReadError({ key: listKey, message: purchaseReturnErrorKey(error) }) })
    return () => { active = false }
  }, [listKey, editable, invoiceId, scope.legalEntityId, scope.branchId, page, query, pending])
  useEffect(() => {
    if (!editable || !invoiceId || pending) return
    let active = true
    const request: PurchaseReturnSourceLinesRequest = { ...scope, invoiceId, ...(initial ? { returnId: initial.id } : {}) }
    void window.api.rpc.invoke<PurchaseReturnSourceLinesResult>(PURCHASE_RETURN_DRAFT_METHODS.SOURCE_LINES,request).then(value => {
      if (!active) return
      if (!value || value.id !== invoiceId || value.legalEntityId !== scope.legalEntityId || value.branchId !== scope.branchId ||
        !Array.isArray(value.items) || value.items.length < 1 || value.items.length > 100 ||
        new Set(value.items.map(row => row?.id)).size !== value.items.length ||
        value.items.some(row => !row || !isInventoryUuid(row.id) || !isInventoryScale(row.quantityScale) ||
          !isPurchaseNonnegativeInt64(row.availableQuantityScaled) || typeof row.productName !== 'string')) throw new Error('INVALID_RESPONSE')
      setDetails({ key: detailKey, value })
    }).catch((error: unknown) => { if (active) setReadError({ key: detailKey, message: purchaseReturnErrorKey(error) }) })
    return () => { active = false }
  }, [detailKey, editable, invoiceId, scope.legalEntityId, scope.branchId, initial?.id, pending])
  const invoices = list?.key === listKey ? list.value : null
  const source = details?.key === detailKey ? details.value : null
  const sourceById = useMemo(() => new Map(source?.items.map(row => [row.id, row]) ?? []), [source])
  const eligible = useMemo(() => source?.items.filter(row => BigInt(row.availableQuantityScaled) > 0n || !!selection[row.id]?.quantity) ?? [], [source, selection])
  const error = readError?.key === (invoiceId ? detailKey : listKey) ? readError.message : null
  const loading = editable && !error && (invoiceId ? !source : !invoices)
  function changeInvoice(id: string): void {
    if (disabled || locked.current) return
    setInvoiceId(id); setSelection({}); setValidationError(null); setReadError(null)
    setRevision(n => n + 1)
  }
  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!editable || mutation.saving || locked.current) return
    let request = pending
    if (!request) {
      if (!source || error) return
      const lines: PurchaseReturnLineDraft[] = []
      for (const [id, item] of Object.entries(selection)) {
        if (!item.quantity.trim()) continue
        const option = sourceById.get(id)
        const parsed = option ? parsePurchaseDecimal(item.quantity, option.quantityScale) : null
        if (!option || !parsed || BigInt(parsed.scaled) <= 0n || BigInt(parsed.scaled) > BigInt(option.availableQuantityScaled)) {
          setValidationError('errors.invalidForm'); return
        }
        lines.push({ lineKey: item.lineKey, originalPurchaseInvoiceLineId: id, returnedQuantityScaled: parsed.scaled, reason: item.reason, disposition: 'RETURN_TO_SUPPLIER' })
      }
      const fields = { reason, description: description.trim() || null, lines }
      const create = { ...scope, ...fields, originalPurchaseInvoiceId: invoiceId, idempotencyKey }
      const replace = initial ? { ...scope, ...fields, returnId: initial.id, version: initial.version } : null
      if (!(replace ? isReplacePurchaseReturnDraftRequest(replace) : isCreatePurchaseReturnDraftRequest(create))) { setValidationError('errors.invalidForm'); return }
      request = { create, replace }
      setPending(request)
    }
    const fixed = request
    locked.current = true
    onBusyChange?.(true)
    setValidationError(null)
    try {
      const saved = await mutation.execute(async () => {
        const result = fixed.replace ? await purchaseReturnApi.replaceDraft(fixed.replace) : await purchaseReturnApi.create(fixed.create)
        const expected = fixed.replace ?? fixed.create
        if (!result || !isInventoryUuid(result.id) || result.legalEntityId !== scope.legalEntityId || result.branchId !== scope.branchId ||
          result.originalPurchaseInvoiceId !== fixed.create.originalPurchaseInvoiceId || result.status !== 'DRAFT' ||
          !Array.isArray(result.lines) || result.lines.length !== expected.lines.length || result.expectedLineCount !== expected.lines.length ||
          !expected.lines.every(input => result.lines.some(row => row.lineKey === input.lineKey &&
            row.originalPurchaseInvoiceLineId === input.originalPurchaseInvoiceLineId && row.returnedQuantityScaled === input.returnedQuantityScaled &&
            row.reason === input.reason && row.disposition === input.disposition)) ||
          (initial ? result.id !== initial.id || result.returnCode !== initial.returnCode || result.version !== initial.version + 1 : !/^PR-\d{6,12}$/.test(result.returnCode) || result.version !== 1)) throw new Error('INVALID_RESPONSE')
        return result
      })
      setPending(null)
      onSaved(saved)
    } catch (err: unknown) {
      const key = purchaseReturnErrorKey(err)
      if (['errors.INVALID_PAYLOAD', 'errors.INVALID_REQUEST', 'errors.ACCESS_DENIED', 'errors.AUTH_REQUIRED'].includes(key)) setPending(null)
      if (key === 'errors.invalidResponse') setValidationError(key)
    } finally { locked.current = false; onBusyChange?.(false) }
  }
  return <form onSubmit={event => void submit(event)} className={`${purchaseReturnUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
    <h2 className="text-lg font-bold">{t(initial ? 'forms.edit' : 'forms.create')}{initial && <bdi className="ms-2">{initial.returnCode}</bdi>}</h2>
    <fieldset disabled={disabled} className="min-w-0 mb-pro-surface space-y-2.5">
      <h3 className="font-medium">{text.invoice}</h3>
      {!invoiceId && <div className="space-y-2">
        <p className="text-xs text-content-secondary">{text.scope}</p>
        <label className="flex gap-2 items-center"><Search size={17} aria-hidden/><input className={`${purchaseReturnUiControl} rounded-app-md!`} aria-label={text.search} placeholder={text.search} maxLength={120} value={search} onChange={event => setSearch(event.target.value)}/></label>
        <div className="max-h-64 overflow-y-auto divide-y divide-line">{invoices?.items.map(row => <button type="button" key={row.id} className="block w-full p-2 text-start hover:bg-surface-secondary" disabled={search.trim() !== query || loading || !!error} onClick={() => changeInvoice(row.id)}><bdi>{row.invoiceCode}</bdi> · {row.supplierName}</button>)}</div>
        {invoices && !invoices.items.length && <p className="text-sm">{text.none}</p>}
        <div className="flex justify-end gap-2 items-center"><button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-8! py-1!`} disabled={loading || page <= 1} aria-label={t('actions.previous')} title={t('actions.previous')} onClick={() => setPage(n => n-1)}><ChevronLeft size={16} className="rtl:rotate-180" aria-hidden="true"/></button><bdi className="text-sm">{page}/{Math.max(1,invoices?.totalPages ?? 1)}</bdi><button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-8! py-1!`} disabled={loading || !invoices || page >= invoices.totalPages} aria-label={t('actions.next')} title={t('actions.next')} onClick={() => setPage(n => n+1)}><ChevronRight size={16} className="rtl:rotate-180" aria-hidden="true"/></button></div>
      </div>}
      {invoiceId && <div className="flex flex-wrap justify-between items-center gap-2"><span>{source && <><bdi>{source.invoiceCode}</bdi> · {source.supplierName}</>}</span>{!initial && <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-8! py-1!`} onClick={() => changeInvoice('')}>{text.change}</button>}</div>}
      <PurchaseReturnWorkflowFeedback loading={loading} error={error}/>
      {error && <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-8! py-1!`} onClick={() => { setReadError(null); setRevision(n => n+1) }}>{t('actions.refresh')}</button>}
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">{t('fields.reason')}<select className={`${purchaseReturnUiControl} rounded-app-md!`} value={reason} onChange={event => { const next = event.target.value as PurchaseReturnReason; setReason(next); }}>{reasons.map(value => <option key={value} value={value}>{t(`reasons.${value}`,{defaultValue:value})}</option>)}</select></label>
      <label className="text-sm">{t('fields.description')}<textarea className={`${purchaseReturnUiControl} rounded-app-md!`} maxLength={1000} rows={2} value={description} onChange={event=>setDescription(event.target.value)}/></label></div>
      {source && <div className="space-y-2"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{t('fields.lines')}</h3>
        <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-8! py-1!`} disabled={!eligible.some(row => BigInt(row.availableQuantityScaled) > 0n)} onClick={() => setSelection(old => Object.fromEntries(eligible.filter(row => BigInt(row.availableQuantityScaled) > 0n).map(row => [row.id, { lineKey: old[row.id]?.lineKey ?? crypto.randomUUID(), reason: old[row.id]?.reason ?? reason, quantity: formatPurchaseReturnScaled(row.availableQuantityScaled, row.quantityScale) }])))}><CheckCheck size={16} aria-hidden className="inline me-2"/>{allLabel}</button></div>
        {!eligible.length && <p>{text.empty}</p>}{eligible.map(row => {
        const item = selection[row.id]
        const quantity = item?.quantity ?? ''
        const parsed = parsePurchaseDecimal(quantity,row.quantityScale)
        const invalid = !!quantity && (!parsed || BigInt(parsed.scaled)<=0n || BigInt(parsed.scaled)>BigInt(row.availableQuantityScaled))
        return <div key={row.id} className="grid gap-2 border border-line rounded-app-sm p-3 sm:grid-cols-2"><div><strong>{row.productName}{row.variantName ? ` · ${row.variantName}` : ''}</strong><p className="text-sm text-content-secondary">{text.available}: <bdi>{formatDisplayScaled(row.availableQuantityScaled,row.quantityScale)}</bdi> {row.unitName}</p></div><label className="text-sm">{text.quantity}<input className={`${purchaseReturnUiControl} rounded-app-md!`} dir="ltr" inputMode="decimal" maxLength={48} value={quantity} disabled={row.availableQuantityScaled==='0' && !quantity} aria-invalid={invalid} onChange={event=>{const value=event.target.value;setSelection(old=>({...old,[row.id]:{lineKey:old[row.id]?.lineKey ?? crypto.randomUUID(),reason:old[row.id]?.reason ?? reason,quantity:value}}))}}/>{invalid && <span className="text-xs text-danger">{text.invalid}</span>}</label>{item && quantity.trim() && <label className="text-sm sm:col-span-2">{t('fields.lineReason')}<select className={`${purchaseReturnUiControl} rounded-app-md!`} value={item.reason} onChange={event=>{const next=event.target.value as PurchaseReturnReason;setSelection(old=>({...old,[row.id]:{...item,reason:next}}))}}>{reasons.map(value=><option key={value} value={value}>{t(`reasons.${value}`,{defaultValue:value})}</option>)}</select></label>}</div>
      })}</div>}
    </fieldset>
    <PurchaseReturnWorkflowFeedback saving={mutation.saving} error={validationError ?? mutation.error}/>
    {pending && !mutation.saving && <p role="alert" className="text-sm">{pendingLabel}</p>}
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-8! py-1!`} disabled={mutation.saving} onClick={onCancel}><X size={16} aria-hidden className="inline me-2"/>{t('actions.cancel')}</button>
      <button type="submit" className={`${purchaseReturnUiButton} rounded-app-md! min-h-8! py-1!`} disabled={!editable || mutation.saving || (!pending && (!source || !!error || !Object.values(selection).some(item => item.quantity.trim())))}><Save size={16} aria-hidden className="inline me-2"/>{pending ? retryLabel : t('actions.save')}</button>
    </div>
  </form>
}
export default function PurchaseReturnDraftForm(props: PurchaseReturnDraftFormProps): React.JSX.Element {
  return <Content key={JSON.stringify([props.identityKey,props.scope.legalEntityId,props.scope.branchId,props.initial?.id,props.initial?.version])} {...props}/>
}
