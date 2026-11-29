// src/renderer/src/features/purchase-returns/components/PurchaseReturnListPanel.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PURCHASE_RETURN_STATUSES } from '../../../../../shared/contracts/purchase-returns'
import type { PurchaseReturnStatus, PurchaseReturnSummary, PurchaseReturnListRequest } from
  '../../../../../shared/contracts/purchase-returns'
import { usePurchaseReturnReportPage,
  purchaseReturnUiButton, purchaseReturnUiCard, purchaseReturnUiControl, formatPurchaseReturnScaled } from
  '../hooks/usePurchaseReturnResources'
import type { PurchaseReturnScope } from '../hooks/usePurchaseReturnResources'
import PurchaseReturnWorkflowFeedback from './PurchaseReturnWorkflowFeedback'

export interface PurchaseReturnListPanelProps {
  readonly identityKey: string
  readonly scope: PurchaseReturnScope | null
  readonly canView: boolean
  readonly canManage: boolean
  readonly revision?: number
  readonly onSelect: (item: PurchaseReturnSummary) => void
  readonly onCreate: () => void
}

export default function PurchaseReturnListPanel({ identityKey, scope, canView, canManage,
  revision = 0, onSelect, onCreate }: PurchaseReturnListPanelProps): React.JSX.Element {
  const { t,i18n } = useTranslation('purchaseReturns')
  const lang=(i18n.resolvedLanguage??i18n.language).split('-')[0]
  const text=lang==='ps'?{search:'د سند یا عرضه کوونکي لټون',apply:'لټون',pageTotal:'د فلټر شویو ثبت شویو بېرته ستنولو مجموعه (ګدام)'}:lang==='en'?{search:'Search return, invoice or supplier',apply:'Search',pageTotal:'All filtered stock-posted returns (not financial credits)'}:{search:'جستجوی برگشت، فاکتور یا فروشنده',apply:'جستجو',pageTotal:'مجموع تمام برگشت‌های فیلترشده با خروج ثبت‌شده (نه اعتبار مالی)'}
  const [term,setTerm]=useState(''),[search,setSearch]=useState('')
  const [status, setStatus] = useState<PurchaseReturnStatus | ''>('')
  const [page, setPage] = useState(1)
  const request: PurchaseReturnListRequest | null = canView && scope ? {
    ...scope, page, pageSize: 20, ...(status ? { status } : {}), ...(search?{search}:{})
  } : null
  const {items,total,loading,error,refresh,postedTotals,currencyMinorUnits}=usePurchaseReturnReportPage(identityKey,request,revision)
  return <section className={`${purchaseReturnUiCard} space-y-3`} aria-label={t('sections.returns', { defaultValue: 'Purchase returns' })}>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{t('sections.returns', { defaultValue: 'Purchase returns' })}</h2>
      <div className="flex gap-2">
        <button type="button" className={purchaseReturnUiButton} disabled={loading || !canView} onClick={refresh}>
          {t('actions.refresh', { defaultValue: 'Refresh' })}</button>
        {canManage && <button type="button" className={purchaseReturnUiButton} onClick={onCreate}>
          {t('actions.create', { defaultValue: 'New return' })}</button>}
      </div>
    </header>
    <form className="flex flex-wrap items-end gap-2" onSubmit={event=>{event.preventDefault();setSearch(term.trim());setPage(1)}}>
      <label className="block flex-1 text-sm">{text.search}<input className={purchaseReturnUiControl} maxLength={80} value={term} onChange={event=>setTerm(event.target.value)}/></label>
      <button type="submit" className={purchaseReturnUiButton} disabled={loading||!canView}>{text.apply}</button>
    </form>
    <label className="block max-w-sm text-sm">{t('fields.status', { defaultValue: 'Status' })}
      <select value={status} className={purchaseReturnUiControl} disabled={!canView}
        onChange={(event) => { setStatus(event.target.value as PurchaseReturnStatus | ''); setPage(1) }}>
        <option value="">{t('filters.all', { defaultValue: 'All statuses' })}</option>
        {PURCHASE_RETURN_STATUSES.map((value) => <option key={value} value={value}>
          {t(`statuses.${value}`, { defaultValue: value })}</option>)}
      </select>
    </label>
    {!scope || !canView ? <p role="alert">{t('errors.ACCESS_DENIED', { defaultValue: 'Access denied' })}</p> : <>
      <PurchaseReturnWorkflowFeedback loading={loading} error={error}/>
      {!loading && !error && items.length === 0 && <p>{t('messages.empty', { defaultValue: 'No returns found' })}</p>}
      <ul className="divide-y divide-line">{items.map((item) => <li key={item.id}
        className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
        <div><strong>{item.returnCode}</strong>
          <p className="text-content-secondary">{t(`statuses.${item.status}`, { defaultValue: item.status })}
            {' · '}{item.expectedLineCount} {t('fields.lines', { defaultValue: 'lines' })}</p>
          <p className="text-xs">{item.originalInvoiceCode??'—'} · {item.supplierNameSnapshot??'—'} · {item.returnDate.slice(0,10)}</p>
          <p>{item.currencyTotals?.map(v=>`${formatPurchaseReturnScaled(v.totalMinor,item.currencyMinorUnits?.[v.currencyCode]??-1)} ${v.currencyCode}`).join(' · ')}</p></div>
        <button type="button" className={purchaseReturnUiButton} onClick={() => onSelect(item)}>
          {t('actions.view', { defaultValue: 'View' })}</button>
      </li>)}</ul>
      {postedTotals.length>0&&<div className="rounded-md border border-line p-2 text-sm"><strong>{text.pageTotal}</strong>{postedTotals.map(v=><p key={v.currencyCode}>{formatPurchaseReturnScaled(v.totalMinor,currencyMinorUnits[v.currencyCode]??-1)} {v.currencyCode}</p>)}</div>}
      <nav className="flex items-center justify-between gap-3 text-sm" aria-label={t('pagination.label')}>
        <button type="button" className={purchaseReturnUiButton} disabled={page <= 1 || loading}
          onClick={() => setPage((value) => value - 1)}>
          {t('actions.previous', { defaultValue: 'Previous' })}</button>
        <span>{page} · {total}</span>
        <button type="button" className={purchaseReturnUiButton} disabled={loading || page * 20 >= total}
          onClick={() => setPage((value) => value + 1)}>
          {t('actions.next', { defaultValue: 'Next' })}</button>
      </nav>
    </>}
  </section>
}
