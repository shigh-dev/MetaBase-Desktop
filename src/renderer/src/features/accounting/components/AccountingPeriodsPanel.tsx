import { UiTable, UiTableHead, UiTh, UiTd, UiCellText, UiTableEmpty } from '../../../components/ui/UiTable'
// src\renderer\src\features\accounting\components\AccountingPeriodsPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ACCOUNTING_PERIOD_METHODS } from
  '../../../../../shared/contracts/accounting/accounting-periods'
import type { AccountingPeriodListResult, AccountingPeriodRecord } from
  '../../../../../shared/contracts/accounting/accounting-periods'
import { ACCOUNTING_PERIOD_LIFECYCLE_METHODS } from
  '../../../../../shared/contracts/accounting/accounting-period-lifecycle'
import type { AccountingPeriodOpenPreview, AccountingPeriodOpenResult } from
  '../../../../../shared/contracts/accounting/accounting-period-lifecycle'
import type { AccountingPanelProps } from '../AccountingWorkspace'

const control = 'w-full min-w-0 rounded-app-md border border-line bg-field px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand'
const button = 'min-h-9 rounded-app-md border border-line px-3 py-2 text-sm font-medium hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50'
const invoke = <T,>(method: string, input: unknown): Promise<T> =>
  window.api.rpc.invoke<T>(method, input)

