// src/renderer/src/features/purchasing/components/PurchaseOrderDetailPanel.tsx
import { useTranslation } from 'react-i18next'
import type { PurchaseOrderIdRequest, PurchaseOrderRecord } from '../../../../../shared/contracts/purchase-orders'
import { purchasingApi, purchasingUiButton, purchasingUiCard, formatPurchaseScaled, usePurchasingRecord } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'
import { findPresetUnit } from '../../../../../shared/contracts/product-presets'

export interface PurchaseOrderDetailPanelProps {
  readonly identityKey: string
  readonly scope: PurchasingBranchScope | null
  readonly orderId: string | null
  readonly canView: boolean
  readonly canManage: boolean
  readonly onEdit?: (order: PurchaseOrderRecord) => void
  readonly onClose: () => void
  readonly onLoaded?: (order: PurchaseOrderRecord) => void
  readonly revision?: number
}

export default function PurchaseOrderDetailPanel({ identityKey, scope, orderId,
  canView, canManage, onEdit, onClose, revision = 0 }: PurchaseOrderDetailPanelProps) {
  const { t, i18n } = useTranslation('purchasing')
  const lang = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'
  const text = {fa:{supplier:'فروشنده',warehouse:'گدام مقصد',date:'تاریخ سفارش',unit:'واحد',received:'دریافت‌شده',total:'مجموع'},ps:{supplier:'پلورونکی',warehouse:'د مقصد ګدام',date:'د فرمایش نېټه',unit:'واحد',received:'ترلاسه شوي',total:'مجموعه'},en:{supplier:'Supplier',warehouse:'Receiving warehouse',date:'Order date',unit:'Unit',received:'Received',total:'Total'}}[lang]
  const date = (value: string) => new Date(value).toLocaleDateString(lang === 'en' ? 'en-GB' : lang === 'ps' ? 'ps-AF' : 'fa-AF')
  const request: PurchaseOrderIdRequest | null = scope && canView && orderId ? { ...scope, orderId } : null
  const { record, loading, error, refresh } = usePurchasingRecord(identityKey, request,
    purchasingApi.order, (item, q) => item.id === q.orderId &&
      item.legalEntityId === q.legalEntityId && item.branchId === q.branchId, revision)
  if (!scope || !canView) return <p role="alert">{t('errors.ACCESS_DENIED')}</p>
  return <section className={`${purchasingUiCard} space-y-4`} aria-label={t('sections.orderDetails')}>
    <header className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">{t('sections.orderDetails')}</h2>
      <div className="flex gap-2"><button type="button" className={purchasingUiButton} disabled={loading} onClick={refresh}>{t('actions.refresh')}</button>
        <button type="button" className={purchasingUiButton} onClick={onClose}>{t('actions.close')}</button></div></header>
    <PurchasingWorkflowFeedback loading={loading} error={error}/>
    {!loading && !error && !record && <p>{t('messages.notFound')}</p>}
    {record && <><div className="grid gap-2 text-sm sm:grid-cols-2">
      <p>{t('fields.orderCode')}: <strong>{record.orderCode}</strong></p>
      <p>{t('fields.status')}: {t(`orderStatuses.${record.status}`)}</p>
      <p>{text.supplier}: {record.supplierName ?? '—'}</p>
      <p>{text.warehouse}: {record.warehouseName ?? '—'}</p>
      <p>{text.date}: {date(record.orderDate)}</p>
      <p>{t('fields.description')}: {record.description ?? '—'}</p>
      <p>{t('fields.allowPartialDelivery')}: {t(record.allowPartialDelivery ? 'messages.yes' : 'messages.no')}</p>
    </div>
    <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-start text-sm">
      <thead><tr><th className="p-2 text-start">{t('fields.product')}</th><th className="p-2 text-start">{t('fields.quantity')}</th>
        <th className="p-2 text-start">{text.unit}</th><th className="p-2 text-start">{text.received}</th><th className="p-2 text-start">{t('fields.unitPrice')}</th><th className="p-2 text-start">{t('fields.currencyCode')}</th>
        <th className="p-2 text-start">{text.total}</th></tr></thead>
      <tbody>{record.lines.map((line) => <tr key={line.id} className="border-t border-line">
        <td className="p-2">{line.productNameSnapshot}{line.variantNameSnapshot && <span> · {line.variantNameSnapshot}</span>}<p className="text-xs text-content-secondary"><bdi>{line.productCodeSnapshot}</bdi></p></td>
        <td className="p-2" dir="ltr">{formatPurchaseScaled(line.orderedQuantityScaled, line.quantityScale)}</td>
        <td className="p-2">{findPresetUnit(line.unitCodeSnapshot)?.names[lang] ?? line.unitNameSnapshot ?? '—'}</td>
        <td className="p-2" dir="ltr">{formatPurchaseScaled(line.receivedQuantityScaled, line.quantityScale)}</td>
        <td className="p-2" dir="ltr">{formatPurchaseScaled(line.unitPriceScaled, line.unitPriceScale)}</td>
        <td className="p-2">{line.currencyCode}</td>
        <td className="p-2 font-mono" dir="ltr">{formatPurchaseScaled(line.lineTotalMinor, record.currencyMinorUnits?.[line.currencyCode] ?? -1)}</td>
      </tr>)}</tbody></table></div>
    <section className={purchasingUiCard}><h3 className="font-semibold">{text.total}</h3>
      {record.currencyTotalsSnapshot.map(total => <div key={total.currencyCode} className="mt-2 flex items-center justify-between"><span>{total.currencyCode}</span><bdi className="font-semibold">{formatPurchaseScaled(total.totalMinor, record.currencyMinorUnits?.[total.currencyCode] ?? -1)}</bdi></div>)}
    </section>
    {canManage && onEdit && record.status === 'DRAFT' && <button type="button" className={purchasingUiButton}
      onClick={() => onEdit(record)}>{t('actions.editDraft')}</button>}</>}
  </section>
}
