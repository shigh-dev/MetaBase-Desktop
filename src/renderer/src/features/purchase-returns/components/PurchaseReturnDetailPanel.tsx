import { formatDisplayScaled, formatDocumentMoney } from '../../../lib/number-format'
import { UiTable, UiTableHead, UiTh, UiTd, UiCellText } from '../../../components/ui/UiTable'
// src/renderer/src/features/purchase-returns/components/PurchaseReturnDetailPanel.tsx
import PrintButton from "../../printing/components/PrintButton"
import PartyEvidencePicker from "../../parties/components/PartyEvidencePicker"
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { X, RefreshCw, Pencil, ShieldCheck, ClipboardList } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PurchaseReturnRecord } from '../../../../../shared/contracts/purchase-returns'
import { purchaseReturnUiButton, purchaseReturnUiCard } from
  '../hooks/usePurchaseReturnResources'
import type { PurchaseReturnScope } from '../hooks/usePurchaseReturnResources'
import PurchaseReturnWorkflowFeedback from './PurchaseReturnWorkflowFeedback'
import PurchaseReturnLifecyclePanel from './PurchaseReturnLifecyclePanel'
const PurchaseReturnReadinessPanel = lazy(() => import('./PurchaseReturnReadinessPanel'))
const PurchaseReturnIntegrityPanel = lazy(() => import('./PurchaseReturnIntegrityPanel'))

export interface PurchaseReturnDetailPanelProps {
  readonly identityKey: string
  readonly scope: PurchaseReturnScope | null
  readonly returnId: string | null
  readonly canView: boolean
  readonly canManage: boolean
  readonly canApprove: boolean
  readonly canConfirmLocal?: boolean
  readonly canPost: boolean
  readonly canCheckStock: boolean
  readonly canCheckCredit: boolean
  readonly canCheckIntegrity: boolean
  readonly revision?: number
  readonly detail: { readonly record: PurchaseReturnRecord | null; readonly loading: boolean; readonly error: string | null; readonly refresh: () => void }
  readonly onBusyChange?: (busy: boolean) => void
  readonly onEdit?: () => void
  readonly onClose: () => void
  readonly onUpdated: () => void
}

export default function PurchaseReturnDetailPanel({ identityKey, scope, returnId, canView,
  canManage, canApprove, canConfirmLocal = false, canPost, canCheckStock, canCheckCredit, canCheckIntegrity,
  revision = 0, detail, onEdit, onClose, onUpdated, onBusyChange }: PurchaseReturnDetailPanelProps): React.JSX.Element {
  const { t, i18n } = useTranslation('purchaseReturns')
  const language = (i18n.resolvedLanguage ?? i18n.language).split('-')[0]
  const moneyLabels = language === 'fa' || language === 'prs' || language === 'dr' ?
    { gross: 'مبلغ اولیه', discount: 'تخفیف', tax: 'مالیات', total: 'مبلغ برگشت', minor: 'مبالغ به واحد خرد ارز'  } : language === 'ps' ?
    { gross: 'لومړنی مبلغ', discount: 'تخفیف', tax: 'مالیه', total: 'د بېرته ستنولو مبلغ', minor: 'مبلغونه د اسعارو په کوچني واحد کې'  } :
    { gross: 'Gross', discount: 'Discount', tax: 'Tax', total: 'Return amount', minor: 'Amounts in currency minor units'  }
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const [section, setSection] = useState<'readiness' | 'integrity' | null>(null)
  const [busy, setBusy] = useState(false)
  const lock = (value: boolean) => { if (mounted.current) { setBusy(value); onBusyChange?.(value) } }
  const readinessOperation = { onBusyChange: lock }
  const { loading, error, refresh } = detail
  const record = canView && scope && detail.record?.id === returnId && detail.record.legalEntityId === scope.legalEntityId &&
    detail.record.branchId === scope.branchId ? detail.record : null
  if (!canView || !scope) return <p role="alert">{t('errors.ACCESS_DENIED')}</p>
  if (!returnId) return <></>
  return <section className="min-w-0 mb-pro-surface space-y-2.5">
    <div className={`${purchaseReturnUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t('sections.detail', { defaultValue: 'Return details' })}</h2>
        <div className="flex gap-2"><button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-8! py-1!`}
          disabled={loading || !canView || busy} onClick={() => { setSection(null); refresh() }}>
          <RefreshCw size={16} aria-hidden className="inline me-2"/>{t('actions.refresh')}</button>
          <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-8! py-1!`} disabled={busy} onClick={onClose}>
            <X size={16} aria-hidden className="inline me-2"/>{t('actions.close')}</button></div>
      </div>
      <PurchaseReturnWorkflowFeedback loading={loading} error={error}/>
      {!loading && !error && !record && <p>{t('messages.notFound', { defaultValue: 'Return not found' })}</p>}
      {record && <div className="min-w-0 mb-pro-surface space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>{record.returnCode}</strong>{record.status==="POSTED"&&<div className="flex gap-1"><PrintButton source={{...scope,documentType:"trade-returns.purchase",documentId:record.id}} disabled={busy}/><PartyEvidencePicker key={record.id} scope={scope} kind="PURCHASE_RETURN" documentId={record.id} canWrite={canManage} disabled={busy}/></div>}
          {canManage && onEdit && record.status === 'DRAFT' &&
            <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-8! py-1!`} disabled={busy} onClick={onEdit}>
              <Pencil size={16} aria-hidden className="inline me-2"/>{t('actions.edit')}</button>}
        </div>
        <p className="text-sm">{t('fields.status', { defaultValue: 'Status' })}: {t(`statuses.${record.status}`, { defaultValue: record.status })}</p>
        <p className="break-all text-xs">{t('fields.invoiceId', { defaultValue: 'Original invoice' })}: {record.originalInvoiceCode??'—'}</p>
        <p className="text-sm">{record.supplierNameSnapshot}</p>
        <UiTable density="compact" bounded label={t('sections.returns')}>
