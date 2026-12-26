// src/renderer/src/features/sales/pages/SalesPage.tsx
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { WorkspaceBranch, WorkspaceContextResult } from
  '../../../../../shared/contracts/workspace'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { salesUiButton, salesUiControl } from '../hooks/useSalesOrderResources'
import { SALES_UI_PERMISSIONS as P } from '../navigation'
import { ensureSalesTranslations } from '../routes'
import { isInventoryUuid } from '../../../../../shared/contracts/inventory-validation'
import { salesCustomerAccess } from '../components/SalesCustomerPicker'

const SalesOrdersWorkspace = lazy(() => import('../components/SalesOrdersWorkspace'))
const SalesDeliveryWorkspace = lazy(() => import('../components/SalesDeliveryWorkspace'))
const SalesInvoiceWorkspace = lazy(() => import('../components/SalesInvoiceWorkspace'))
const DirectSalesForm = lazy(() => import('../components/DirectSalesForm'))
const SalesRegisterPanel = lazy(() => import('../components/SalesRegisterPanel'))

type Tab = 'orders' | 'deliveries' | 'invoices'

function permitted(context: WorkspaceContextResult, code: string,
  branch: WorkspaceBranch): boolean {
  return context.permissions.some((entry) => entry.code === code && (
    entry.scope === 'TENANT' ||
    (entry.scope === 'LEGAL_ENTITY' && entry.legalEntityId === branch.legalEntityId) ||
    (entry.scope === 'BRANCH' && entry.legalEntityId === branch.legalEntityId &&
      entry.branchId === branch.id)
  ))
}

interface BranchSalesProps {
  readonly context: WorkspaceContextResult
  readonly identityKey: string
  readonly requestedTab: Tab
  readonly initialInvoiceId: string | null
  readonly initialBranchId: string | null
}

