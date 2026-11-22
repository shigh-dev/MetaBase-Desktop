// src\renderer\src\features\sales\pages\SalesPage.tsx
import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useTranslation } from 'react-i18next'
import type { WorkspaceBranch, WorkspaceContextResult } from
  '../../../../../shared/contracts/workspace'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { salesUiButton, salesUiControl } from '../hooks/useSalesOrderResources'
import SalesOrdersWorkspace from '../components/SalesOrdersWorkspace'
import SalesDeliveryWorkspace from '../components/SalesDeliveryWorkspace'
import SalesInvoiceWorkspace from '../components/SalesInvoiceWorkspace'
import { SALES_UI_PERMISSIONS as P } from '../navigation'
import { ensureSalesTranslations } from '../routes'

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
}

function BranchSales({context, identityKey, requestedTab}: BranchSalesProps): React.JSX.Element {
  const {t} = useTranslation('sales')
  const navigate = useNavigate()
  const branches = useMemo(() => context.branches.filter((branch) =>
    permitted(context, P.ORDERS_VIEW, branch) ||
    permitted(context, P.DELIVERIES_VIEW, branch) ||
    permitted(context, P.INVOICES_VIEW, branch)), [context])
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(context.activeBranchId)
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
  return <main className="mx-auto w-full max-w-[1800px] space-y-5 pb-12">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-sm text-content-secondary">{t('subtitle')}</p></div>
      {branch && <label className="block min-w-[220px] text-sm">{t('selectBranch')}
        <select className={salesUiControl} value={branch.id}
          onChange={(event) => setSelectedBranchId(event.target.value)}>
          {branches.map((item) => <option key={`${item.legalEntityId}:${item.id}`}
            value={item.id}>{item.code} · {item.name}</option>)}
        </select></label>}
    </header>
    {!branch || !scope || !activeTab ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> : <>
      <nav aria-label={t('navigation')} className="flex flex-wrap gap-2">
        {tabs.map((tab) => <button key={tab} type="button" className={`${salesUiButton}
          ${activeTab === tab ? 'bg-brand-soft text-brand' : ''}`}
          aria-current={activeTab === tab ? 'page' : undefined}
          onClick={() => navigate(`/sales/${tab}`)}>{t(`tabs.${tab}`)}</button>)}
      </nav>
      <p className="text-xs text-content-secondary">{t('messages.workflowGate')}</p>
      {activeTab === 'orders' && <SalesOrdersWorkspace key={`${branchIdentity}:orders`}
        identityKey={branchIdentity} scope={scope} canView={can(P.ORDERS_VIEW)}
        canManage={can(P.ORDERS_MANAGE)} canCheckStock={can(P.INVENTORY_BALANCES_VIEW) &&
          can(P.INVENTORY_RESERVATIONS_VIEW) && sensitiveCustomer}
        canCheckIntegrity={can(P.INTEGRITY_VIEW) && can(P.ORDERS_VIEW) &&
          can(P.DELIVERIES_VIEW) && can(P.INVOICES_VIEW) &&
          can(P.INVENTORY_MOVEMENTS_VIEW) && sensitiveCustomer}/>}
      {activeTab === 'deliveries' && <SalesDeliveryWorkspace key={`${branchIdentity}:deliveries`}
        identityKey={branchIdentity} scope={scope} canView={can(P.DELIVERIES_VIEW)}
        canManage={can(P.DELIVERIES_MANAGE)} canPost={can(P.DELIVERIES_POST) &&
          can(P.INVENTORY_MOVEMENTS_POST)}/>}
      {activeTab === 'invoices' && <SalesInvoiceWorkspace key={`${branchIdentity}:invoices`}
        identityKey={branchIdentity} scope={scope} canView={can(P.INVOICES_VIEW)}
        canManage={can(P.INVOICES_MANAGE)} canInspectFinancial={sensitiveCustomer}/>}
    </>}
  </main>
}

export default function SalesPage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  const {pathname} = useLocation()
  const requestedTab: Tab = pathname.endsWith('/deliveries') ? 'deliveries' :
    pathname.endsWith('/invoices') ? 'invoices' : 'orders'
  useEffect(() => {ensureSalesTranslations(); setReady(true)}, [])
  if (!ready) return null
  return <WorkspaceLayout>{({auth, workspace}) => <BranchSales
    key={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}:${workspace.activeBranchId ?? ''}`}
    context={workspace}
    identityKey={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}`}
    requestedTab={requestedTab}/>}</WorkspaceLayout>
}
