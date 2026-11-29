// src/renderer/src/features/purchase-returns/components/PurchaseReturnReadinessPanel.tsx
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PurchaseReturnRecord } from '../../../../../shared/contracts/purchase-returns'
import type { PurchaseReturnLineReadinessResult } from
  '../../../../../shared/contracts/purchase-return-line-readiness'
import type { PurchaseReturnCreditReadinessResult } from
  '../../../../../shared/contracts/purchase-return-credit-readiness'
import { purchaseReturnApi, purchaseReturnErrorKey,
  purchaseReturnUiButton, purchaseReturnUiCard, formatPurchaseReturnScaled } from '../hooks/usePurchaseReturnResources'
import type { PurchaseReturnScope } from '../hooks/usePurchaseReturnResources'
import PurchaseReturnWorkflowFeedback from './PurchaseReturnWorkflowFeedback'

export interface PurchaseReturnReadinessPanelProps {
  readonly identityKey: string
  readonly scope: PurchaseReturnScope
  readonly record: PurchaseReturnRecord
  readonly canCheckStock: boolean
  readonly canCheckCredit: boolean
  readonly onUpdated?: () => void
}

export default function PurchaseReturnReadinessPanel({ identityKey, scope, record,
  canCheckStock, canCheckCredit, onUpdated }: PurchaseReturnReadinessPanelProps): React.JSX.Element {
  const { t,i18n } = useTranslation('purchaseReturns')
  const lang=(i18n.resolvedLanguage??i18n.language).split('-')[0]
  const copy=lang==='ps'?{title:'د بېرته ستنولو مالي ثبت',confirm:'تاییدوم چې عرضه کوونکي دا اعتبار منلی دی.',post:'مالي ثبت',done:'اعتبار ثبت شو',pending:'مالي ثبت لا نه دی شوی',review:'بیا کتنه',credit:'د بېرته ستنولو اعتبار'}:lang==='en'?{title:'Return financial posting',confirm:'I confirm the supplier has accepted this credit.',post:'Post supplier credit',done:'Credit posted',pending:'Credit not posted',review:'Review again',credit:'Return credit'}:{title:'ثبت مالی برگشت',confirm:'تأیید می‌کنم که فروشنده این اعتبار را پذیرفته است.',post:'ثبت اعتبار فروشنده',done:'اعتبار ثبت شد',pending:'اعتبار هنوز ثبت نشده است',review:'بررسی مجدد',credit:'اعتبار برگشت'}
  const [confirmed,setConfirmed]=useState(false)
  const [posting,setPosting]=useState(false)
  const busy=useRef(false)
  async function postCredit():Promise<void>{
    if(busy.current||!confirmed||!credit?.financialPostingEnabled||!credit.fingerprint)return
    busy.current=true;setPosting(true);setError(null)
    try{
      const result=await purchaseReturnApi.postCredit({...scope,returnId:record.id,version:record.version,fingerprint:credit.fingerprint,confirmed:true})
      if(result.returnId!==record.id||result.version!==record.version||!result.creditApplied||!result.journalCode)throw new Error('INVALID_RESPONSE')
      setCredit(result);setConfirmed(false);onUpdated?.()
    }catch(failure:unknown){setError(purchaseReturnErrorKey(failure))}finally{busy.current=false;setPosting(false)}
  }
  const [revision, setRevision] = useState(0)
  const [stock, setStock] = useState<PurchaseReturnLineReadinessResult | null>(null)
  const [credit, setCredit] = useState<PurchaseReturnCreditReadinessResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!canCheckStock && !canCheckCredit) return
    let current = true
    const request = { ...scope, returnId: record.id }
    setStock(null)
    setCredit(null)
    setConfirmed(false)
    setLoading(true)
    setError(null)
    const tasks: Promise<void>[] = []
    if (canCheckStock && record.status!=='POSTED' && record.status!=='CANCELLED' && record.status!=='VOIDED') tasks.push(purchaseReturnApi.lineReadiness(request).then((result) => {
      if (!current) return
      if (result.returnId !== record.id || result.version !== record.version ||
        !Array.isArray(result.items)) throw new Error('INVALID_RESPONSE')
      setStock(result)
    }))
    if (canCheckCredit) tasks.push(purchaseReturnApi.creditReadiness(request).then((result) => {
      if (!current) return
      if (result.returnId !== record.id || result.version !== record.version ||
        typeof result.creditApplied !== 'boolean' || typeof result.financialPostingEnabled !== 'boolean' || !Array.isArray(result.currencies) || !Array.isArray(result.blockers)) {
        throw new Error('INVALID_RESPONSE')
      }
      setCredit(result)
    }))
    void Promise.all(tasks).catch((failure: unknown) => {
      if (current) setError(purchaseReturnErrorKey(failure))
    }).finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [identityKey, scope.legalEntityId, scope.branchId, record.id, record.version,
    canCheckStock, canCheckCredit, revision])
  if ((!canCheckStock || record.status==='POSTED' || record.status==='CANCELLED' || record.status==='VOIDED') && !canCheckCredit) return <></>
  return <section className={`${purchaseReturnUiCard} space-y-3`}>
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-semibold">{t('sections.readiness', { defaultValue: 'Stock and credit readiness' })}</h3>
      <button type="button" className={purchaseReturnUiButton} disabled={loading||posting}
        onClick={() => setRevision((value) => value + 1)}>
        {t('actions.refresh', { defaultValue: 'Refresh' })}</button>
    </div>
    <PurchaseReturnWorkflowFeedback loading={loading||posting} error={error}/>
    {stock && <div className="space-y-1 text-sm">
      <p>{t('fields.stockReady', { defaultValue: 'Stock ready' })}: {stock.stockReady ? t('messages.yes') : t('messages.no')}</p>
      <ul>{stock.items.map((item) => <li key={item.lineKey}>
        {record.lines.find(line=>line.lineKey===item.lineKey)?.productNameSnapshot??'—'}: {item.stockIssueCode}</li>)}</ul>
    </div>}
    {credit && <div className="space-y-1 text-sm">
      <h4 className="font-semibold">{copy.title}</h4>
      <p role="status">{credit.creditApplied?`${copy.done} · ${credit.journalCode??''}`:copy.pending}</p>
      <ul>{credit.currencies.map((item) => <li key={item.currencyCode}>
        {item.currencyCode}: {formatPurchaseReturnScaled(item.returnTotalMinor,credit.minorUnits??-1)} · {item.supplierPayableAccountReady ? t('fields.payableReady') : t('fields.payableUnavailable')}
      </li>)}</ul>
      <ul>{credit.blockers.map((item) => <li key={item}>{t(`blockers.${item}`, { defaultValue: item })}</li>)}</ul>
      {credit.financialPostingEnabled&&!credit.creditApplied&&credit.fingerprint&&<div className="space-y-2">
        <label className="flex gap-2"><input type="checkbox" checked={confirmed} disabled={posting} onChange={e=>setConfirmed(e.target.checked)}/>{copy.confirm}</label>
        <button type="button" className={purchaseReturnUiButton} disabled={posting||!confirmed} onClick={()=>void postCredit()}>{copy.post}</button>
      </div>}
    </div>}
  </section>
}
