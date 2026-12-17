// src/renderer/src/features/purchase-returns/components/PurchaseReturnListPanel.tsx
import { useCallback, useMemo, useState } from 'react'
import { Plus, Search, RefreshCw, ArrowRight } from 'lucide-react'
import { usePurchasingInvalidation } from '../../purchasing/hooks/usePurchasingResources'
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
  const [eventRevision, setEventRevision] = useState(0)
  const invalidate = useCallback(() => setEventRevision(n => n + 1), [])
  usePurchasingInvalidation(canView && scope !== null, invalidate)
  const request: PurchaseReturnListRequest | null = canView && scope ? {
    ...scope, page, pageSize: 20, ...(status ? { status } : {}), ...(search?{search}:{})
  } : null
  const {items,total,loading,error,refresh,postedTotals,currencyMinorUnits}=usePurchaseReturnReportPage(identityKey,request,revision + eventRevision)
  const rows = useMemo(() => items.map(item => ({ item, totals: item.currencyTotals?.map(v => formatPurchaseReturnScaled(v.totalMinor, item.currencyMinorUnits?.[v.currencyCode] ?? -1) + ' ' + v.currencyCode).join(' · ') })), [items])
  return <section className={`${purchaseReturnUiCard} mb-panel p-3!  space-y-3`} aria-label={t('sections.returns', { defaultValue: 'Purchase returns' })}>
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
      <h2 className="font-semibold">{t('sections.returns', { defaultValue: 'Purchase returns' })}</h2>
      <div className="flex gap-2">
        <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={loading || !canView} onClick={refresh}>
          <RefreshCw size={16} aria-hidden className="inline me-2"/>{t('actions.refresh', { defaultValue: 'Refresh' })}</button>
        {canManage && <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-9! py-1.5! border-brand! bg-brand! text-on-brand! hover:bg-brand-hover!`} onClick={onCreate}>
          <Plus size={16} aria-hidden className="inline me-2"/>{t('actions.create', { defaultValue: 'New return' })}</button>}
      </div>
    </header>
    <form className="flex flex-wrap items-end gap-2" onSubmit={event=>{event.preventDefault();setSearch(term.trim());setPage(1)}}>
      <label className="block min-w-40 flex-1 text-xs font-medium text-content-secondary">{text.search}<input className={`${purchaseReturnUiControl} rounded-app-md!`} maxLength={80} value={term} onChange={event=>setTerm(event.target.value)}/></label>
      <button type="submit" className={`${purchaseReturnUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={loading||!canView}><Search size={16} aria-hidden className="inline me-2"/>{text.apply}</button>
    </form>
    <label className="block max-w-sm text-xs font-medium text-content-secondary">{t('fields.status', { defaultValue: 'Status' })}
      <select value={status} className={`${purchaseReturnUiControl} rounded-app-md!`} disabled={!canView}
        onChange={(event) => { setStatus(event.target.value as PurchaseReturnStatus | ''); setPage(1) }}>
        <option value="">{t('filters.all', { defaultValue: 'All statuses' })}</option>
        {PURCHASE_RETURN_STATUSES.map((value) => <option key={value} value={value}>
          {t(`statuses.${value}`, { defaultValue: value })}</option>)}
      </select>
    </label>
    {!scope || !canView ? <p role="alert">{t('errors.ACCESS_DENIED', { defaultValue: 'Access denied' })}</p> : <>
      <PurchaseReturnWorkflowFeedback loading={loading} error={error}/>
      {!loading && !error && items.length === 0 && <p>{t('messages.empty', { defaultValue: 'No returns found' })}</p>}
      <ul className="divide-y divide-line">{!loading && !error && rows.map(({ item, totals }) => <li key={item.id}>
        <button type="button" className="w-full rounded-app-sm px-2 py-2 text-start hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand flex items-center justify-between gap-3" onClick={() => onSelect(item)}>
          <span className="min-w-0 text-sm"><bdi className="font-semibold">{item.returnCode}</bdi>
            <span className="block truncate text-content-secondary">{item.originalInvoiceCode ?? '—'} · {item.supplierNameSnapshot ?? '—'} · <bdi>{item.returnDate.slice(0,10)}</bdi></span>
            <span className="block text-xs">{t(`statuses.${item.status}`)} · {item.expectedLineCount} {t('fields.lines')}</span>
            <bdi className="block font-semibold tabular-nums">{totals}</bdi></span>
          <ArrowRight size={18} aria-hidden className="shrink-0 rtl:rotate-180"/>
        </button>
      </li>)}</ul>
      {!loading && !error && postedTotals.length>0&&<div className="rounded-md border border-line p-2 text-sm"><strong>{text.pageTotal}</strong>{postedTotals.map(v=><p key={v.currencyCode}>{formatPurchaseReturnScaled(v.totalMinor,currencyMinorUnits[v.currencyCode]??-1)} {v.currencyCode}</p>)}</div>}
      <nav className="flex items-center justify-between gap-3 border-t border-line pt-2 text-xs" aria-label={t('pagination.label')}>
        <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={page <= 1 || loading}
          onClick={() => setPage((value) => value - 1)}>
          {t('actions.previous', { defaultValue: 'Previous' })}</button>
        <span>{page} · {total}</span>
        <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={loading || page * 20 >= total}
          onClick={() => setPage((value) => value + 1)}>
          {t('actions.next', { defaultValue: 'Next' })}</button>
      </nav>
    </>}
  </section>
}
