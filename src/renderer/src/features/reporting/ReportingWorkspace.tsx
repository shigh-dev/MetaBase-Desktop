// src\renderer\src\features\reporting\ReportingWorkspace.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceBranch, WorkspaceContextResult } from '../../../../shared/contracts/workspace'
import type { ReportingBranchScope } from '../../../../shared/contracts/reporting/reporting-common'
import type { ReportingPeriodRequest } from '../../../../shared/contracts/reporting/report-filters'
import { registerFeatureTranslations } from '../../i18n'
import en from '../../i18n/reporting/en'
import fa from '../../i18n/reporting/fa'
import ps from '../../i18n/reporting/ps'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
import ReportingCommercialPanel from './components/ReportingCommercialPanel'
import ReportingOperationsPanel from './components/ReportingOperationsPanel'
import ReportingFinancePanel from './components/ReportingFinancePanel'
import ReportingSavedPanel from './components/ReportingSavedPanel'

export interface ReportingPanelProps {
  readonly scope: ReportingBranchScope
  readonly period: ReportingPeriodRequest
  readonly permitted: (code: string) => boolean
}

let registered = false
function registerTranslations(): void {
  if (registered) return
  registerFeatureTranslations('reporting', { en, fa, ps })
  registered = true
}
function allowed(context: WorkspaceContextResult, branch: WorkspaceBranch, code: string): boolean {
  return context.permissions.some(p => p.code === code && (
    p.scope === 'TENANT' ||
    (p.scope === 'LEGAL_ENTITY' && p.legalEntityId === branch.legalEntityId) ||
    (p.scope === 'BRANCH' && p.legalEntityId === branch.legalEntityId && p.branchId === branch.id)))
}
const VIEW_PERMISSIONS = [
  'reporting.sales.view', 'reporting.purchases.view', 'reporting.inventory.view',
  'reporting.payments.view', 'reporting.accounting.view',
  'reporting.integrity.view', 'reporting.saved.manage'
] as const
const UTC_DAY = 86400000
function utcDate(offsetDays: number): string {
  return new Date(Date.now() + offsetDays * UTC_DAY).toISOString().slice(0, 10)
}
function makePeriod(scope: ReportingBranchScope, from: string, through: string): ReportingPeriodRequest | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(through)) return null
  const fromMs = Date.parse(`${from}T00:00:00.000Z`)
  const throughMs = Date.parse(`${through}T00:00:00.000Z`)
  if (!Number.isFinite(fromMs) || !Number.isFinite(throughMs) ||
      throughMs < fromMs || throughMs + UTC_DAY - fromMs > 366 * UTC_DAY) return null
  if (new Date(fromMs).toISOString().slice(0, 10) !== from ||
      new Date(throughMs).toISOString().slice(0, 10) !== through) return null
  return { ...scope, fromInclusive: new Date(fromMs).toISOString(),
    toExclusive: new Date(throughMs + UTC_DAY).toISOString() }
}
function ReportingForBranch({ branch, context }: {
  readonly branch: WorkspaceBranch
  readonly context: WorkspaceContextResult
}): React.JSX.Element {
  const { t } = useTranslation('reporting')
  const scope: ReportingBranchScope = { legalEntityId: branch.legalEntityId, branchId: branch.id }
  const [fromDate, setFromDate] = useState(() => utcDate(-30))
  const [throughDate, setThroughDate] = useState(() => utcDate(0))
  const [period, setPeriod] = useState<ReportingPeriodRequest | null>(() =>
    makePeriod(scope, utcDate(-30), utcDate(0)))
  const [error, setError] = useState(false)
  const permitted = (code: string): boolean => allowed(context, branch, code)
  const props = period ? { scope, period, permitted } : null
  return <div className="space-y-3">
    <section className="mb-panel rounded-app-lg border border-line bg-surface p-4 space-y-3">
      <h2 className="font-semibold">{t('filters')}</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">{t('fromDate')}
          <input type="date" value={fromDate} max={throughDate}
            onChange={e => setFromDate(e.target.value)}
            className="block rounded-app-md border border-line bg-surface px-3 py-2"/>
        </label>
        <label className="text-sm">{t('throughDate')}
          <input type="date" value={throughDate} min={fromDate}
            onChange={e => setThroughDate(e.target.value)}
            className="block rounded-app-md border border-line bg-surface px-3 py-2"/>
        </label>
        <button type="button" onClick={() => {
          const next = makePeriod(scope, fromDate, throughDate)
          setPeriod(next); setError(next === null)
        }} className="rounded-app-md border border-line px-4 py-2 text-sm">
          {t('applyFilters')}
        </button>
      </div>
      {error && <p role="alert" className="text-danger">{t('invalidPeriod')}</p>}
      <p className="text-xs text-content-secondary">{t('dateExplanation')}</p>
    </section>
    {props && <div key={`${period?.fromInclusive}:${period?.toExclusive}`} className="grid gap-3 xl:grid-cols-2">
      <ReportingCommercialPanel {...props}/>
      <ReportingOperationsPanel {...props}/>
      <ReportingFinancePanel {...props}/>
      <ReportingSavedPanel {...props}/>
    </div>}
    <p className="text-sm text-content-secondary">{t('disclaimer')}</p>
  </div>
}
export default function ReportingWorkspace(): React.JSX.Element | null {
  const { t } = useTranslation('reporting')
  const [ready, setReady] = useState(false)
  const [branchId, setBranchId] = useState<string | null>(null)
  useEffect(() => { registerTranslations(); setReady(true) }, [])
  if (!ready) return null
  return <WorkspaceLayout>{({ auth, workspace }) => {
    const branches = workspace.branches.filter(branch =>
      VIEW_PERMISSIONS.some(code => allowed(workspace, branch, code)))
    const branch = branches.find(item => item.id === branchId) ??
      branches.find(item => item.id === workspace.activeBranchId) ?? branches[0] ?? null
    return <main className="mx-auto max-w-[1700px] space-y-3 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="tracking-tight text-xl font-semibold">{t('title')}</h1>
          <p className="text-content-secondary">{t('subtitle')}</p></div>
        {branch && <label className="text-sm">{t('branch')}
          <select value={branch.id} onChange={e => setBranchId(e.target.value)}
            className="block rounded-app-md border border-line bg-surface px-3 py-2">
            {branches.map(item => <option key={item.id} value={item.id}>
              {item.code} · {item.name}</option>)}
          </select>
        </label>}
      </header>
      {!branch ? <p role="alert">{t('permissionDenied')}</p> :
        <ReportingForBranch key={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}:${branch.legalEntityId}:${branch.id}`}
          branch={branch} context={workspace}/>}
    </main>
  }}</WorkspaceLayout>
}
