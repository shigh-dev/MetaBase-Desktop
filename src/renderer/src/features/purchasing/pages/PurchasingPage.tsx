// src/renderer/src/features/purchasing/pages/PurchasingPage.tsx
import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { WorkspaceBranch, WorkspaceContextResult } from '../../../../../shared/contracts/workspace'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { purchasingUiButton } from '../hooks/usePurchasingResources'
import PurchasingOrdersWorkspace from '../components/PurchasingOrdersWorkspace'
import PurchasingReceiptsWorkspace from '../components/PurchasingReceiptsWorkspace'
import PurchasingInvoicesWorkspace from '../components/PurchasingInvoicesWorkspace'
import DirectPurchaseForm from '../components/DirectPurchaseForm'
import { ensurePurchasingTranslations } from '../routes'
import { PURCHASING_UI_PERMISSIONS as P } from '../navigation'

type Tab = 'orders' | 'receipts' | 'invoices'

function hasPermission(context: WorkspaceContextResult, code: string, branch: WorkspaceBranch): boolean {
  return context.permissions.some((entry) => entry.code === code && (
    entry.scope === 'TENANT' ||
    (entry.scope === 'LEGAL_ENTITY' && entry.legalEntityId === branch.legalEntityId) ||
    (entry.scope === 'BRANCH' && entry.legalEntityId === branch.legalEntityId && entry.branchId === branch.id)
  ))
}

interface PurchasingWorkspaceProps {
  readonly context: WorkspaceContextResult
  readonly identityKey: string
  readonly requestedTab: Tab
}

function PurchasingWorkspace({ context, identityKey, requestedTab }: PurchasingWorkspaceProps): React.JSX.Element {
  const { t } = useTranslation('purchasing')
  const branches = useMemo(() => context.branches.filter((branch) =>
    hasPermission(context, P.ORDERS_VIEW, branch) ||
    hasPermission(context, P.RECEIPTS_VIEW, branch) ||
    hasPermission(context, P.INVOICES_VIEW, branch)), [context])
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(context.activeBranchId)
  const [directOpen, setDirectOpen] = useState(false)
  const activeBranch = branches.find((branch) => branch.id === selectedBranchId) ??
    branches.find((branch) => branch.id === context.activeBranchId) ?? branches[0] ?? null
  const branchKey = activeBranch ? `${activeBranch.legalEntityId}:${activeBranch.id}` : 'no-access'
  return <main className="mx-auto w-full max-w-[1800px] space-y-5 pb-12">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="text-2xl font-bold text-content">{t('title')}</h1>
        <p className="text-sm text-content-secondary">{t('subtitle')}</p></div>
      {activeBranch && <label className="block min-w-[220px] text-sm">{t('selectBranch')}
        <select className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-content"
          value={activeBranch.id} disabled={directOpen} onChange={(event) => setSelectedBranchId(event.target.value)}>
          {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}
        </select></label>}
    </header>
    {!activeBranch ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> :
      <PurchasingBranchWorkspace key={`${identityKey}:${branchKey}`} context={context}
        identityKey={`${identityKey}:${branchKey}`} branch={activeBranch} requestedTab={requestedTab} onDirectOpenChange={setDirectOpen}/>}
  </main>
}

interface PurchasingBranchWorkspaceProps {
  readonly identityKey: string
  readonly context: WorkspaceContextResult
  readonly branch: WorkspaceBranch
  readonly requestedTab: Tab
  readonly onDirectOpenChange: (open: boolean) => void
}

