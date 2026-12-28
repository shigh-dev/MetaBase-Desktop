import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/purchasing/components/GoodsReceiptDetailPanel.tsx
import { ArrowLeft, ClipboardCheck, FilePlus, RefreshCw, PackageCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { GoodsReceiptDraftIdRequest, GoodsReceiptDraftRecord } from '../../../../../shared/contracts/goods-receipt-drafts'
import { purchasingApi, purchasingUiButton, purchasingUiCard, usePurchasingRecord } from '../hooks/usePurchasingResources'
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
  const { t, i18n } = useTranslation('purchasing')
  const request: GoodsReceiptDraftIdRequest | null = scope && canView && receiptId ? { ...scope, receiptId } : null
  const { record, loading, error, refresh } = usePurchasingRecord(identityKey, request, purchasingApi.receipt,
    (item, q) => item.id === q.receiptId && item.legalEntityId === q.legalEntityId && item.branchId === q.branchId, revision)
  const orderRequest = record && !loading && !error && scope && canView &&
    (!record.purchaseOrderCode || !record.warehouseName) ? {...scope, orderId: record.purchaseOrderId} : null
  const orderLookup = usePurchasingRecord(identityKey, orderRequest, purchasingApi.order,
    (item, q) => item.id === q.orderId && item.legalEntityId === q.legalEntityId && item.branchId === q.branchId, revision)
  const order = orderLookup.record
  const language = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'
  const labels = {fa:{order:'سفارش خرید',warehouse:'گدام',unit:'واحد'},ps:{order:'د پېرود فرمایش',warehouse:'ګدام',unit:'واحد'},en:{order:'Purchase order',warehouse:'Warehouse',unit:'Unit'}}[language]
  if (!scope || !canView) return <p role="alert">{t('errors.ACCESS_DENIED')}</p>
  return <section className={`${purchasingUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`} aria-label={t('sections.receiptDetails')}>
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">{t('sections.receiptDetails')}</h2>
      <div className="flex gap-2"><button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} onClick={() => { refresh(); orderLookup.refresh() }} disabled={loading} aria-label={t('actions.refresh')} title={t('actions.refresh')}><RefreshCw size={16} aria-hidden="true"/></button>
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} onClick={onClose}><span className="inline-flex items-center gap-2"><ArrowLeft size={16} className="rtl:rotate-180" aria-hidden="true"/>{t('actions.close')}</span></button></div></header>
    <PurchasingWorkflowFeedback loading={loading} error={error}/>
    {!loading && !error && !record && <p>{t('messages.notFound')}</p>}
    {record && !loading && !error && <><div className="grid gap-2 text-sm sm:grid-cols-2">
      <p>{t('fields.receiptCode')}: <strong>{record.receiptCode}</strong></p>
      <p>{t('fields.status')}: {t(`receiptStatuses.${record.status}`)}</p>
      <p className="break-all">{labels.order}: <bdi>{record.purchaseOrderCode ?? order?.orderCode ?? '—'}</bdi></p>
      <p className="break-all">{labels.warehouse}: {record.warehouseName ?? (order?.receivingWarehouseId === record.warehouseId ? order.warehouseName : null) ?? '—'}</p>
      <p>{t('fields.version')}: {record.version}</p>
    </div>
    <div className="mb-pro-table-scroll"><table className="mb-pro-table text-start w-full min-w-[600px] text-[13px]">
      <thead><tr><th className="font-semibold text-xs p-2 text-start">{t('fields.product')}</th><th className="font-semibold text-xs p-2 text-start">{labels.unit}</th>
        <th className="font-semibold text-xs p-2 text-start">{t('fields.physicallyReceived')}</th>
        <th className="font-semibold text-xs p-2 text-start">{t('fields.currencyCode')}</th>
        <th className="font-semibold text-xs p-2 text-start">{t('fields.status')}</th></tr></thead>
      <tbody>{record.lines.map((line) => <tr className="border-t border-line" key={line.id}>
        <td className="p-2 break-all">{line.productName ?? order?.lines.find(item => item.id === line.purchaseOrderLineId)?.productNameSnapshot ?? '—'}{line.variantName && <span> · {line.variantName}</span>}<p className="text-xs text-content-secondary">{line.productCode ?? ''}</p></td><td className="p-2">{line.unitName ?? order?.lines.find(item => item.id === line.purchaseOrderLineId)?.unitNameSnapshot ?? '—'}</td>
        <td className="p-2 mb-pro-number" data-numeric="true" dir="ltr">{formatDisplayScaled(line.physicallyReceivedQuantityScaled, line.quantityScale)}</td>
        <td className="p-2">{line.currencyCode}</td>
        <td className="p-2">{t(`receiptLineStatuses.${line.status}`)}</td>
      </tr>)}</tbody></table></div>
    <div className="flex flex-wrap gap-2">
      {record.status === 'DRAFT' && onInspect && <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`}
        onClick={() => onInspect(record)}><span className="inline-flex items-center gap-2"><ClipboardCheck size={16} aria-hidden="true"/>{t('actions.inspectReceipt')}</span></button>}
      {record.status === 'PENDING_APPROVAL' && onPost && <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`}
        onClick={() => onPost(record)}><span className="inline-flex items-center gap-2"><PackageCheck size={16} aria-hidden="true"/>{t('actions.postReceipt')}</span></button>}
      {record.status === 'POSTED' && onCreateInvoice && <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`}
        onClick={() => onCreateInvoice(record)}><span className="inline-flex items-center gap-2"><FilePlus size={16} aria-hidden="true"/>{t('actions.createInvoice')}</span></button>}
    </div></>}
  </section>
}
