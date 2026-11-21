// src\renderer\src\features\purchasing\components\GoodsReceiptDetailPanel.tsx
import { useTranslation } from 'react-i18next'
import type { GoodsReceiptDraftIdRequest, GoodsReceiptDraftRecord } from '../../../../../shared/contracts/goods-receipt-drafts'
import { formatPurchaseScaled, purchasingApi, purchasingUiButton, purchasingUiCard, usePurchasingRecord } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'

export interface GoodsReceiptDetailPanelProps {
  readonly identityKey: string
  readonly scope: PurchasingBranchScope | null
  readonly receiptId: string | null
  readonly canView: boolean
  readonly revision?: number
  readonly onInspect?: (receipt: GoodsReceiptDraftRecord) => void
  readonly onPost?: (receipt: GoodsReceiptDraftRecord) => void
  readonly onCreateInvoice?: (receipt: GoodsReceiptDraftRecord) => void
  readonly onClose: () => void
}

export default function GoodsReceiptDetailPanel({ identityKey, scope, receiptId, canView,
  revision = 0, onInspect, onPost, onCreateInvoice, onClose }: GoodsReceiptDetailPanelProps) {
  const { t } = useTranslation('purchasing')
  const request: GoodsReceiptDraftIdRequest | null = scope && canView && receiptId ? { ...scope, receiptId } : null
  const { record, loading, error, refresh } = usePurchasingRecord(identityKey, request, purchasingApi.receipt,
    (item, q) => item.id === q.receiptId && item.legalEntityId === q.legalEntityId && item.branchId === q.branchId, revision)
  if (!scope || !canView) return <p role="alert">{t('errors.ACCESS_DENIED')}</p>
  return <section className={`${purchasingUiCard} space-y-4`} aria-label={t('sections.receiptDetails')}>
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">{t('sections.receiptDetails')}</h2>
      <div className="flex gap-2"><button type="button" className={purchasingUiButton} onClick={refresh} disabled={loading}>{t('actions.refresh')}</button>
        <button type="button" className={purchasingUiButton} onClick={onClose}>{t('actions.close')}</button></div></header>
    <PurchasingWorkflowFeedback loading={loading} error={error}/>
    {!loading && !error && !record && <p>{t('messages.notFound')}</p>}
    {record && <><div className="grid gap-2 text-sm sm:grid-cols-2">
      <p>{t('fields.receiptCode')}: <strong>{record.receiptCode}</strong></p>
      <p>{t('fields.status')}: {t(`receiptStatuses.${record.status}`)}</p>
      <p className="break-all">{t('fields.purchaseOrderId')}: {record.purchaseOrderId}</p>
      <p className="break-all">{t('fields.warehouseId')}: {record.warehouseId}</p>
      <p>{t('fields.version')}: {record.version}</p>
    </div>
    <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-sm">
      <thead><tr><th className="p-2 text-start">{t('fields.productId')}</th>
        <th className="p-2 text-start">{t('fields.physicallyReceived')}</th>
        <th className="p-2 text-start">{t('fields.currencyCode')}</th>
        <th className="p-2 text-start">{t('fields.status')}</th></tr></thead>
      <tbody>{record.lines.map((line) => <tr className="border-t border-line" key={line.id}>
        <td className="p-2 break-all">{line.productId}</td>
        <td className="p-2" dir="ltr">{formatPurchaseScaled(line.physicallyReceivedQuantityScaled, line.quantityScale)}</td>
        <td className="p-2">{line.currencyCode}</td>
        <td className="p-2">{t(`receiptLineStatuses.${line.status}`)}</td>
      </tr>)}</tbody></table></div>
    <div className="flex flex-wrap gap-2">
      {record.status === 'DRAFT' && onInspect && <button type="button" className={purchasingUiButton}
        onClick={() => onInspect(record)}>{t('actions.inspectReceipt')}</button>}
      {record.status === 'PENDING_APPROVAL' && onPost && <button type="button" className={purchasingUiButton}
        onClick={() => onPost(record)}>{t('actions.postReceipt')}</button>}
      {record.status === 'POSTED' && onCreateInvoice && <button type="button" className={purchasingUiButton}
        onClick={() => onCreateInvoice(record)}>{t('actions.createInvoice')}</button>}
    </div></>}
  </section>
}
