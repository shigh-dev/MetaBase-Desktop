// src/renderer/src/features/accounting/AccountingWorkspace.tsx
import { lazy, Suspense, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpenCheck, CalendarClock, ChevronDown, FilePenLine,
  Info, ListTree, ShieldCheck, Scale, BookText } from 'lucide-react'
import type { WorkspaceBranch, WorkspaceContextResult } from '../../../../shared/contracts/workspace'
import type { AccountingBranchScope } from '../../../../shared/contracts/accounting/accounting-common'
import { registerFeatureTranslations } from '../../i18n'
import en from '../../i18n/accounting/en'
import fa from '../../i18n/accounting/fa'
import ps from '../../i18n/accounting/ps'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
const AccountingAccountsPanel = lazy(() => import('./components/AccountingAccountsPanel'))
const AccountingPeriodsPanel = lazy(() => import('./components/AccountingPeriodsPanel'))
const AccountingJournalsPanel = lazy(() => import('./components/AccountingJournalsPanel'))
const AccountingReviewPanel = lazy(() => import('./components/AccountingReviewPanel'))
const AccountingPostedLedgerPanel = lazy(() => import('./components/AccountingPostedLedgerPanel'))
const AccountingTrialBalancePanel = lazy(() => import('./components/AccountingTrialBalancePanel'))

export interface AccountingPanelProps {
  readonly identityKey: string
  readonly scope: AccountingBranchScope
  readonly permitted: (permission: string) => boolean
  readonly revision: number
  readonly refresh: () => void
}

type SectionId = 'posted-ledger' | 'trial-balance' | 'accounts' | 'journals' | 'periods' | 'review'

let translationsRegistered = false
function ensureTranslations(): void {
  if (translationsRegistered) return
  registerFeatureTranslations('accounting', { en, fa, ps })
  translationsRegistered = true
}
function allowed(context: WorkspaceContextResult, branch: WorkspaceBranch,
  permission: string): boolean {
  return context.permissions.some(item => item.code === permission && (
    item.scope === 'TENANT' ||
    (item.scope === 'LEGAL_ENTITY' && item.legalEntityId === branch.legalEntityId) ||
    (item.scope === 'BRANCH' && item.legalEntityId === branch.legalEntityId &&
      item.branchId === branch.id)))
}
const NAV_PERMISSIONS = ['accounting.accounts.view', 'accounting.periods.view',
  'accounting.journals.view', 'accounting.integrity.view', 'accounting.posting.manage'] as const

