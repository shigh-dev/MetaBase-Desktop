// src/renderer/src/features/purchase-returns/components/PurchaseReturnDetailPanel.tsx
import { useTranslation } from 'react-i18next'
import { purchaseReturnApi, usePurchaseReturnRecord,
  purchaseReturnUiButton, purchaseReturnUiCard, formatPurchaseReturnScaled } from
  '../hooks/usePurchaseReturnResources'
import type { PurchaseReturnScope } from '../hooks/usePurchaseReturnResources'
import PurchaseReturnWorkflowFeedback from './PurchaseReturnWorkflowFeedback'
import PurchaseReturnLifecyclePanel from './PurchaseReturnLifecyclePanel'
import PurchaseReturnReadinessPanel from './PurchaseReturnReadinessPanel'
import PurchaseReturnIntegrityPanel from './PurchaseReturnIntegrityPanel'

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
  readonly onEdit?: () => void
  readonly onClose: () => void
  readonly onUpdated: () => void
}

export default function PurchaseReturnDetailPanel({ identityKey, scope, returnId, canView,
  canManage, canApprove, canConfirmLocal = false, canPost, canCheckStock, canCheckCredit, canCheckIntegrity,
  revision = 0, onEdit, onClose, onUpdated }: PurchaseReturnDetailPanelProps): React.JSX.Element {
  const { t, i18n } = useTranslation('purchaseReturns')
  const language = (i18n.resolvedLanguage ?? i18n.language).split('-')[0]
  const moneyLabels = language === 'fa' || language === 'prs' || language === 'dr' ?
    { gross: 'مبلغ اولیه', discount: 'تخفیف', tax: 'مالیات', total: 'مبلغ برگشت', minor: 'مبالغ به واحد خرد ارز'  } : language === 'ps' ?
    { gross: 'لومړنی مبلغ', discount: 'تخفیف', tax: 'مالیه', total: 'د بېرته ستنولو مبلغ', minor: 'مبلغونه د اسعارو په کوچني واحد کې'  } :
    { gross: 'Gross', discount: 'Discount', tax: 'Tax', total: 'Return amount', minor: 'Amounts in currency minor units'  }
  const request = canView && scope && returnId ? { ...scope, returnId } : null
  const { record, loading, error, refresh } = usePurchaseReturnRecord(
    identityKey, request, purchaseReturnApi.get,
    (value, q) => value.id === q.returnId && value.legalEntityId === q.legalEntityId &&
      value.branchId === q.branchId, revision
  )
  if (!returnId) return <></>
  return <section className="space-y-4">
    <div className={`${purchaseReturnUiCard} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t('sections.detail', { defaultValue: 'Return details' })}</h2>
        <div className="flex gap-2"><button type="button" className={purchaseReturnUiButton}
          disabled={loading || !canView} onClick={refresh}>
          {t('actions.refresh', { defaultValue: 'Refresh' })}</button>
          <button type="button" className={purchaseReturnUiButton} onClick={onClose}>
            {t('actions.close', { defaultValue: 'Close' })}</button></div>
      </div>
      <PurchaseReturnWorkflowFeedback loading={loading} error={error}/>
      {!loading && !error && !record && <p>{t('messages.notFound', { defaultValue: 'Return not found' })}</p>}
      {record && <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>{record.returnCode}</strong>
          {canManage && onEdit && record.status === 'DRAFT' &&
            <button type="button" className={purchaseReturnUiButton} onClick={onEdit}>
              {t('actions.edit', { defaultValue: 'Edit draft' })}</button>}
        </div>
        <p className="text-sm">{t('fields.status', { defaultValue: 'Status' })}: {t(`statuses.${record.status}`, { defaultValue: record.status })}</p>
        <p className="break-all text-xs">{t('fields.invoiceId', { defaultValue: 'Original invoice' })}: {record.originalInvoiceCode??'—'}</p>
        <p className="text-sm">{record.supplierNameSnapshot}</p>
        <ul className="divide-y divide-line">{record.lines.map((line) => <li key={line.id} className="py-2 text-sm">
          <strong>{line.productNameSnapshot}</strong>
          <p>{formatPurchaseReturnScaled(line.returnedQuantityScaled, line.quantityScale)}
            {' · '}{line.currencyCode} {formatPurchaseReturnScaled(line.lineTotalMinor,record.currencyMinorUnits?.[line.currencyCode]??-1)}</p>
        </li>)}</ul>
        <ul className="text-sm">{record.currencyTotals.map((total) =>
          <li key={total.currencyCode} className="space-y-1 py-2">
            <div>{moneyLabels.gross}: {formatPurchaseReturnScaled(total.grossMinor,record.currencyMinorUnits?.[total.currencyCode]??-1)} {total.currencyCode}</div>
            <div>{moneyLabels.discount}: {formatPurchaseReturnScaled(total.discountMinor,record.currencyMinorUnits?.[total.currencyCode]??-1)} {total.currencyCode}</div>
            <div>{moneyLabels.tax}: {formatPurchaseReturnScaled(total.taxMinor,record.currencyMinorUnits?.[total.currencyCode]??-1)} {total.currencyCode}</div>
            <strong>{moneyLabels.total}: {formatPurchaseReturnScaled(total.totalMinor,record.currencyMinorUnits?.[total.currencyCode]??-1)} {total.currencyCode}</strong>
          </li>)}</ul>
      </div>}
    </div>
    {record && scope && <>
      <PurchaseReturnLifecyclePanel key={`${record.id}:${record.version}`} scope={scope}
        record={record} canManage={canManage} canApprove={canApprove} canConfirmLocal={canConfirmLocal} canPost={canPost}
        onUpdated={() => { refresh(); onUpdated() }}/>
      <PurchaseReturnReadinessPanel identityKey={identityKey} scope={scope} record={record}
        canCheckStock={canCheckStock} canCheckCredit={canCheckCredit} onUpdated={()=>{refresh();onUpdated()}}/>
      <PurchaseReturnIntegrityPanel key={`${record.id}:${revision}`} identityKey={identityKey} scope={scope} record={record}
        canCheck={canCheckIntegrity}/>
    </>}
  </section>
}
