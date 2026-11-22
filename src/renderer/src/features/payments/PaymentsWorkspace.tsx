// src\renderer\src\features\payments\PaymentsWorkspace.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceBranch, WorkspaceContextResult } from '../../../../shared/contracts/workspace'
import type { PaymentBranchScope } from '../../../../shared/contracts/payments/payment-common'
import { registerFeatureTranslations } from '../../i18n'
import en from '../../i18n/payments/en'
import fa from '../../i18n/payments/fa'
import ps from '../../i18n/payments/ps'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
import PaymentMethodsPanel from './components/PaymentMethodsPanel'
import BankAccountsPanel from './components/BankAccountsPanel'
import PaymentTransactionsPanel from './components/PaymentTransactionsPanel'
import PaymentReconciliationPanel from './components/PaymentReconciliationPanel'
export interface PaymentsPanelProps {
  readonly scope: PaymentBranchScope
  readonly permitted: (permission: string) => boolean
  readonly revision: number
  readonly refresh: () => void
}
let translationsRegistered = false
function ensurePaymentsTranslations(): void {
  if (translationsRegistered) return
  registerFeatureTranslations('payments', { en, fa, ps })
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
function BranchPayments({ branch, context }: { branch: WorkspaceBranch,
  context: WorkspaceContextResult }): React.JSX.Element {
  const { t } = useTranslation('payments')
  const [revision, setRevision] = useState(0)
  const scope: PaymentBranchScope = { legalEntityId: branch.legalEntityId,
    branchId: branch.id }
  const props: PaymentsPanelProps = { scope, revision,
    permitted: code => allowed(context, branch, code),
    refresh: () => setRevision(value => value + 1) }
  return <div className="grid gap-5 xl:grid-cols-2">
    <PaymentMethodsPanel {...props}/>
    <BankAccountsPanel {...props}/>
    <PaymentTransactionsPanel {...props}/>
    <PaymentReconciliationPanel {...props}/>
    <p className="text-sm text-content-secondary xl:col-span-2">{t('noPosting')}</p>
  </div>
}
export default function PaymentsWorkspace(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  const [branchId, setBranchId] = useState<string | null>(null)
  const { t } = useTranslation('payments')
  useEffect(() => { ensurePaymentsTranslations(); setReady(true) }, [])
  if (!ready) return null
  return <WorkspaceLayout>{({ auth, workspace }) => {
    const branches = workspace.branches.filter(branch =>
      ['payments.methods.view', 'payments.receipts.view',
        'payments.disbursements.view', 'payments.reconciliation.view',
        'payments.bank.view', 'payments.refunds.manage',
        'payments.integrity.view'].some(code => allowed(workspace, branch, code)))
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
        <BranchPayments key={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}:${branch.legalEntityId}:${branch.id}`}
          branch={branch} context={workspace}/>}
    </main>
  }}</WorkspaceLayout>
}
