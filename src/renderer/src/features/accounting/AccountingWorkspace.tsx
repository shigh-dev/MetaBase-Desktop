// src\renderer\src\features\accounting\AccountingWorkspace.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceBranch, WorkspaceContextResult } from '../../../../shared/contracts/workspace'
import type { AccountingBranchScope } from '../../../../shared/contracts/accounting/accounting-common'
import { registerFeatureTranslations } from '../../i18n'
import en from '../../i18n/accounting/en'
import fa from '../../i18n/accounting/fa'
import ps from '../../i18n/accounting/ps'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
import AccountingAccountsPanel from './components/AccountingAccountsPanel'
import AccountingPeriodsPanel from './components/AccountingPeriodsPanel'
import AccountingJournalsPanel from './components/AccountingJournalsPanel'
import AccountingReviewPanel from './components/AccountingReviewPanel'

export interface AccountingPanelProps {
  readonly scope: AccountingBranchScope
  readonly permitted: (permission: string) => boolean
  readonly revision: number
  readonly refresh: () => void
}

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
function EntityWorkspace({ branch, context }: { readonly branch: WorkspaceBranch,
  readonly context: WorkspaceContextResult }): React.JSX.Element {
  const { t } = useTranslation('accounting')
  const [revision, setRevision] = useState(0)
  const scope: AccountingBranchScope = {
    legalEntityId: branch.legalEntityId, branchId: branch.id
  }
  const props: AccountingPanelProps = { scope, revision,
    permitted: code => allowed(context, branch, code),
    refresh: () => setRevision(value => value + 1) }
  return <div className="grid gap-5 xl:grid-cols-2">
    <AccountingAccountsPanel {...props}/>
    <AccountingPeriodsPanel {...props}/>
    <AccountingJournalsPanel {...props}/>
    <AccountingReviewPanel {...props}/>
    <p className="text-sm text-content-secondary xl:col-span-2">{t('postingUnavailable')}</p>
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
    return <main className="mx-auto max-w-[1700px] space-y-5 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="text-2xl font-bold">{t('title')}</h1>
          <p className="text-content-secondary">{t('subtitle')}</p></div>
        {branch && <label className="text-sm">{t('branch')}
          <select className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2"
            value={branch.id} onChange={event => setBranchId(event.target.value)}>
            {branches.map(item => <option key={item.id} value={item.id}>
              {item.code} · {item.name}</option>)}
          </select></label>}
      </header>
      {!branch ? <p role="alert">{t('permission')}</p> :
        <EntityWorkspace key={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}:${branch.legalEntityId}:${branch.id}`}
          branch={branch} context={workspace}/>}
    </main>
  }}</WorkspaceLayout>
}
