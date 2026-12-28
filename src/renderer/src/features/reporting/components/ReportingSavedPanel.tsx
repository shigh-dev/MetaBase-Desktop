import { formatDisplayScaled } from '../../../lib/number-format'
import { UiTable, UiTableHead, UiTh, UiTd, UiCellText } from '../../../components/ui/UiTable'
// src\renderer\src\features\reporting\components\ReportingSavedPanel.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { REPORTING_SAVED_METHODS, REPORTING_DRAFT_SOURCES } from
  '../../../../../shared/contracts/reporting/saved-reports'
import type { ReportingDraftSource, SavedReportDraftRecord, SavedReportDraftListResult } from
  '../../../../../shared/contracts/reporting/saved-reports'
import { REPORTING_OUTPUT_METHODS } from '../../../../../shared/contracts/reporting/report-output-readiness'
import type { ReportingOutputInspectResult } from
  '../../../../../shared/contracts/reporting/report-output-readiness'
import type { ReportingPanelProps } from '../ReportingWorkspace'

const sourcePermissions: Record<ReportingDraftSource, string> = {
  SALES: 'reporting.sales.view', PURCHASES: 'reporting.purchases.view',
  INVENTORY: 'reporting.inventory.view',
  PAYMENTS: 'reporting.payments.view', GENERAL_LEDGER: 'reporting.accounting.view'
}
const control = 'block w-full min-w-0 rounded-app-md border border-line bg-field px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand'
const button = 'min-h-9 rounded-app-md border border-line px-3 py-2 text-sm font-medium hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50'

