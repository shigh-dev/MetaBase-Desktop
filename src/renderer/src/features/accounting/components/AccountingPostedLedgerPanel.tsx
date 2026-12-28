import { UiTable, UiTableHead, UiTh, UiTd, UiCellText, UiTableEmpty } from '../../../components/ui/UiTable'
import { formatDocumentMoney, useDocumentCurrencyScales } from '../../../lib/number-format'
// src/renderer/src/features/accounting/components/AccountingPostedLedgerPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, FileText, LoaderCircle, Search } from 'lucide-react'
import { ACCOUNTING_POSTED_LEDGER_METHODS } from
  '../../../../../shared/contracts/accounting/accounting-posted-ledger'
import type { PostedLedgerListResult, PostedLedgerGetResult } from
  '../../../../../shared/contracts/accounting/accounting-posted-ledger'
import type { AccountingPanelProps } from '../AccountingWorkspace'
const invoke = <T,>(method: string, input: unknown): Promise<T> =>
  window.api.rpc.invoke<T>(method, input)
const button = 'min-h-9 rounded-app-md border border-line px-3 py-2 text-sm font-medium hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50'
export default function AccountingPostedLedgerPanel({ identityKey, scope, permitted, revision }:
  AccountingPanelProps): React.JSX.Element {
  const { t } = useTranslation('accounting')
  const canView = permitted('accounting.journals.view')
  const [pages, setPages] = useState<readonly string[]>([])
  const [data, setData] = useState<PostedLedgerListResult | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [detail, setDetail] = useState<PostedLedgerGetResult | null>(null)
  const [linePage, setLinePage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { setPages([]); setSelected(null); setDetail(null) },
    [scope.legalEntityId, scope.branchId])
  const scales=useDocumentCurrencyScales(identityKey,scope,canView?[...(data?.items.map(item=>item.baseCurrencyCode)??[]),...(detail?[detail.entry.baseCurrencyCode]:[])]:[],revision)
  const money=(value:string,code:string)=>formatDocumentMoney(value,code,scales,t('amountMinor'))
  useEffect(() => {
    if (!canView) return
    let active = true
    setLoading(true); setError(null); setData(null)
    const cursorId = pages[pages.length - 1]
    void invoke<PostedLedgerListResult>(ACCOUNTING_POSTED_LEDGER_METHODS.LIST, {
      ...scope, pageSize: 20, ...(cursorId ? { cursorId } : {})
    }).then(result => { if (active) setData(result) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'RPC_ERROR') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [scope.legalEntityId, scope.branchId, canView, revision, pages])
  useEffect(() => {
    if (!canView || !selected) return
    let active = true
    setDetailLoading(true); setDetail(null)
    void invoke<PostedLedgerGetResult | null>(ACCOUNTING_POSTED_LEDGER_METHODS.GET,
      { ...scope, journalEntryId: selected, linePage, linePageSize: 25 })
      .then(result => { if (active) setDetail(result) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'RPC_ERROR') })
      .finally(() => { if (active) setDetailLoading(false) })
    return () => { active = false }
  }, [scope.legalEntityId, scope.branchId, canView, selected, linePage, revision])
  if (!canView) return <p>{t('permission')}</p>
  return <section className="min-w-0 mb-pro-surface space-y-2.5" aria-label={t('postedLedgerTitle')}>
    <div className="flex items-center gap-2"><FileText size={18} aria-hidden="true" />
      <h3 className="font-semibold">{t('postedLedgerTitle')}</h3></div>
    <p className="text-xs text-content-secondary">{t('postedLedgerHint')}</p>
    {error && <p role="alert" className="text-sm text-danger break-all">{error}</p>}
    {loading && <p role="status" className="flex items-center gap-2 text-sm"><LoaderCircle size={16} className="animate-spin" />{t('loadingLedger')}</p>}
    <UiTable density="compact" label={t('postedLedgerTitle')}>
<UiTableHead><tr><UiTh>{t('code')}</UiTh><UiTh>{t('description')}</UiTh><UiTh align="end">{t('debitLabel')}</UiTh><UiTh align="end">{t('creditLabel')}</UiTh></tr></UiTableHead>
<tbody>{data?.items.map(item=><tr key={item.id} data-selected={selected===item.id}><UiTd><button type="button" aria-pressed={selected===item.id} className="mb-pro-row-button" onClick={()=>{setSelected(value=>value===item.id?null:item.id);setLinePage(1)}}><bdi>{item.entryCode}</bdi></button><span className="block text-xs text-content-secondary"><bdi>{item.accountingDate.slice(0,10)}</bdi></span></UiTd><UiTd><UiCellText value={item.description}/><span className="block text-xs text-content-secondary">{item.sourceType}</span>{!item.hasPostingEvidence&&<span className="block text-xs text-warning">{t('ledgerEvidenceMissing')}</span>}</UiTd><UiTd numeric><bdi dir="ltr" className="mb-pro-number">{money(item.baseDebitMinor,item.baseCurrencyCode)}</bdi></UiTd><UiTd numeric><bdi dir="ltr" className="mb-pro-number">{money(item.baseCreditMinor,item.baseCurrencyCode)}</bdi></UiTd></tr>)}{!loading&&data?.items.length===0&&<UiTableEmpty columns={4}>{t('empty')}</UiTableEmpty>}</tbody></UiTable>
    {data && <nav className="flex items-center justify-between gap-2" aria-label={t('pagination')}>
      <button type="button" className={button} disabled={loading || pages.length === 0}
        onClick={() => { setPages(s => s.slice(0,-1)); setSelected(null) }}>
        <ChevronLeft size={16} className="inline" /> {t('previous')}</button>
      <span className="text-xs text-content-secondary">{t('page')} {pages.length+1}</span>
      <button type="button" className={button} disabled={loading || !data.hasMore || !data.nextCursorId}
        onClick={() => { if (data.nextCursorId) { setPages(s => [...s, data.nextCursorId!]); setSelected(null) } }}>
        {t('next')} <ChevronRight size={16} className="inline" /></button>
    </nav>}
    {selected && <div className="space-y-3 rounded-app-md border border-line p-3">
      <h4 className="text-sm font-medium flex items-center gap-2"><Search size={16} aria-hidden="true" />{t('journalLines')}</h4>
      {detailLoading && <p role="status">{t('loadingLedger')}</p>}
      {!detailLoading && !detail && <p>{t('empty')}</p>}
      {detail && <>
        <p className="text-xs text-content-secondary">{detail.entry.entryCode} · {detail.entry.status} · {detail.entry.sourceDocumentNumber ?? '—'}</p>
        <div className="mb-pro-table-scroll"><table className="mb-pro-table text-start min-w-full text-[13px]">
          <thead><tr><th className="font-semibold text-xs p-2 text-start">{t('code')}</th><th className="font-semibold text-xs p-2 text-start">{t('name')}</th>
            <th className="font-semibold text-xs p-2 text-end">{t('debitLabel')}</th><th className="font-semibold text-xs p-2 text-end">{t('creditLabel')}</th></tr></thead>
          <tbody>{detail.lines.map(line => <tr key={line.id} className="border-t border-line">
            <td className="p-2">{line.accountCode}</td><td className="p-2">{line.accountName ?? '—'}</td>
            <td className="p-2 text-end mb-pro-number">{money(line.baseDebitMinor,detail.entry.baseCurrencyCode)}</td>
            <td className="p-2 text-end mb-pro-number">{money(line.baseCreditMinor,detail.entry.baseCurrencyCode)}</td></tr>)}</tbody>
        </table></div>
        <nav aria-label={t('pagination')} className="flex items-center justify-between gap-2">
          <button type="button" className={button} disabled={detailLoading || linePage===1}
            onClick={() => setLinePage(p => Math.max(1,p-1))}>{t('previous')}</button>
          <span className="text-xs">{t('page')} {linePage}</span>
          <button type="button" className={button} disabled={detailLoading || !detail.hasMoreLines}
            onClick={() => setLinePage(p => p+1)}>{t('next')}</button>
        </nav>
      </>}
    </div>}
  </section>
}
