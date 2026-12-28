// src/renderer/src/features/purchasing/pages/PurchasingPage.tsx
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { ClipboardList, PackageCheck, ReceiptText, Plus, ShoppingBag, Building2 } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router'
import { useTranslation } from 'react-i18next'
import { isInventoryUuid } from '../../../../../shared/contracts/inventory-validation'
import type { WorkspaceBranch, WorkspaceContextResult } from '../../../../../shared/contracts/workspace'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { purchasingUiButton } from '../hooks/usePurchasingResources'
import { ensurePurchasingTranslations } from '../routes'
import { PURCHASING_UI_PERMISSIONS as P } from '../navigation'

const PurchasingOrdersWorkspace = lazy(() => import('../components/PurchasingOrdersWorkspace'))

const PurchasingReceiptsWorkspace = lazy(() => import('../components/PurchasingReceiptsWorkspace'))

const PurchasingInvoicesWorkspace = lazy(() => import('../components/PurchasingInvoicesWorkspace'))

const DirectPurchaseForm = lazy(() => import('../components/DirectPurchaseForm'))

type Tab = 'orders' | 'receipts' | 'invoices'
const tabIcons = { orders: ClipboardList, receipts: PackageCheck, invoices: ReceiptText }

interface PurchasingNavigationState {
  identityKey: string
  branchId: string
  receiptId?: string
  invoiceId?: string
}

function readNavigationState(value: unknown, identityKey: string, search = ''): PurchasingNavigationState | null {
  const params = new URLSearchParams(search), branchId = params.get('branch'), invoiceId = params.get('invoice')
  if (isInventoryUuid(branchId) && isInventoryUuid(invoiceId)) return { identityKey, branchId, invoiceId }
  if (!value || typeof value !== 'object') return null
  const candidate = value as Partial<PurchasingNavigationState>
  if (candidate.identityKey !== identityKey || !isInventoryUuid(candidate.branchId)) return null
  return { identityKey, branchId: candidate.branchId,
    ...(isInventoryUuid(candidate.receiptId) ? { receiptId: candidate.receiptId } : {}),
    ...(isInventoryUuid(candidate.invoiceId) ? { invoiceId: candidate.invoiceId } : {}) }
}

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
  const { state, search } = useLocation()
  const navigationState = readNavigationState(state, identityKey, search)
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(navigationState?.branchId ?? context.activeBranchId)
  const [directOpen, setDirectOpen] = useState(false)
  const activeBranch = branches.find((branch) => branch.id === selectedBranchId) ??
    branches.find((branch) => branch.id === context.activeBranchId) ?? branches[0] ?? null
  const branchKey = activeBranch ? `${activeBranch.legalEntityId}:${activeBranch.id}` : 'no-access'
  return <main className="mx-auto w-full max-w-[1800px] space-y-3 pb-6">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
      <h1 className="tracking-tight flex items-center gap-2 text-xl font-semibold text-content"><ShoppingBag size={23} aria-hidden="true"/>{t('title')}</h1>
      {activeBranch && branches.length > 1 && <label className="block min-w-[220px] text-sm"><span className="flex items-center gap-2"><Building2 size={16} aria-hidden="true"/>{t('selectBranch')}</span>
        <select className="mt-1 min-h-10 w-full rounded-app-md border border-line bg-surface px-3 text-content"
          value={activeBranch.id} disabled={directOpen} onChange={(event) => setSelectedBranchId(event.target.value)}>
          {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}
        </select></label>}
    </header>
    {!activeBranch ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> :
      <PurchasingBranchWorkspace key={`${identityKey}:${branchKey}`} context={context}
        identityKey={`${identityKey}:${branchKey}`} navigationIdentityKey={identityKey} branch={activeBranch} requestedTab={requestedTab} onDirectOpenChange={setDirectOpen}/>}
  </main>
}

interface PurchasingBranchWorkspaceProps {
  readonly navigationIdentityKey: string
  readonly identityKey: string
  readonly context: WorkspaceContextResult
  readonly branch: WorkspaceBranch
  readonly requestedTab: Tab
  readonly onDirectOpenChange: (open: boolean) => void
}

