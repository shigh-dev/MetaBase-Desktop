// src/renderer/src/features/purchasing/components/PurchasingReceiptsWorkspace.tsx
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { GoodsReceiptDraftRecord } from '../../../../../shared/contracts/goods-receipt-drafts'
import type { PurchaseInvoiceRecord } from '../../../../../shared/contracts/purchase-invoices'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import GoodsReceiptListPanel from './GoodsReceiptListPanel'
import GoodsReceiptDetailPanel from './GoodsReceiptDetailPanel'
const GoodsReceiptInspectionForm = lazy(() => import('./GoodsReceiptInspectionForm'))
const GoodsReceiptPostingForm = lazy(() => import('./GoodsReceiptPostingForm'))
const PurchaseInvoiceDraftForm = lazy(() => import('./PurchaseInvoiceDraftForm'))

type ReceiptAction = { readonly kind: 'inspect' | 'post' | 'invoice'; readonly receipt: GoodsReceiptDraftRecord } | null

export interface PurchasingReceiptsWorkspaceProps {
  readonly identityKey: string
  readonly scope: PurchasingBranchScope
  readonly canView: boolean
  readonly canManage: boolean
  readonly canPost: boolean
  readonly canManageInvoices: boolean
  readonly onInvoiceCreated: (invoice: PurchaseInvoiceRecord) => void
  readonly initialReceiptId?: string | null
}

export default function PurchasingReceiptsWorkspace({ identityKey, scope, canView,
  canManage, canPost, canManageInvoices, onInvoiceCreated, initialReceiptId = null }: PurchasingReceiptsWorkspaceProps): React.JSX.Element {
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const [selectedId, setSelectedId] = useState<string | null>(initialReceiptId)
  const [revision, setRevision] = useState(0)
  const [action, setAction] = useState<ReceiptAction>(null)
  const select = (receiptId: string): void => { setSelectedId(receiptId); setAction(null) }
  const updated = (receiptId: string): void => {
    if (!mounted.current) return
    setSelectedId(receiptId)
    setAction(null)
    setRevision((n) => n + 1)
  }
  return <div className="space-y-3">
    {!selectedId && !action && <GoodsReceiptListPanel identityKey={identityKey} scope={scope} canView={canView}
      canManage={canManage} revision={revision}
      onSelect={(item) => select(item.id)}/>}
    {selectedId && !action && <GoodsReceiptDetailPanel identityKey={identityKey} scope={scope}
      receiptId={selectedId} canView={canView} revision={revision}
      onInspect={canManage ? (receipt) => setAction({ kind: 'inspect', receipt }) : undefined}
      onPost={canPost ? (receipt) => setAction({ kind: 'post', receipt }) : undefined}
      onCreateInvoice={canManageInvoices ? (receipt) => setAction({ kind: 'invoice', receipt }) : undefined}
      onClose={() => { setSelectedId(null); setAction(null) }}/>}
    {action && <Suspense fallback={<div role="status" aria-busy="true" className="h-20 animate-pulse rounded-app-md bg-surface-secondary"/>}><section className="space-y-3">
      {action.kind === 'inspect' && canManage &&
        <GoodsReceiptInspectionForm key={`${action.receipt.id}:${action.receipt.version}`}
          scope={scope} receipt={action.receipt} canManage={canManage}
          onSaved={(result) => updated(result.id)} onCancel={() => setAction(null)}/>}
      {action.kind === 'post' && canPost &&
        <GoodsReceiptPostingForm key={`${action.receipt.id}:${action.receipt.version}`}
          scope={scope} receipt={action.receipt} canPost={canPost}
          onSaved={(result) => updated(result.receiptId)} onCancel={() => setAction(null)}/>}
      {action.kind === 'invoice' && canManageInvoices &&
        <PurchaseInvoiceDraftForm key={`${action.receipt.id}:${action.receipt.version}`}
          scope={scope} receipt={action.receipt} canManage={canManageInvoices}
          onSaved={(invoice) => { if (!mounted.current) return; updated(action.receipt.id); onInvoiceCreated(invoice) }}
          onCancel={() => setAction(null)}/>}
    </section></Suspense>}
  </div>
}