function PurchasingBranchWorkspace({ identityKey, context, branch, requestedTab, onDirectOpenChange }: PurchasingBranchWorkspaceProps): React.JSX.Element {
  const { t } = useTranslation('purchasing')
  const can = (code: string): boolean => hasPermission(context, code, branch)
  const tabs: readonly Tab[] = [
    ...(can(P.ORDERS_VIEW) ? ['orders' as const] : []),
    ...(can(P.RECEIPTS_VIEW) ? ['receipts' as const] : []),
    ...(can(P.INVOICES_VIEW) ? ['invoices' as const] : [])
  ]
  const [currentTab, setCurrentTab] = useState<Tab>(requestedTab)
  const [direct, setDirect] = useState(false)
  const [directNotice, setDirectNotice] = useState<string | null>(null)
  const { i18n } = useTranslation('purchasing')
  const directLabel = i18n.language.startsWith('ps') ? 'مستقیم پېرود' : i18n.language.startsWith('en') ? 'Direct purchase' : 'خرید مستقیم'
  const directAllowed = [P.ORDERS_MANAGE, P.RECEIPTS_MANAGE, P.INVOICES_MANAGE, P.INVOICES_VIEW,
    'purchasing.receipts.local', 'purchasing.invoices.local', 'purchasing.invoices.post',
    'inventory.balances.view', 'accounting.posting.manage'].every(can) &&
    context.permissions.some(p => p.code === 'settings.manage' && p.scope === 'TENANT') &&
    context.roles.some(role => role.code === 'OWNER' && role.scope === 'TENANT')
  useEffect(() => {
    onDirectOpenChange(direct && directAllowed)
    return () => onDirectOpenChange(false)
  }, [direct, directAllowed, onDirectOpenChange])
  const activeTab = tabs.includes(currentTab) ? currentTab : tabs[0] ?? null
  const [initialReceiptId, setInitialReceiptId] = useState<string | null>(null)
  const [initialInvoiceId, setInitialInvoiceId] = useState<string | null>(null)
  const scope = { legalEntityId: branch.legalEntityId, branchId: branch.id }
  return <div className="space-y-4">
    {direct && directAllowed ? <DirectPurchaseForm identityKey={identityKey} scope={scope}
      onCancel={() => { setDirect(false); setCurrentTab('orders') }}
      onSaved={result => { setDirect(false); setDirectNotice(result.invoiceCode); setInitialInvoiceId(result.invoiceId); setCurrentTab('invoices') }}/>
      : <>
    {directAllowed && <button type="button" className={`${purchasingUiButton} bg-brand text-white`}
      onClick={() => { setDirectNotice(null); setDirect(true) }}>{directLabel}</button>}
    {directNotice && <p role="status" className="text-sm">{directLabel} · <bdi>{directNotice}</bdi> · ✓</p>}
    <div role="tablist" aria-label={t('navigation')} className="flex flex-wrap gap-2">
      {tabs.map((tab) => <button type="button" role="tab" aria-selected={activeTab === tab}
        className={`${purchasingUiButton} ${activeTab === tab ? 'bg-brand-soft text-brand' : ''}`}
        key={tab} onClick={() => setCurrentTab(tab)}>{t(`tabs.${tab}`)}</button>)}
    </div>
    <p className="text-xs text-content-secondary">{t('messages.approvalGate')}</p>
    {activeTab === 'orders' && <PurchasingOrdersWorkspace identityKey={identityKey} scope={scope}
      canView={can(P.ORDERS_VIEW)} canManage={can(P.ORDERS_MANAGE)}
      canApprove={can(P.ORDERS_APPROVE)} canManageReceipts={can(P.RECEIPTS_MANAGE)}
      onReceiptCreated={(receipt) => { setInitialReceiptId(receipt.id); if (tabs.includes('receipts')) setCurrentTab('receipts') }}/>}
    {activeTab === 'receipts' && <PurchasingReceiptsWorkspace key={`${identityKey}:${initialReceiptId ?? ''}`}
      identityKey={identityKey} scope={scope} canView={can(P.RECEIPTS_VIEW)}
      canManage={can(P.RECEIPTS_MANAGE)}
      canPost={can(P.RECEIPTS_POST) && can(P.INVENTORY_MOVEMENTS_POST)}
      canManageInvoices={can(P.INVOICES_MANAGE)} initialReceiptId={initialReceiptId}
      onInvoiceCreated={(invoice) => { setInitialInvoiceId(invoice.id); if (tabs.includes('invoices')) setCurrentTab('invoices') }}/>}
    {activeTab === 'invoices' && <PurchasingInvoicesWorkspace key={`${identityKey}:${initialInvoiceId ?? ''}`}
      identityKey={identityKey} scope={scope} canView={can(P.INVOICES_VIEW)}
      canInspectIntegrity={can(P.INTEGRITY_VIEW)} initialInvoiceId={initialInvoiceId}/>}
    {!activeTab && <p role="alert">{t('errors.ACCESS_DENIED')}</p>}
    </>}
  </div>
}

export default function PurchasingPage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  const { pathname } = useLocation()
  const requestedTab: Tab = pathname.endsWith('/receipts') ? 'receipts' :
    pathname.endsWith('/invoices') ? 'invoices' : 'orders'
  useEffect(() => { ensurePurchasingTranslations(); setReady(true) }, [])
  if (!ready) return null
  return <WorkspaceLayout>{({ auth, workspace }) => <PurchasingWorkspace
    key={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}:${workspace.activeBranchId ?? ''}:${requestedTab}`}
    identityKey={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}`}
    context={workspace} requestedTab={requestedTab}/>}</WorkspaceLayout>
}
