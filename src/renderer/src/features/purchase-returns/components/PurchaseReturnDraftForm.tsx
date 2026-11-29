// src/renderer/src/features/purchase-returns/components/PurchaseReturnDraftForm.tsx
import { useEffect, useState, useRef } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { PURCHASE_RETURN_DRAFT_METHODS, PURCHASE_RETURN_REASONS, isCreatePurchaseReturnDraftRequest,
  isReplacePurchaseReturnDraftRequest } from '../../../../../shared/contracts/purchase-returns'
import type { PurchaseReturnRecord, PurchaseReturnReason, PurchaseReturnLineDraft,
  PurchaseReturnSourceListResult, PurchaseReturnSourceLinesResult, PurchaseReturnSourceLinesRequest } from '../../../../../shared/contracts/purchase-returns'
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
}
const labels = {
  fa: { invoice: 'فاکتور اصلی خرید', search: 'جستجوی شماره فاکتور یا نام فروشنده', select: 'انتخاب', change: 'تغییر فاکتور', available: 'مقدار قابل برگشت', quantity: 'مقدار برگشت', product: 'جنس', none: 'فاکتور قابل نمایش پیدا نشد.', empty: 'هیچ مقدار قابل برگشت وجود ندارد.', invalid: 'مقدار برگشت را بررسی کنید.', scope: 'فعلاً فاکتورهای بدون تخفیف و مالیات قابل انتخاب هستند.' },
  ps: { invoice: 'د پېرلو اصلي بل', search: 'د بل شمېره یا د پلورونکي نوم ولټوئ', select: 'ټاکل', change: 'بل بدلول', available: 'د بېرته ستنولو وړ مقدار', quantity: 'د بېرته ستنولو مقدار', product: 'جنس', none: 'بل ونه موندل شو.', empty: 'د بېرته ستنولو وړ مقدار نشته.', invalid: 'مقدار وګورئ.', scope: 'اوس یوازې له تخفیف او مالیې پرته بلونه ټاکل کېدای شي.' },
  en: { invoice: 'Original purchase invoice', search: 'Search invoice number or supplier', select: 'Select', change: 'Change invoice', available: 'Returnable quantity', quantity: 'Return quantity', product: 'Product', none: 'No matching invoices.', empty: 'No remaining returnable quantity.', invalid: 'Check the return quantities.', scope: 'Only invoices without discount or tax are supported at present.' }
} as const
interface Selection { readonly lineKey: string; readonly quantity: string; readonly reason: PurchaseReturnReason }
const reasons = PURCHASE_RETURN_REASONS.filter(value => !['EXPIRED','PRICE_CORRECTION','AGREEMENT'].includes(value))

