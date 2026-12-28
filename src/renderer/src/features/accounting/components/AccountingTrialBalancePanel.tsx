import { formatDocumentMoney, useDocumentCurrencyScales } from '../../../lib/number-format'
// src/renderer/src/features/accounting/components/AccountingTrialBalancePanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Calculator, LoaderCircle, RefreshCw } from 'lucide-react'
import { ACCOUNTING_TRIAL_BALANCE_METHODS } from
  '../../../../../shared/contracts/accounting/accounting-trial-balance'
import type { AccountingTrialBalanceResult } from
  '../../../../../shared/contracts/accounting/accounting-trial-balance'
import type { AccountingPanelProps } from '../AccountingWorkspace'
const invoke = <T,>(method: string, input: unknown): Promise<T> => window.api.rpc.invoke<T>(method,input)
const button = 'min-h-9 rounded-app-md border border-line px-3 py-2 text-sm font-medium hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50'
const today = (): string => new Date().toISOString().slice(0,10)
function nextDayUtc(input: string): string | null {
  const date = new Date(`${input}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0,10) !== input) return null
  date.setUTCDate(date.getUTCDate()+1)
  return date.toISOString()
}
export default function AccountingTrialBalancePanel({ identityKey, scope, permitted, revision }:
  AccountingPanelProps): React.JSX.Element {
  const { t } = useTranslation('accounting')
  const canView = permitted('accounting.integrity.view')
  const [date,setDate] = useState(today)
  const [page,setPage] = useState(1)
  const [request,setRequest] = useState<{asOfExclusive: string,revision:number} | null>(null)
  const [data,setData] = useState<AccountingTrialBalanceResult | null>(null)
  const [loading,setLoading] = useState(false)
  const [error,setError] = useState<string | null>(null)
  useEffect(() => { setRequest(null); setData(null); setPage(1) }, [scope.legalEntityId,scope.branchId])
  useEffect(() => {
    if (!canView || !request) return
    let active = true
    setLoading(true); setError(null)
    void invoke<AccountingTrialBalanceResult>(ACCOUNTING_TRIAL_BALANCE_METHODS.READ,
      { ...scope, asOfExclusive: request.asOfExclusive, page, pageSize: 25 })
      .then(result => { if (active) {
        if (result.branchId !== scope.branchId || result.legalEntityId !== scope.legalEntityId || result.verified)
          throw new Error('INVALID_RESPONSE')
        setData(result)
      } })
      .catch((cause: unknown) => { if (active) { setData(null); setError(cause instanceof Error?cause.message:'RPC_ERROR') } })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [scope.legalEntityId,scope.branchId,canView,page,request,revision])
  const scales=useDocumentCurrencyScales(identityKey,scope,canView&&data?[data.currencyCode]:[],revision)
  const money=(value:string,code:string)=>formatDocumentMoney(value,code,scales,t('amountMinor'))
  if (!canView) return <p>{t('permission')}</p>
  return <section className="min-w-0 mb-pro-surface space-y-2.5" aria-label={t('trialBalanceTitle')}>
    <div className="flex items-center gap-2"><Calculator size={18} aria-hidden="true" />
      <h3 className="font-semibold">{t('trialBalanceTitle')}</h3></div>
    <p className="text-xs text-content-secondary">{t('trialBalanceHint')}</p>
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-sm">{t('asOfDate')}<input type="date" value={date}
        className="mt-1 block rounded-app-md border border-line bg-surface px-3 py-2"
        onChange={event => { setDate(event.target.value); setRequest(null); setData(null); setPage(1) }}/></label>
      <button type="button" className={button+' inline-flex items-center gap-2'} disabled={loading || !date}
        onClick={() => { const asOfExclusive = nextDayUtc(date)
          if (!asOfExclusive) { setError('INVALID_DATE'); return }
          setPage(1); setRequest({asOfExclusive,revision}) }}>
        <RefreshCw size={16} aria-hidden="true" />{t('loadTrialBalance')}</button>
    </div>
    {loading && <p role="status" className="flex gap-2 text-sm"><LoaderCircle size={16} className="animate-spin" />{t('loadingLedger')}</p>}
    {error && <p role="alert" className="break-all text-sm text-danger">{error}</p>}
    {data && <>
      <div className="grid grid-cols-2 gap-2 rounded-app-md border border-line p-3 text-sm">
        <div><p className="text-xs text-content-secondary">{t('debitLabel')}</p>
          <strong className="mb-pro-number">{money(data.totalDebitMinor,data.currencyCode)}</strong></div>
        <div><p className="text-xs text-content-secondary">{t('creditLabel')}</p>
          <strong className="mb-pro-number">{money(data.totalCreditMinor,data.currencyCode)}</strong></div>
      </div>
      <p className="text-xs text-content-secondary">{data.balanced?t('totalsMathematicallyBalanced'):t('totalsOutOfBalance')}</p>
      <p className="text-xs text-amber-600">{t('trialNotCertified')}</p>
      {data.warnings.length > 1 && <p className="text-xs text-amber-600 break-all">{data.warnings.join(' · ')}</p>}
      <div className="mb-pro-table-scroll"><table className="mb-pro-table text-start min-w-full text-[13px]">
        <thead><tr><th className="font-semibold text-xs text-start p-2">{t('accounts')}</th>
          <th className="font-semibold text-xs text-end p-2">{t('debitLabel')}</th>
          <th className="font-semibold text-xs text-end p-2">{t('creditLabel')}</th></tr></thead>
        <tbody>{data.items.map(row => <tr key={row.id} className="border-t border-line">
          <td className="p-2"><strong>{row.code}</strong><span className="block text-xs text-content-secondary">{row.name}</span></td>
          <td className="p-2 text-end mb-pro-number">{money(row.netDebitMinor,data.currencyCode)}</td>
          <td className="p-2 text-end mb-pro-number">{money(row.netCreditMinor,data.currencyCode)}</td></tr>)}</tbody>
      </table></div>
      {data.items.length===0 && <p className="text-sm text-content-secondary">{t('empty')}</p>}
      <nav aria-label={t('pagination')} className="flex items-center justify-between gap-2">
        <button className={button} type="button" disabled={loading || page<=1} onClick={() => setPage(p=>Math.max(1,p-1))}>{t('previous')}</button>
        <span className="text-xs text-content-secondary">{t('page')} {page} / {Math.max(1,Math.ceil(data.totalAccounts/25))}</span>
        <button className={button} type="button" disabled={loading || page*25>=data.totalAccounts || page>=1000}
          onClick={() => setPage(p=>p+1)}>{t('next')}</button>
      </nav>
    </>}
  </section>
}
