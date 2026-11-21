// src\renderer\src\features\purchasing\components\PurchasingReceiptsWorkspace.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { GoodsReceiptDraftRecord } from '../../../../../shared/contracts/goods-receipt-drafts'
import type { PurchaseInvoiceRecord } from '../../../../../shared/contracts/purchase-invoices'
import { purchasingUiButton } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import GoodsReceiptListPanel from './GoodsReceiptListPanel'
import GoodsReceiptDetailPanel from './GoodsReceiptDetailPanel'
import GoodsReceiptInspectionForm from './GoodsReceiptInspectionForm'
import GoodsReceiptPostingForm from './GoodsReceiptPostingForm'
import PurchaseInvoiceDraftForm from './PurchaseInvoiceDraftForm'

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
  const { t } = useTranslation('purchasing')
  const [selectedId, setSelectedId] = useState<string | null>(initialReceiptId)
  const [revision, setRevision] = useState(0)
  const [action, setAction] = useState<ReceiptAction>(null)
  const select = (receiptId: string): void => { setSelectedId(receiptId); setAction(null) }
  const updated = (receiptId: string): void => {
    setSelectedId(receiptId)
    setAction(null)
    setRevision((n) => n + 1)
  }
  return <div className="space-y-4">
    <GoodsReceiptListPanel identityKey={identityKey} scope={scope} canView={canView}
      canManage={canManage} revision={revision}
      onSelect={(item) => select(item.id)}/>
    {selectedId && <GoodsReceiptDetailPanel identityKey={identityKey} scope={scope}
      receiptId={selectedId} canView={canView} revision={revision}
      onInspect={canManage ? (receipt) => setAction({ kind: 'inspect', receipt }) : undefined}
      onPost={canPost ? (receipt) => setAction({ kind: 'post', receipt }) : undefined}
      onCreateInvoice={canManageInvoices ? (receipt) => setAction({ kind: 'invoice', receipt }) : undefined}
      onClose={() => { setSelectedId(null); setAction(null) }}/>}
    {action && <section className="space-y-3" aria-label={t('sections.workflow')}>
      <button className={purchasingUiButton} type="button" onClick={() => setAction(null)}>
        {t('actions.close')}
      </button>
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
          onSaved={(invoice) => { setAction(null); onInvoiceCreated(invoice) }}
          onCancel={() => setAction(null)}/>}
    </section>}
  </div>
}