function Content({ identityKey, scope, canManage, initial, onSaved, onCancel }: PurchaseReturnDraftFormProps): React.JSX.Element {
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
  const [validationError, setValidationError] = useState<string | null>(null)
  const mutation = usePurchaseReturnMutation()
  const locked = useRef(false)
  const editable = canManage && (!initial || initial.status === 'DRAFT')
  const disabled = !editable || mutation.saving
  const listKey = JSON.stringify([identityKey,scope.legalEntityId,scope.branchId,query,page,revision])
  const detailKey = JSON.stringify([identityKey,scope.legalEntityId,scope.branchId,invoiceId,initial?.id,revision])
  useEffect(() => {
    const timer = window.setTimeout(() => { setQuery(search.trim()); setPage(1) }, 250)
    return () => window.clearTimeout(timer)
  }, [search])
  useEffect(() => {
    if (!editable || invoiceId) return
    let active = true
    void window.api.rpc.invoke<PurchaseReturnSourceListResult>(PURCHASE_RETURN_DRAFT_METHODS.SOURCE_LIST,
      { ...scope, search: query, page, pageSize: 20 }).then(value => {
        if (!active) return
        if (!value || value.page !== page || value.pageSize !== 20 || !Array.isArray(value.items) ||
          value.items.length > 20 || !Number.isSafeInteger(value.totalPages) || value.totalPages < 0 ||
          value.items.some(row => !isInventoryUuid(row.id) || typeof row.invoiceCode !== 'string' || typeof row.supplierName !== 'string')) throw new Error('INVALID_RESPONSE')
        setList({ key: listKey, value })
      }).catch((error: unknown) => { if (active) setReadError({ key: listKey, message: purchaseReturnErrorKey(error) }) })
    return () => { active = false }
  }, [listKey, editable, invoiceId, scope.legalEntityId, scope.branchId, page, query])
  useEffect(() => {
    if (!editable || !invoiceId) return
    let active = true
    const request: PurchaseReturnSourceLinesRequest = { ...scope, invoiceId, ...(initial ? { returnId: initial.id } : {}) }
    void window.api.rpc.invoke<PurchaseReturnSourceLinesResult>(PURCHASE_RETURN_DRAFT_METHODS.SOURCE_LINES,request).then(value => {
      if (!active) return
      if (!value || value.id !== invoiceId || value.legalEntityId !== scope.legalEntityId || value.branchId !== scope.branchId ||
        !Array.isArray(value.items) || value.items.length < 1 || value.items.length > 100 ||
        new Set(value.items.map(row => row.id)).size !== value.items.length ||
        value.items.some(row => !isInventoryUuid(row.id) || !isInventoryScale(row.quantityScale) ||
          !isPurchaseNonnegativeInt64(row.availableQuantityScaled) || typeof row.productName !== 'string')) throw new Error('INVALID_RESPONSE')
      setDetails({ key: detailKey, value })
    }).catch((error: unknown) => { if (active) setReadError({ key: detailKey, message: purchaseReturnErrorKey(error) }) })
    return () => { active = false }
  }, [detailKey, editable, invoiceId, scope.legalEntityId, scope.branchId, initial?.id])
  const invoices = list?.key === listKey ? list.value : null
  const source = details?.key === detailKey ? details.value : null
  const error = readError?.key === (invoiceId ? detailKey : listKey) ? readError.message : null
  const loading = editable && !error && (invoiceId ? !source : !invoices)
  function changeInvoice(id: string): void {
    setInvoiceId(id); setSelection({}); setValidationError(null); setReadError(null)
    setRevision(n => n + 1)
  }
  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (disabled || locked.current || !source || error) return
    const lines: PurchaseReturnLineDraft[] = []
    for (const [id, item] of Object.entries(selection)) {
      if (!item.quantity.trim()) continue
      const option = source.items.find(row => row.id === id)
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
    locked.current = true
    setValidationError(null)
    try {
      const saved = await mutation.execute(() => replace ? purchaseReturnApi.replaceDraft(replace) : purchaseReturnApi.create(create))
      if (!saved || saved.legalEntityId !== scope.legalEntityId || saved.branchId !== scope.branchId || saved.originalPurchaseInvoiceId !== invoiceId || saved.status !== 'DRAFT' || saved.lines.length !== lines.length ||
        (initial ? saved.id !== initial.id || saved.returnCode !== initial.returnCode || saved.version !== initial.version + 1 : !/^PR-\d{6,12}$/.test(saved.returnCode) || saved.version !== 1)) throw new Error('INVALID_RESPONSE')
      onSaved(saved)
    } catch (err: unknown) { if (err instanceof Error && err.message === 'INVALID_RESPONSE') setValidationError('errors.invalidResponse') }
    finally { locked.current = false }
  }
  return <form onSubmit={event => void submit(event)} className={`${purchaseReturnUiCard} space-y-4`}>
    <h2 className="text-lg font-bold">{t(initial ? 'forms.edit' : 'forms.create')}{initial && <bdi className="ms-2">{initial.returnCode}</bdi>}</h2>
    <fieldset disabled={disabled} className="space-y-4">
      <h3 className="font-medium">{text.invoice}</h3>
      {!invoiceId && <div className="space-y-2">
        <p className="text-xs text-content-secondary">{text.scope}</p>
        <input className={purchaseReturnUiControl} aria-label={text.search} placeholder={text.search} maxLength={120} value={search} onChange={event => setSearch(event.target.value)}/>
        <div className="max-h-64 overflow-y-auto divide-y divide-line">{invoices?.items.map(row => <button type="button" key={row.id} className="block w-full p-2 text-start hover:bg-surface-secondary" disabled={search.trim() !== query || loading || !!error} onClick={() => changeInvoice(row.id)}><bdi>{row.invoiceCode}</bdi> · {row.supplierName}</button>)}</div>
        {invoices && !invoices.items.length && <p className="text-sm">{text.none}</p>}
        <div className="flex justify-end gap-2 items-center"><button type="button" className={purchaseReturnUiButton} disabled={loading || page <= 1} onClick={() => setPage(n => n-1)}>{t('actions.previous')}</button><bdi>{page}/{Math.max(1,invoices?.totalPages ?? 1)}</bdi><button type="button" className={purchaseReturnUiButton} disabled={loading || !invoices || page >= invoices.totalPages} onClick={() => setPage(n => n+1)}>{t('actions.next')}</button></div>
      </div>}
      {invoiceId && <div className="flex flex-wrap justify-between items-center gap-2"><span>{source && <><bdi>{source.invoiceCode}</bdi> · {source.supplierName}</>}</span>{!initial && <button type="button" className={purchaseReturnUiButton} onClick={() => changeInvoice('')}>{text.change}</button>}</div>}
      <PurchaseReturnWorkflowFeedback loading={loading} error={error}/>
      {error && <button type="button" className={purchaseReturnUiButton} onClick={() => { setReadError(null); setRevision(n => n+1) }}>{t('actions.refresh')}</button>}
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">{t('fields.reason')}<select className={purchaseReturnUiControl} value={reason} onChange={event => { const next = event.target.value as PurchaseReturnReason; setReason(next); }}>{reasons.map(value => <option key={value} value={value}>{t(`reasons.${value}`,{defaultValue:value})}</option>)}</select></label>
      <label className="text-sm">{t('fields.description')}<textarea className={purchaseReturnUiControl} maxLength={1000} rows={2} value={description} onChange={event=>setDescription(event.target.value)}/></label></div>
      {source && <div className="space-y-2"><h3 className="font-semibold">{t('fields.lines')}</h3>{source.items.every(row=>row.availableQuantityScaled==='0') && <p>{text.empty}</p>}{source.items.map(row => {
        const item = selection[row.id]
        const quantity = item?.quantity ?? ''
        const parsed = parsePurchaseDecimal(quantity,row.quantityScale)
        const invalid = !!quantity && (!parsed || BigInt(parsed.scaled)<=0n || BigInt(parsed.scaled)>BigInt(row.availableQuantityScaled))
        return <div key={row.id} className="grid gap-2 border border-line rounded-lg p-3 sm:grid-cols-2"><div><strong>{row.productName}{row.variantName ? ` · ${row.variantName}` : ''}</strong><p className="text-sm text-content-secondary">{text.available}: <bdi>{formatPurchaseReturnScaled(row.availableQuantityScaled,row.quantityScale)}</bdi> {row.unitName}</p></div><label className="text-sm">{text.quantity}<input className={purchaseReturnUiControl} dir="ltr" inputMode="decimal" maxLength={48} value={quantity} disabled={row.availableQuantityScaled==='0'} aria-invalid={invalid} onChange={event=>{const value=event.target.value;setSelection(old=>({...old,[row.id]:{lineKey:old[row.id]?.lineKey ?? crypto.randomUUID(),reason:old[row.id]?.reason ?? reason,quantity:value}}))}}/>{invalid && <span className="text-xs text-danger">{text.invalid}</span>}</label>{item && quantity.trim() && <label className="text-sm sm:col-span-2">{t('fields.lineReason')}<select className={purchaseReturnUiControl} value={item.reason} onChange={event=>{const next=event.target.value as PurchaseReturnReason;setSelection(old=>({...old,[row.id]:{...item,reason:next}}))}}>{reasons.map(value=><option key={value} value={value}>{t(`reasons.${value}`,{defaultValue:value})}</option>)}</select></label>}</div>
      })}</div>}
    </fieldset>
    <PurchaseReturnWorkflowFeedback saving={mutation.saving} error={validationError ?? mutation.error}/>
    <div className="flex flex-wrap justify-end gap-2"><button type="button" className={purchaseReturnUiButton} disabled={mutation.saving} onClick={onCancel}>{t('actions.cancel')}</button><button type="submit" className={`${purchaseReturnUiButton} bg-brand text-white`} disabled={disabled || !source || !!error || !Object.values(selection).some(item=>item.quantity.trim())}>{t('actions.save')}</button></div>
  </form>
}
export default function PurchaseReturnDraftForm(props: PurchaseReturnDraftFormProps): React.JSX.Element {
  return <Content key={JSON.stringify([props.identityKey,props.scope.legalEntityId,props.scope.branchId,props.initial?.id,props.initial?.version])} {...props}/>
}
