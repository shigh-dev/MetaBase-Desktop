// src/renderer/src/features/purchasing/components/PurchasingOrdersWorkspace.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PurchaseOrderRecord } from '../../../../../shared/contracts/purchase-orders'
import type { GoodsReceiptDraftRecord } from '../../../../../shared/contracts/goods-receipt-drafts'
import { purchasingApi, purchasingUiButton, usePurchasingRecord } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchaseOrderListPanel from './PurchaseOrderListPanel'
import PurchaseOrderDetailPanel from './PurchaseOrderDetailPanel'
import PurchaseOrderDraftForm from './PurchaseOrderDraftForm'
import PurchaseOrderLifecyclePanel from './PurchaseOrderLifecyclePanel'
import GoodsReceiptDraftForm from './GoodsReceiptDraftForm'

type Editor = 'create' | 'edit' | 'receipt' | null

export interface PurchasingOrdersWorkspaceProps {
  readonly identityKey: string
  readonly scope: PurchasingBranchScope
  readonly canView: boolean
  readonly canManage: boolean
  readonly canApprove: boolean
  readonly canManageReceipts: boolean
  readonly onReceiptCreated: (receipt: GoodsReceiptDraftRecord) => void
}

export default function PurchasingOrdersWorkspace({ identityKey, scope, canView,
  canManage, canApprove, canManageReceipts, onReceiptCreated }: PurchasingOrdersWorkspaceProps): React.JSX.Element {
  const { t } = useTranslation('purchasing')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editor, setEditor] = useState<Editor>(null)
  const [revision, setRevision] = useState(0)
  const request = canView && selectedId ? { ...scope, orderId: selectedId } : null
  const { record, loading, error } = usePurchasingRecord(identityKey, request,
    purchasingApi.order, (item, query) => item.id === query.orderId &&
      item.legalEntityId === query.legalEntityId && item.branchId === query.branchId, revision)
  const afterSave = (order: PurchaseOrderRecord): void => {
    if (order.legalEntityId !== scope.legalEntityId || order.branchId !== scope.branchId) return
    setSelectedId(order.id)
    setEditor(null)
    setRevision((number) => number + 1)
  }
  const close = (): void => setEditor(null)
  return <div className="space-y-4">
    <div hidden={editor !== null}>
    <PurchaseOrderListPanel identityKey={identityKey} scope={scope} canView={canView}
      canManage={canManage} revision={revision}
      onSelect={(summary) => { setSelectedId(summary.id); close() }}
      onCreate={canManage ? () => { setSelectedId(null); setEditor('create') } : undefined}/>
    </div>
    {!editor && selectedId && <PurchaseOrderDetailPanel identityKey={identityKey} scope={scope}
      orderId={selectedId} canView={canView} canManage={canManage} revision={revision}
      onEdit={canManage ? () => setEditor('edit') : undefined}
      onClose={() => { setSelectedId(null); close() }}/>}
    {!editor && selectedId && error && <p role="alert">{t(error)}</p>}
    {!editor && selectedId && loading && <p aria-live="polite">{t('messages.loading')}</p>}
    {!editor && record && !loading && (canManage || canApprove) &&
      <PurchaseOrderLifecyclePanel key={`${record.id}:${record.version}`} scope={scope}
        order={record} canManage={canManage} canApprove={canApprove} onSaved={afterSave}/>}
    {!editor && record && !loading && canManageReceipts &&
      ['APPROVED', 'SENT', 'PARTIALLY_RECEIVED'].includes(record.status) &&
      <button type="button" className={purchasingUiButton} onClick={() => setEditor('receipt')}>
        {t('actions.createReceipt')}
      </button>}
    {editor === 'create' && canManage &&
      <PurchaseOrderDraftForm identityKey={`${identityKey}:create`} scope={scope}
        canManage={canManage} onSaved={afterSave} onCancel={close}/>}
    {editor === 'edit' && canManage && record && record.status === 'DRAFT' &&
      <PurchaseOrderDraftForm key={`${record.id}:${record.version}`} identityKey={`${identityKey}:edit:${record.id}`}
        scope={scope} initial={record} canManage={canManage} onSaved={afterSave} onCancel={close}/>}
    {editor === 'receipt' && canManageReceipts && record &&
      <GoodsReceiptDraftForm key={record.id} scope={scope} order={record}
        canManage={canManageReceipts} onCancel={close}
        onSaved={(receipt) => { close(); onReceiptCreated(receipt); setRevision((n) => n + 1) }}/>}
  </div>
}