function PurchasingBranchWorkspace({ identityKey, navigationIdentityKey, context, branch, requestedTab, onDirectOpenChange }: PurchasingBranchWorkspaceProps): React.JSX.Element {
  const { t } = useTranslation('purchasing')
  const can = (code: string): boolean => hasPermission(context, code, branch)
  const tabs: readonly Tab[] = [
    ...(can(P.ORDERS_VIEW) ? ['orders' as const] : []),
    ...(can(P.RECEIPTS_VIEW) ? ['receipts' as const] : []),
    ...(can(P.INVOICES_VIEW) ? ['invoices' as const] : [])
  ]
  const navigate = useNavigate()
  const location = useLocation()
  const navigationState = readNavigationState(location.state, navigationIdentityKey, location.search)
  const setCurrentTab = (tab: Tab, id?: string): void => {
    if (!tabs.includes(tab)) return
    if (tab !== requestedTab || id) void navigate(`/purchasing/${tab}`, { state: {
      identityKey: navigationIdentityKey, branchId: branch.id,
      ...(tab === 'receipts' && id ? { receiptId: id } : {}),
      ...(tab === 'invoices' && id ? { invoiceId: id } : {})
    } })
  }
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
  const activeTab = tabs.includes(requestedTab) ? requestedTab : tabs[0] ?? null
  const [initialReceiptId, setInitialReceiptId] = useState<string | null>(navigationState?.branchId === branch.id ? navigationState.receiptId ?? null : null)
  const [initialInvoiceId, setInitialInvoiceId] = useState<string | null>(navigationState?.branchId === branch.id ? navigationState.invoiceId ?? null : null)
  const receiptId = navigationState?.branchId === branch.id ? navigationState.receiptId ?? initialReceiptId : initialReceiptId
  const invoiceId = navigationState?.branchId === branch.id ? navigationState.invoiceId ?? initialInvoiceId : initialInvoiceId
  const scope = { legalEntityId: branch.legalEntityId, branchId: branch.id }
  return <div className="space-y-3"><Suspense fallback={<p role="status" className="py-6 text-center text-sm text-content-secondary">{t('messages.loading')}</p>}>
    {direct && directAllowed ? <DirectPurchaseForm identityKey={identityKey} scope={scope}
      canCreateProduct={context.permissions.some(p => p.code === 'catalog.products.manage' && p.scope === 'TENANT')}
      canPriceProduct={['pricing.view', 'pricing.items.manage'].every(code => context.permissions.some(p => p.code === code && (p.scope === 'TENANT' || p.scope === 'LEGAL_ENTITY' && p.legalEntityId === branch.legalEntityId)))}
      onCancel={() => { setDirect(false); setCurrentTab('orders') }}
      onSaved={result => { setDirect(false); setDirectNotice(result.invoiceCode); setInitialInvoiceId(result.invoiceId); setCurrentTab('invoices', result.invoiceId) }}/>
      : <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <nav aria-label={t('navigation')} className="flex max-w-full flex-wrap items-center gap-1.5 rounded-app-lg border border-line bg-surface p-1.5">
        {tabs.map((tab) => <button type="button" aria-current={activeTab === tab ? 'page' : undefined}
          className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5! inline-flex items-center gap-2 border-transparent px-3 ${activeTab === tab ? 'bg-brand-soft! text-brand!' : 'font-medium text-content-secondary'}`}
          key={tab} onClick={() => setCurrentTab(tab)}>{(() => { const Icon = tabIcons[tab]; return <Icon size={17} aria-hidden="true"/> })()}{t(`tabs.${tab}`)}</button>)}
      </nav>
      {directAllowed && <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5! inline-flex items-center gap-2 border-brand bg-brand! text-on-brand! hover:bg-brand-hover! hover:opacity-90`}
        onClick={() => { setDirectNotice(null); setDirect(true) }}><Plus size={18} aria-hidden="true"/>{directLabel}</button>}
    </div>
    {directNotice && <p role="status" className="flex items-center gap-2 text-sm text-content-secondary"><ReceiptText size={16} aria-hidden="true"/>{directLabel} · <bdi>{directNotice}</bdi> · ✓</p>}

    {activeTab === 'orders' && <PurchasingOrdersWorkspace identityKey={identityKey} scope={scope}
      canView={can(P.ORDERS_VIEW)} canManage={can(P.ORDERS_MANAGE)}
      canApprove={can(P.ORDERS_APPROVE)} canManageReceipts={can(P.RECEIPTS_MANAGE)}
      onReceiptCreated={(receipt) => { setInitialReceiptId(receipt.id); if (tabs.includes('receipts')) setCurrentTab('receipts', receipt.id) }}/>}
    {activeTab === 'receipts' && <PurchasingReceiptsWorkspace key={`${identityKey}:${receiptId ?? ''}`}
      identityKey={identityKey} scope={scope} canView={can(P.RECEIPTS_VIEW)}
      canManage={can(P.RECEIPTS_MANAGE)}
      canPost={can(P.RECEIPTS_POST) && can(P.INVENTORY_MOVEMENTS_POST)}
      canManageInvoices={can(P.INVOICES_MANAGE)} initialReceiptId={receiptId}
      onInvoiceCreated={(invoice) => { setInitialInvoiceId(invoice.id); if (tabs.includes('invoices')) setCurrentTab('invoices', invoice.id) }}/>}
    {activeTab === 'invoices' && <PurchasingInvoicesWorkspace key={`${identityKey}:${invoiceId ?? ''}`}
      identityKey={identityKey} scope={scope} canView={can(P.INVOICES_VIEW)}
      canInspectIntegrity={can(P.INTEGRITY_VIEW)} initialInvoiceId={invoiceId}/>}
    {!activeTab && <p role="alert">{t('errors.ACCESS_DENIED')}</p>}
    </>}
  </Suspense></div>
}

export default function PurchasingPage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  const { pathname, search } = useLocation()
  const requestedTab: Tab = pathname.endsWith('/receipts') ? 'receipts' :
    pathname.endsWith('/invoices') ? 'invoices' : 'orders'
  useEffect(() => { ensurePurchasingTranslations(); setReady(true) }, [])
  if (!ready) return null
  return <WorkspaceLayout>{({ auth, workspace }) => <PurchasingWorkspace
    key={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}:${workspace.activeBranchId ?? ''}:${new URLSearchParams(search).get('branch') ?? ''}`}
    identityKey={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}`}
    context={workspace} requestedTab={requestedTab}/>}</WorkspaceLayout>
}