function EntityWorkspace({ branch, context, identityKey }: { readonly branch: WorkspaceBranch,
  readonly context: WorkspaceContextResult; readonly identityKey:string }): React.JSX.Element {
  const { t } = useTranslation('accounting')
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState<SectionId | 'none'>('none')
  const scope: AccountingBranchScope = {
    legalEntityId: branch.legalEntityId, branchId: branch.id
  }
  const permitted = (code: string): boolean => allowed(context, branch, code)
  const props: AccountingPanelProps = { identityKey, scope, revision, permitted,
    refresh: () => setRevision(value => value + 1) }
  const sections = [
    { id: 'posted-ledger' as const, icon: BookText, title: t('postedLedgerTitle'),
      hint: t('postedLedgerHint'), access: permitted('accounting.journals.view') },
    { id: 'trial-balance' as const, icon: Scale, title: t('trialBalanceTitle'),
      hint: t('trialBalanceHint'), access: permitted('accounting.integrity.view') },
    { id: 'accounts' as const, icon: ListTree, title: t('accounts'),
      hint: t('accountsHint'), access: permitted('accounting.accounts.view') ||
        permitted('accounting.accounts.manage') },
    { id: 'journals' as const, icon: FilePenLine, title: t('journals'),
      hint: t('journalsHint'), access: permitted('accounting.journals.view') ||
        permitted('accounting.journals.manage') || permitted('accounting.integrity.view') ||
        permitted('accounting.posting.manage') },
    { id: 'periods' as const, icon: CalendarClock, title: t('periods'),
      hint: t('periodsHint'), access: permitted('accounting.periods.view') ||
        permitted('accounting.periods.manage') },
    { id: 'review' as const, icon: ShieldCheck, title: t('review'),
      hint: t('reviewHint'), access: permitted('accounting.integrity.view') ||
        permitted('accounting.posting.manage') }
  ].filter(section => section.access)
  const active = selected === 'none' ? null :
    sections.some(section => section.id === selected) ? selected : sections[0]?.id ?? null
  return <div className="min-w-0 mb-pro-surface space-y-2.5">
    <div role="status" className="flex items-start gap-3 rounded-app-md border border-line bg-surface p-3 text-sm">
      <Info size={19} aria-hidden="true" className="mt-0.5 shrink-0 text-content-secondary" />
      <div className="space-y-1">
        <p className="font-medium">{t('manualPostingStatus')}</p>
        <p className="text-content-secondary">{t('automaticPostingNotice')}</p>
      </div>
    </div>
    {sections.length === 0 ? <p role="alert">{t('permission')}</p> : sections.map(section => {
      const Icon = section.icon
      const expanded = active === section.id
      return <section key={section.id} className="mb-panel overflow-hidden rounded-app-lg border border-line bg-surface">
        <h2>
          <button type="button" className="flex w-full items-center gap-3 px-3 py-3 text-start hover:bg-surface-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
            aria-expanded={expanded} aria-controls={`accounting-${section.id}`}
            onClick={() => setSelected(expanded ? 'none' : section.id)}>
            <Icon size={21} aria-hidden="true" className="shrink-0 text-content-secondary" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{section.title}</span>
              <span className="block text-xs font-normal text-content-secondary">{section.hint}</span>
            </span>
            <ChevronDown size={19} aria-hidden="true" className={`shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`} />
          </button>
        </h2>
        <div id={`accounting-${section.id}`} hidden={!expanded} className="border-t border-line p-3 sm:p-4">
          {expanded && <Suspense fallback={<p role="status" className="text-sm text-content-secondary">{t('loadingLedger')}</p>}>
          {section.id === 'posted-ledger' && <AccountingPostedLedgerPanel {...props} />}
          {section.id === 'trial-balance' && <AccountingTrialBalancePanel {...props} />}
          {section.id === 'accounts' && <AccountingAccountsPanel {...props} />}
          {section.id === 'journals' && <AccountingJournalsPanel {...props} />}
          {section.id === 'periods' && <AccountingPeriodsPanel {...props} />}
          {section.id === 'review' && <AccountingReviewPanel {...props} />}
          </Suspense>}
        </div>
      </section>
    })}
  </div>
}

export default function AccountingWorkspace(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  const [branchId, setBranchId] = useState<string | null>(null)
  const { t } = useTranslation('accounting')
  useEffect(() => { ensureTranslations(); setReady(true) }, [])
  if (!ready) return null
  return <WorkspaceLayout>{({ auth, workspace }) => {
    const branches = workspace.branches.filter(branch =>
      NAV_PERMISSIONS.some(code => allowed(workspace, branch, code)))
    const branch = branches.find(item => item.id === branchId) ??
      branches.find(item => item.id === workspace.activeBranchId) ?? branches[0] ?? null
    return <main className="mx-auto w-full max-w-[1450px] space-y-3 pb-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="flex items-center gap-3">
          <BookOpenCheck size={28} aria-hidden="true" className="shrink-0" />
          <div><h1 className="tracking-tight text-xl font-semibold">{t('title')}</h1>
            <p className="text-sm text-content-secondary">{t('subtitle')}</p></div>
        </div>
        {branch && branches.length > 1 && <label className="text-sm">{t('branch')}
          <select className="mt-1 w-full rounded-app-md border border-line bg-surface px-3 py-2"
            value={branch.id} onChange={event => setBranchId(event.target.value)}>
            {branches.map(item => <option key={item.id} value={item.id}>
              {item.code} · {item.name}</option>)}
          </select></label>}
      </header>
      {!branch ? <p role="alert">{t('permission')}</p> :
        <EntityWorkspace key={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}:${branch.legalEntityId}:${branch.id}`}
          branch={branch} context={workspace} identityKey={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}`} />}
    </main>
  }}</WorkspaceLayout>
}
