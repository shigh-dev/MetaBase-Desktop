import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/purchasing/components/PurchaseOrderDetailPanel.tsx
import { useTranslation } from 'react-i18next'
import { ArrowLeft, Pencil, RefreshCw } from 'lucide-react'
import type { PurchaseOrderRecord } from '../../../../../shared/contracts/purchase-orders'
import { purchasingUiButton, purchasingUiCard } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'
import PurchaseOrderTotalsPanel from './PurchaseOrderTotalsPanel'
import { findPresetUnit } from '../../../../../shared/contracts/product-presets'

export interface PurchaseOrderDetailPanelProps {
  readonly scope: PurchasingBranchScope | null
  readonly record: PurchaseOrderRecord | null
  readonly loading: boolean
  readonly error: string | null
  readonly refresh: () => void
  readonly canView: boolean
  readonly canManage: boolean
  readonly onEdit?: (order: PurchaseOrderRecord) => void
  readonly onClose: () => void
}

export default function PurchaseOrderDetailPanel({ scope, record, loading, error, refresh,
  canView, canManage, onEdit, onClose }: PurchaseOrderDetailPanelProps) {
  const { t, i18n } = useTranslation('purchasing')
  const lang = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'
  const text = {fa:{supplier:'فروشنده',warehouse:'گدام مقصد',date:'تاریخ سفارش',unit:'واحد',received:'دریافت‌شده',total:'مجموع'},ps:{supplier:'پلورونکی',warehouse:'د مقصد ګدام',date:'د فرمایش نېټه',unit:'واحد',received:'ترلاسه شوي',total:'مجموعه'},en:{supplier:'Supplier',warehouse:'Receiving warehouse',date:'Order date',unit:'Unit',received:'Received',total:'Total'}}[lang]
  const date = (value: string) => new Date(value).toLocaleDateString(lang === 'en' ? 'en-GB' : lang === 'ps' ? 'ps-AF' : 'fa-AF')
  if (!scope || !canView || (record && (record.legalEntityId !== scope.legalEntityId || record.branchId !== scope.branchId))) return <p role="alert">{t('errors.ACCESS_DENIED')}</p>
  return <section className={`${purchasingUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`} aria-label={t('sections.orderDetails')}>
    <header className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">{t('sections.orderDetails')}</h2>
      <div className="flex gap-2"><button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={loading} onClick={refresh} title={t('actions.refresh')} aria-label={t('actions.refresh')}><RefreshCw size={16} aria-hidden="true"/></button>
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} onClick={onClose}><span className="inline-flex items-center gap-2"><ArrowLeft size={16} className="rtl:rotate-180" aria-hidden="true"/>{t('actions.close')}</span></button></div></header>
    <PurchasingWorkflowFeedback loading={loading} error={error}/>
    {!loading && !error && !record && <p>{t('messages.notFound')}</p>}
    {record && !loading && !error && <><div className="grid gap-2 text-sm sm:grid-cols-2">
      <p>{t('fields.orderCode')}: <strong>{record.orderCode}</strong></p>
      <p>{t('fields.status')}: {t(`orderStatuses.${record.status}`)}</p>
      <p>{text.supplier}: {record.supplierName ?? '—'}</p>
      <p>{text.warehouse}: {[...new Set(record.lines.map(line=>line.warehouseName??record.warehouseName).filter(Boolean))].join(' · ')||'—'}</p>
      <p>{text.date}: {date(record.orderDate)}</p>
      <p>{t('fields.description')}: {record.description ?? '—'}</p>
      <p>{t('fields.allowPartialDelivery')}: {t(record.allowPartialDelivery ? 'messages.yes' : 'messages.no')}</p>
    </div>
    <div className="mb-pro-table-scroll"><table className="mb-pro-table w-full min-w-[680px] text-start text-[13px]">
      <thead><tr><th className="font-semibold text-xs p-2 text-start">{t('fields.product')}</th><th className="font-semibold text-xs p-2 text-start">{t('fields.quantity')}</th>
        <th className="font-semibold text-xs p-2 text-start">{text.warehouse}</th><th className="font-semibold text-xs p-2 text-start">{text.unit}</th><th className="font-semibold text-xs p-2 text-start">{text.received}</th><th className="font-semibold text-xs p-2 text-start">{t('fields.unitPrice')}</th><th className="font-semibold text-xs p-2 text-start">{t('fields.currencyCode')}</th>
        <th className="font-semibold text-xs p-2 text-start">{text.total}</th></tr></thead>
      <tbody>{record.lines.map((line) => <tr key={line.id} className="border-t border-line">
        <td className="p-2">{line.productNameSnapshot}{line.variantNameSnapshot && <span> · {line.variantNameSnapshot}</span>}<p className="text-xs text-content-secondary"><bdi>{line.productCodeSnapshot}</bdi></p></td>
        <td className="p-2 mb-pro-number" data-numeric="true" dir="ltr">{formatDisplayScaled(line.orderedQuantityScaled, line.quantityScale)}</td>
        <td className="p-2">{line.warehouseName??record.warehouseName??'—'}</td><td className="p-2">{findPresetUnit(line.unitCodeSnapshot)?.names[lang] ?? line.unitNameSnapshot ?? '—'}</td>
        <td className="p-2 mb-pro-number" data-numeric="true" dir="ltr">{formatDisplayScaled(line.receivedQuantityScaled, line.quantityScale)}</td>
        <td className="p-2 mb-pro-number" data-numeric="true" dir="ltr">{formatDisplayScaled(line.unitPriceScaled, line.unitPriceScale)}</td>
        <td className="p-2">{line.currencyCode}</td>
        <td className="p-2 font-mono mb-pro-number" data-numeric="true" dir="ltr">{formatDisplayScaled(line.lineTotalMinor, record.currencyMinorUnits?.[line.currencyCode] ?? -1)}</td>
      </tr>)}</tbody></table></div>
    <PurchaseOrderTotalsPanel order={record}/>
    {canManage && onEdit && record.status === 'DRAFT' && <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`}
      onClick={() => onEdit(record)}><span className="inline-flex items-center gap-2"><Pencil size={16} aria-hidden="true"/>{t('actions.editDraft')}</span></button>}</>}
  </section>
}