export default function AccountingPeriodsPanel({ scope, permitted, revision, refresh }:
  AccountingPanelProps): React.JSX.Element {
  const { t,i18n } = useTranslation('accounting')
  const canView = permitted('accounting.periods.view')
  const canManage = permitted('accounting.periods.manage')
  const [items, setItems] = useState<readonly AccountingPeriodRecord[]>([])
  const [fiscalYearId, setFiscalYearId] = useState('')
  const [periodCode, setPeriodCode] = useState('')
  const [name, setName] = useState('')
  const [periodNumber, setPeriodNumber] = useState(1)
  const [starts, setStarts] = useState('')
  const [ends, setEnds] = useState('')
  const [preview, setPreview] = useState<AccountingPeriodOpenPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setItems([]); setPreview(null); setError(null)
    if (!canView) return
    let active = true
    void invoke<AccountingPeriodListResult>(ACCOUNTING_PERIOD_METHODS.LIST,
      { legalEntityId: scope.legalEntityId, page: 1, pageSize: 100 })
      .then(result => { if (active) setItems(result.items) })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'RPC_ERROR') })
    return () => { active = false }
  }, [scope.legalEntityId, canView, revision])
  async function plan(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busy || !canManage || !starts || !ends) return
    setBusy(true); setError(null)
    try {
      const result = await invoke<AccountingPeriodRecord>(ACCOUNTING_PERIOD_METHODS.PLAN, {
        legalEntityId: scope.legalEntityId, fiscalYearId: fiscalYearId.trim(),
        periodCode: periodCode.trim().toUpperCase(), name: name.trim(), periodNumber,
        startsAt: `${starts}T00:00:00.000Z`, endsAt: `${ends}T00:00:00.000Z`
      })
      if (result.status !== 'PLANNED') throw new Error('INVALID_RESPONSE')
      setPeriodCode(''); setName(''); refresh()
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'RPC_ERROR') }
    finally { setBusy(false) }
  }
  async function open(period: AccountingPeriodRecord, doOpen: boolean): Promise<void> {
    if (busy || !canManage) return
    setBusy(true); setError(null); setPreview(null)
    try {
      const input = { legalEntityId: scope.legalEntityId,
        periodId: period.id, expectedVersion: period.version }
      if (!doOpen) {
        const result = await invoke<AccountingPeriodOpenPreview>(
          ACCOUNTING_PERIOD_LIFECYCLE_METHODS.PREVIEW_OPEN, input)
        if (result.periodId !== period.id || result.financialPostingPerformed ||
          result.manualPostingEnabled || result.automaticPostingEnabled)
          throw new Error('INVALID_RESPONSE')
        setPreview(result)
      } else {
        const result = await invoke<AccountingPeriodOpenResult>(
          ACCOUNTING_PERIOD_LIFECYCLE_METHODS.OPEN_READ_ONLY, input)
        if (result.id !== period.id || result.status !== 'OPEN' ||
          result.financialPostingPerformed || result.manualPostingEnabled ||
          result.automaticPostingEnabled) throw new Error('INVALID_RESPONSE')
        refresh()
      }
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'RPC_ERROR') }
    finally { setBusy(false) }
  }
  return <section className="mb-panel mb-pro-surface min-w-0 rounded-app-lg border border-line bg-surface p-3 space-y-2.5">
    <h2 className="font-semibold">{t('periods')}</h2>
    {error && <p role="alert" className="break-all text-danger">{error}</p>}
    {canView ? <UiTable density="compact" label={t('periods')}>
<UiTableHead><tr><UiTh>{t('code')}</UiTh><UiTh>{t('name')}</UiTh><UiTh>{t('startDate')}</UiTh><UiTh>{t('endDate')}</UiTh><UiTh>{t('status')}</UiTh><UiTh>{i18n.language.startsWith('en')?'Actions':i18n.language.startsWith('ps')?'کړنې':'عملیات'}</UiTh></tr></UiTableHead>
<tbody>{items.map(period=><tr key={period.id}><UiTd><bdi dir="ltr" className="mb-pro-number">{period.periodCode}</bdi></UiTd><UiTd><UiCellText value={period.name}/><span className="text-xs text-content-secondary">{period.baseCurrencyCode}</span></UiTd><UiTd><bdi dir="ltr" className="mb-pro-number">{period.startsAt.slice(0,10)}</bdi></UiTd><UiTd><bdi dir="ltr" className="mb-pro-number">{period.endsAt.slice(0,10)}</bdi></UiTd><UiTd>{period.status}</UiTd><UiTd>{canManage&&period.status==='PLANNED'&&<div className="flex flex-wrap gap-1"><button className={button} disabled={busy} type="button" onClick={()=>void open(period,false)}>{t('previewOpen')}</button><button className={button} disabled={busy} type="button" onClick={()=>void open(period,true)}>{t('openReadOnly')}</button></div>}</UiTd></tr>)}{items.length===0&&<UiTableEmpty columns={6}>{t('empty')}</UiTableEmpty>}</tbody></UiTable> : <p>{t('permission')}</p>}
    {preview && <div className="rounded-app-md border border-line p-3 text-sm" role="status">
      <p>{t('canOpen')}: {String(preview.canOpenReadOnly)}</p>
      <p className="break-all">{t('blockers')}: {preview.blockers.join(' · ') || t('none')}</p>
    </div>}
    {canManage && <form className="grid gap-2" onSubmit={event => void plan(event)}>
      <h3 className="font-medium">{t('planPeriod')}</h3>
      <label>{t('fiscalYearId')}<input className={control} required value={fiscalYearId}
        onChange={event => setFiscalYearId(event.target.value)}/></label>
      <label>{t('code')}<input className={control} required value={periodCode}
        onChange={event => setPeriodCode(event.target.value)}/></label>
      <label>{t('name')}<input className={control} required value={name}
        onChange={event => setName(event.target.value)}/></label>
      <label>{t('periodNumber')}<input className={control} type="number" min={1} max={24}
        required value={periodNumber} onChange={event => setPeriodNumber(Number(event.target.value))}/></label>
      <label>{t('startDate')}<input className={control} type="date" required value={starts}
        onChange={event => setStarts(event.target.value)}/></label>
      <label>{t('endDateExclusive')}<input className={control} type="date" required value={ends}
        onChange={event => setEnds(event.target.value)}/></label>
      <button className={button} disabled={busy} type="submit">{t('createPlanned')}</button>
    </form>}
  </section>
}