function BranchSales({context, identityKey, requestedTab, initialInvoiceId, initialBranchId}: BranchSalesProps): React.JSX.Element {
  const {t, i18n} = useTranslation('sales')
  const tr = (fa: string, ps: string, en: string) => i18n.language.startsWith('ps') ? ps : i18n.language.startsWith('fa') ? fa : en
  const navigate = useNavigate()
  const branches = useMemo(() => context.branches.filter((branch) =>
    permitted(context, P.ORDERS_VIEW, branch) ||
    permitted(context, P.DELIVERIES_VIEW, branch) ||
    permitted(context, P.INVOICES_VIEW, branch)), [context])
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(initialBranchId ?? context.activeBranchId)
  const branch = branches.find((value) => value.id === selectedBranchId) ??
    branches.find((value) => value.id === context.activeBranchId) ?? branches[0] ?? null
  const can = (code: string): boolean => !!branch && permitted(context, code, branch)
  const tabs: Tab[] = [
    ...(can(P.ORDERS_VIEW) ? ['orders' as const] : []),
    ...(can(P.DELIVERIES_VIEW) ? ['deliveries' as const] : []),
    ...(can(P.INVOICES_VIEW) ? ['invoices' as const] : [])
  ]
  const activeTab = tabs.includes(requestedTab) ? requestedTab : tabs[0] ?? null
  const scope = branch ? {legalEntityId: branch.legalEntityId, branchId: branch.id} : null
  const branchIdentity = `${identityKey}:${scope?.legalEntityId ?? 'none'}:${scope?.branchId ?? 'none'}`
  const sensitiveCustomer = can(P.PARTIES_VIEW) && can(P.PARTIES_SENSITIVE_VIEW)
  const canAll = (codes: readonly string[]) => codes.every(can)
  const canReceive = sensitiveCustomer && canAll([P.INVOICES_VIEW, 'sales.invoices.post', 'payments.receipts.manage',
    'payments.allocations.manage', 'payments.lifecycle.manage', 'accounting.posting.manage', 'accounting.journals.manage'])
  const canInvoiceSetup = sensitiveCustomer && canAll([P.INVOICES_MANAGE, 'sales.invoices.post', 'accounting.accounts.manage',
    'accounting.periods.view', 'accounting.posting.manage', 'parties.manage', 'parties.sensitive.manage'])
  const canReceiptSetup = canReceive && can('accounting.accounts.manage') &&
    context.permissions.some(entry => entry.code === 'payments.methods.manage' && entry.scope === 'TENANT')
  const canDirectSale = sensitiveCustomer && canAll([P.ORDERS_VIEW, P.ORDERS_MANAGE, 'sales.orders.local-confirm',
    P.DELIVERIES_VIEW, P.DELIVERIES_MANAGE, 'sales.deliveries.local-post', P.INVOICES_VIEW, P.INVOICES_MANAGE,
    'sales.invoices.post', 'tax.calculate', 'accounting.posting.manage', 'accounting.journals.manage'])
  const [registerOpen, setRegisterOpen] = useState(false)
  const loading = <p role="status" className="py-3 text-sm text-content-secondary">{t('states.loading', {defaultValue: 'Loading…'})}</p>
  return <main className="mx-auto w-full max-w-[1800px] space-y-3 pb-6">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
      <div><h1 className="tracking-tight text-xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-content-secondary">{t('subtitle')}</p></div>
      {branch && <label className="block min-w-[220px] text-sm">{t('selectBranch')}
        <select className={`${salesUiControl} rounded-app-md!`} value={branch.id}
          onChange={(event) => setSelectedBranchId(event.target.value)}>
          {branches.map((item) => <option key={`${item.legalEntityId}:${item.id}`}
            value={item.id}>{item.code} · {item.name}</option>)}
        </select></label>}
    </header>
    {!branch || !scope || !activeTab ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> : <>
      <nav aria-label={t('navigation')} className="rounded-app-lg border border-line bg-surface p-1.5 flex flex-wrap gap-2">
        {tabs.map((tab) => <button key={tab} type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5! 
          ${activeTab === tab ? 'bg-brand-soft! text-brand!' : ''}`}
          aria-current={activeTab === tab ? 'page' : undefined}
          onClick={() => navigate(`/sales/${tab}`)}>{t(`tabs.${tab}`)}</button>)}
      </nav>
      <p className="text-xs text-content-secondary">{tr('ثبت فروش تابع آمادگی حسابداری، موجودی، مجوز و مالیات است.', 'د پلور ثبت د حسابدارۍ، موجودۍ، اجازې او مالیې له چمتووالي سره تړلی دی.', 'Sales posting requires eligible accounting, stock, permissions and tax configuration.')}</p>
      <Suspense fallback={loading}>
      {activeTab === 'orders' && canDirectSale && <DirectSalesForm key={`${branchIdentity}:direct`}
        identityKey={branchIdentity} scope={scope} customerAccess={salesCustomerAccess(context)}
        canSell={canDirectSale} canCollect={canReceive} canSetupAccounting={canInvoiceSetup} canSetupReceipt={canReceiptSetup}
        onPosted={result => navigate(`/sales/invoices?invoice=${encodeURIComponent(result.invoiceId)}`)}/>}
      {activeTab === 'invoices' && sensitiveCustomer && can('accounting.journals.view') && <>
        <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} aria-expanded={registerOpen}
          onClick={() => setRegisterOpen(v => !v)}>{tr('دفتر فاکتورهای فروش', 'د پلور بلونو دفتر', 'Sales invoice register')}</button>
        {registerOpen && <SalesRegisterPanel key={`${branchIdentity}:register`} scope={scope}/>}
      </>}
      {activeTab === 'orders' && <SalesOrdersWorkspace key={`${branchIdentity}:orders`}
        identityKey={branchIdentity} scope={scope} canView={can(P.ORDERS_VIEW)}
        canManage={can(P.ORDERS_MANAGE)} customerAccess={salesCustomerAccess(context)} canCheckStock={can(P.INVENTORY_BALANCES_VIEW) &&
          can(P.INVENTORY_RESERVATIONS_VIEW) && sensitiveCustomer}
        canCheckIntegrity={can(P.INTEGRITY_VIEW) && can(P.ORDERS_VIEW) &&
          can(P.DELIVERIES_VIEW) && can(P.INVOICES_VIEW) &&
          can(P.INVENTORY_MOVEMENTS_VIEW) && sensitiveCustomer}/>}
      {activeTab === 'deliveries' && <SalesDeliveryWorkspace key={`${branchIdentity}:deliveries`}
        identityKey={branchIdentity} scope={scope} canView={can(P.DELIVERIES_VIEW)}
        canManage={can(P.DELIVERIES_MANAGE)} canPost={can(P.DELIVERIES_POST) &&
          can(P.INVENTORY_MOVEMENTS_POST)} canLocalPost={can('sales.deliveries.local-post')}/>}
      {activeTab === 'invoices' && <SalesInvoiceWorkspace key={`${branchIdentity}:invoices:${initialInvoiceId ?? ""}`}
        identityKey={branchIdentity} scope={scope} canView={can(P.INVOICES_VIEW)}
        canManage={can(P.INVOICES_MANAGE)} canInspectFinancial={sensitiveCustomer}
        canSetupAccounting={canInvoiceSetup} canReceive={canReceive} canSetupReceipt={canReceiptSetup}
        initialInvoiceId={initialInvoiceId}/>}
      </Suspense>
    </>}
  </main>
}

export default function SalesPage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  const {pathname, search} = useLocation()
  const params = new URLSearchParams(search)
  const invoiceParam = params.get('invoice')
  const branchParam = params.get('branch')
  const initialBranchId = isInventoryUuid(branchParam) ? branchParam : null
  const initialInvoiceId = isInventoryUuid(invoiceParam) ? invoiceParam : null
  const requestedTab: Tab = pathname.endsWith('/deliveries') ? 'deliveries' :
    pathname.endsWith('/invoices') ? 'invoices' : 'orders'
  useEffect(() => {ensureSalesTranslations(); setReady(true)}, [])
  if (!ready) return null
  return <WorkspaceLayout>{({auth, workspace}) => <BranchSales
    key={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}:${workspace.activeBranchId ?? ''}:${initialBranchId ?? ''}`}
    context={workspace}
    identityKey={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}`}
    requestedTab={requestedTab} initialInvoiceId={initialInvoiceId} initialBranchId={initialBranchId}/>}</WorkspaceLayout>
}