<UiTableHead><tr><UiTh>{t('fields.product',{defaultValue:'Product'})}</UiTh><UiTh align="end">{t('fields.quantity',{defaultValue:'Quantity'})}</UiTh><UiTh align="end">{moneyLabels.total}</UiTh></tr></UiTableHead>
<tbody>{record.lines.map(line=><tr key={line.id}><UiTd><UiCellText value={line.productNameSnapshot}/></UiTd><UiTd numeric><bdi dir="ltr" className="mb-pro-number">{formatDisplayScaled(line.returnedQuantityScaled,line.quantityScale)}</bdi></UiTd><UiTd numeric><bdi dir="ltr" className="mb-pro-number">{formatDocumentMoney(line.lineTotalMinor,line.currencyCode,record.currencyMinorUnits??{},moneyLabels.minor)}</bdi></UiTd></tr>)}</tbody></UiTable>
        <UiTable density="compact" label={moneyLabels.total}>
<UiTableHead><tr><UiTh>{t('fields.currency',{defaultValue:'Currency'})}</UiTh><UiTh align="end">{moneyLabels.gross}</UiTh><UiTh align="end">{moneyLabels.discount}</UiTh><UiTh align="end">{moneyLabels.tax}</UiTh><UiTh align="end">{moneyLabels.total}</UiTh></tr></UiTableHead>
<tbody>{record.currencyTotals.map(total=><tr key={total.currencyCode}><UiTd><bdi dir="ltr" className="mb-pro-number">{total.currencyCode}</bdi></UiTd><UiTd numeric><bdi dir="ltr" className="mb-pro-number">{formatDocumentMoney(total.grossMinor,total.currencyCode,record.currencyMinorUnits??{},moneyLabels.minor)}</bdi></UiTd><UiTd numeric><bdi dir="ltr" className="mb-pro-number">{formatDocumentMoney(total.discountMinor,total.currencyCode,record.currencyMinorUnits??{},moneyLabels.minor)}</bdi></UiTd><UiTd numeric><bdi dir="ltr" className="mb-pro-number">{formatDocumentMoney(total.taxMinor,total.currencyCode,record.currencyMinorUnits??{},moneyLabels.minor)}</bdi></UiTd><UiTd numeric><bdi dir="ltr" className="mb-pro-number">{formatDocumentMoney(total.totalMinor,total.currencyCode,record.currencyMinorUnits??{},moneyLabels.minor)}</bdi></UiTd></tr>)}</tbody></UiTable>
      </div>}
    </div>
    {record && scope && !loading && !error && <>
      <PurchaseReturnLifecyclePanel key={`${record.id}:${record.version}`} scope={scope}
        record={record} canManage={canManage} canApprove={canApprove} canConfirmLocal={canConfirmLocal} canPost={canPost} disabled={section === 'readiness'} onBusyChange={lock}
        onUpdated={() => { setSection(null); onUpdated() }}/>
      <div className="flex flex-wrap gap-2">
        {(canCheckStock || canCheckCredit) && <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-8! py-1!`} disabled={busy} aria-expanded={section === 'readiness'} onClick={() => setSection(value => value === 'readiness' ? null : 'readiness')}><ClipboardList size={17} aria-hidden className="inline me-2"/>{t('sections.readiness')}</button>}
        {canCheckIntegrity && <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-8! py-1!`} disabled={busy} aria-expanded={section === 'integrity'} onClick={() => setSection(value => value === 'integrity' ? null : 'integrity')}><ShieldCheck size={17} aria-hidden className="inline me-2"/>{t('sections.integrity')}</button>}
      </div>
      <Suspense fallback={<p role="status">{t('messages.loading')}</p>}>
        {section === 'readiness' && (canCheckStock || canCheckCredit) && <PurchaseReturnReadinessPanel key={`${record.id}:${record.version}`} identityKey={identityKey} scope={scope} record={record}
          canCheckStock={canCheckStock} canCheckCredit={canCheckCredit} {...readinessOperation} onUpdated={() => { if (mounted.current) { setSection(null); onUpdated() } }}/>}
        {section === 'integrity' && canCheckIntegrity && <PurchaseReturnIntegrityPanel key={`${record.id}:${revision}`} identityKey={identityKey} scope={scope} record={record} canCheck={canCheckIntegrity}/>}
      </Suspense>
    </>}
  </section>
}