export default function ReportingSavedPanel({ scope, period, permitted }: ReportingPanelProps): React.JSX.Element {
  const { t,i18n } = useTranslation('reporting')
  const cols=i18n.language.startsWith('en')?{status:'Status',visibility:'Visibility',actions:'Actions'}:i18n.language.startsWith('ps')?{status:'حالت',visibility:'لیدنه',actions:'کړنې'}:{status:'وضعیت',visibility:'دسترسی',actions:'عملیات'}
  const count=(value:number|string)=>formatDisplayScaled(String(value),0)
  const canSave = permitted('reporting.saved.manage')
  const available = REPORTING_DRAFT_SOURCES.filter(item => permitted(sourcePermissions[item]))
  const [source, setSource] = useState<ReportingDraftSource>(() => available[0] ?? 'SALES')
  const [name, setName] = useState('')
  const [items, setItems] = useState<readonly SavedReportDraftRecord[]>([])
  const [selected, setSelected] = useState<ReportingOutputInspectResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  async function run(work: () => Promise<void>): Promise<void> {
    if (busy || !canSave || !available.includes(source)) return
    setBusy(true); setError(null); setMessage(null)
    try { await work() }
    catch (e: unknown) { setError(e instanceof Error ? e.message : 'RPC_ERROR') }
    finally { setBusy(false) }
  }
  function listDrafts(): void {
    setItems([]); setSelected(null)
    void run(async () => {
      const result = await window.api.rpc.invoke<SavedReportDraftListResult>(
        REPORTING_SAVED_METHODS.LIST_DRAFTS, { ...scope, dataSource: source, page: 1, pageSize: 50 })
      if (!Array.isArray(result.items) || !result.items.every(x =>
        x.legalEntityId === scope.legalEntityId && x.branchId === scope.branchId &&
        x.dataSource === source && x.status === 'DRAFT' && x.exportEnabled === false))
        throw new Error('INVALID_RESPONSE')
      setItems(result.items)
    })
  }
  async function createDraft(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!globalThis.crypto?.randomUUID) { setError('SECURE_UUID_UNAVAILABLE'); return }
    const idempotencyKey = globalThis.crypto.randomUUID()
    await run(async () => {
      const result = await window.api.rpc.invoke<SavedReportDraftRecord>(
        REPORTING_SAVED_METHODS.CREATE_DRAFT, { ...period,
          name: name.trim(), dataSource: source, idempotencyKey })
      if (result.legalEntityId !== scope.legalEntityId || result.status !== 'DRAFT' || result.visibility !== 'PRIVATE' ||
          result.exportEnabled !== false || result.executionEnabled !== false ||
          result.dataSource !== source || result.branchId !== scope.branchId)
        throw new Error('INVALID_RESPONSE')
      setName(''); setSelected(null); setMessage(t('draftCreated'))
    })
  }
  function inspect(reportId: string): void {
    setSelected(null)
    void run(async () => {
      const result = await window.api.rpc.invoke<ReportingOutputInspectResult>(
        REPORTING_OUTPUT_METHODS.INSPECT, { ...scope, reportId })
      if (result.reportId !== reportId || result.legalEntityId !== scope.legalEntityId ||
          result.branchId !== scope.branchId || result.canExportNow !== false ||
          result.canExecuteNow !== false || result.downloadAuthorized !== false)
        throw new Error('INVALID_RESPONSE')
      setSelected(result)
    })
  }
  return <section className="mb-panel mb-pro-surface min-w-0 rounded-app-lg border border-line bg-surface p-3 space-y-2.5">
    <h2 className="font-semibold">{t('savedReports')}</h2>
    {!canSave || available.length === 0 ? <p>{t('permissionDenied')}</p> : <>
      <p className="text-sm text-content-secondary">{t('draftsOnly')}</p>
      <label className="text-sm">{t('dataSource')}
        <select className={control} disabled={busy} value={source} onChange={e => {
          setSource(e.target.value as ReportingDraftSource); setItems([]); setSelected(null)
        }}>{available.map(s => <option value={s} key={s}>{s}</option>)}</select>
      </label>
      <form className="space-y-2" onSubmit={e => void createDraft(e)}>
        <label className="text-sm">{t('reportName')}
          <input className={control} disabled={busy} minLength={3} maxLength={120} required value={name}
            onChange={e => setName(e.target.value)}/></label>
        <button type="submit" className={button} disabled={busy || !available.includes(source) || name.trim().length < 3}>
          {t('createDraft')}</button>
      </form>
      <button type="button" className={button} onClick={listDrafts} disabled={busy||!available.includes(source)}>
        {t('listDrafts')}</button>
      {error && <p role="alert" className="break-all text-danger">{error}</p>}
      {message && <p role="status" className="text-content-secondary">{message}</p>}
      {available.includes(source)&&items.length>0&&<UiTable density="compact" bounded label={t('savedReports')}><UiTableHead><tr><UiTh>{t('reportName')}</UiTh><UiTh>{t('dataSource')}</UiTh><UiTh>{cols.status}</UiTh><UiTh>{cols.visibility}</UiTh><UiTh>{cols.actions}</UiTh></tr></UiTableHead><tbody>{items.map(item=><tr key={item.id} data-selected={selected?.reportId===item.id}><UiTd><UiCellText value={item.name}/></UiTd><UiTd>{item.dataSource}</UiTd><UiTd>{item.status}</UiTd><UiTd>{item.visibility}</UiTd><UiTd><button type="button" className={button} disabled={busy} onClick={() => inspect(item.id)}>{t('inspectOutput')}</button></UiTd></tr>)}</tbody></UiTable>}
      {available.includes(source)&&selected && <div className="rounded-app-md border border-line p-3 text-sm space-y-1">
        <h3 className="font-medium">{t('outputReadiness')}</h3>
        <UiTable density="compact" label={t('outputReadiness')}><tbody>{([[t('snapshots'),selected.snapshotRecords],[t('exports'),selected.exportRecords],[t('schedules'),selected.scheduleRecords]] as const).map(([label,value])=><tr key={label}><UiTh scope="row">{label}</UiTh><UiTd numeric>{count(value)}</UiTd></tr>)}</tbody></UiTable>
        <p>{t('lastSnapshot')}: {selected.lastSnapshotStatus ?? t('none')} · {selected.lastSnapshotConsistency ?? t('none')}</p>
        <p className="text-content-secondary break-all">{selected.warnings.join(' · ')}</p>
        <p>{t('exportUnavailable')}</p>
      </div>}
    </>}
  </section>
}
