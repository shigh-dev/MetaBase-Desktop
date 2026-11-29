// src/renderer/src/features/purchase-returns/pages/PurchaseReturnsPage.tsx
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceBranch, WorkspaceContextResult } from
  '../../../../../shared/contracts/workspace'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import PurchaseReturnsWorkspace from '../components/PurchaseReturnsWorkspace'
import { purchaseReturnUiControl } from '../hooks/usePurchaseReturnResources'
import { PURCHASE_RETURN_UI_PERMISSIONS as P } from '../navigation'
import { ensurePurchaseReturnTranslations } from '../routes'

function permitted(context: WorkspaceContextResult, code: string,
  branch: WorkspaceBranch): boolean {
  return context.permissions.some((permission) => permission.code === code && (
    permission.scope === 'TENANT' ||
    (permission.scope === 'LEGAL_ENTITY' && permission.legalEntityId === branch.legalEntityId) ||
    (permission.scope === 'BRANCH' && permission.legalEntityId === branch.legalEntityId &&
      permission.branchId === branch.id)
  ))
}

interface WorkspaceProps {
  readonly context: WorkspaceContextResult
  readonly identityKey: string
}

function PurchaseReturnsBranchSelector({ context, identityKey }: WorkspaceProps): React.JSX.Element {
  const { t } = useTranslation('purchaseReturns')
  const branches = useMemo(() => context.branches.filter((branch) =>
    permitted(context, P.VIEW, branch)), [context])
  const [requestedBranchId, setRequestedBranchId] = useState<string | null>(context.activeBranchId)
  const branch = branches.find((item) => item.id === requestedBranchId) ??
    branches.find((item) => item.id === context.activeBranchId) ?? branches[0] ?? null
  const scopedKey = `${identityKey}:${branch?.legalEntityId ?? 'none'}:${branch?.id ?? 'none'}`
  const can = (code: string): boolean => branch !== null && permitted(context, code, branch)
  return <main className="mx-auto w-full max-w-[1800px] space-y-5 pb-12">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold text-content">{t('title')}</h1>
        <p className="text-sm text-content-secondary">{t('subtitle')}</p>
      </div>
      {branch && <label className="block min-w-[220px] text-sm">
        {t('selectBranch')}
        <select className={`${purchaseReturnUiControl} mt-1`} value={branch.id}
          onChange={(event) => setRequestedBranchId(event.target.value)}>
          {branches.map((item) => <option key={`${item.legalEntityId}:${item.id}`} value={item.id}>
            {item.code} · {item.name}
          </option>)}
        </select>
      </label>}
    </header>
    {!branch ? <p role="alert">{t('messages.permissionRequired')}</p> :
      <PurchaseReturnsWorkspace key={scopedKey} identityKey={scopedKey}
        scope={{ legalEntityId: branch.legalEntityId, branchId: branch.id }}
        canView={can(P.VIEW)} canManage={can(P.MANAGE)}
        canApprove={can(P.APPROVE)}
        canConfirmLocal={can(P.MANAGE) && can('purchase-returns.returns.local') &&
          can(P.INVENTORY_BALANCES_VIEW) && context.permissions.some(p => p.code === 'settings.manage' && p.scope === 'TENANT') &&
          context.roles.some(role => role.code === 'OWNER' && role.scope === 'TENANT')}
        canPost={can(P.POST) && can(P.INVENTORY_MOVEMENTS_POST)}
        canCheckStock={can(P.INVENTORY_BALANCES_VIEW)}
        canCheckCredit={can(P.INTEGRITY_VIEW)}
        canCheckIntegrity={can(P.INTEGRITY_VIEW)}/>
    }
  </main>
}

export default function PurchaseReturnsPage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    ensurePurchaseReturnTranslations()
    setReady(true)
  }, [])
  if (!ready) return null
  return <WorkspaceLayout>{({ auth, workspace }) =>
    <PurchaseReturnsBranchSelector
      key={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}:${workspace.activeBranchId ?? ''}`}
      identityKey={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}`}
      context={workspace}/>
  }</WorkspaceLayout>
}
