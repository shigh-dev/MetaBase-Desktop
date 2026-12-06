// src/renderer/src/features/purchasing/components/PurchasingInvoicesWorkspace.tsx
import { useState } from 'react'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchaseInvoiceListPanel from './PurchaseInvoiceListPanel'
import PurchaseInvoiceDetailPanel from './PurchaseInvoiceDetailPanel'

export interface PurchasingInvoicesWorkspaceProps {
  readonly identityKey: string
  readonly scope: PurchasingBranchScope
  readonly canView: boolean
  readonly canInspectIntegrity: boolean
  readonly initialInvoiceId?: string | null
}

export default function PurchasingInvoicesWorkspace({ identityKey, scope, canView,
  canInspectIntegrity, initialInvoiceId = null }: PurchasingInvoicesWorkspaceProps): React.JSX.Element {
  const [selectedId, setSelectedId] = useState<string | null>(initialInvoiceId)
  const [revision, setRevision] = useState(0)
  return <div className="space-y-4">
    {!selectedId && <PurchaseInvoiceListPanel identityKey={identityKey} scope={scope} canView={canView}
      revision={revision} onSelect={(item) => setSelectedId(item.id)}/>}
    {selectedId && <PurchaseInvoiceDetailPanel key={selectedId} identityKey={identityKey} scope={scope}
      invoiceId={selectedId} canView={canView} canInspectIntegrity={canInspectIntegrity}
      revision={revision} onClose={() => { setSelectedId(null); setRevision((n) => n + 1) }}/>}
  </div>
}
