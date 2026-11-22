// src\renderer\src\features\purchase-returns\components\PurchaseReturnDetailPanel.tsx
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
  canManage, canApprove, canPost, canCheckStock, canCheckCredit, canCheckIntegrity,
  revision = 0, onEdit, onClose, onUpdated }: PurchaseReturnDetailPanelProps): React.JSX.Element {
  const { t } = useTranslation('purchaseReturns')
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
        <p className="break-all text-xs">{t('fields.invoiceId', { defaultValue: 'Original invoice' })}: {record.originalPurchaseInvoiceId}</p>
        <ul className="divide-y divide-line">{record.lines.map((line) => <li key={line.id} className="py-2 text-sm">
          <strong>{line.productNameSnapshot}</strong> · {line.lineKey}
          <p>{formatPurchaseReturnScaled(line.returnedQuantityScaled, line.quantityScale)}
            {' · '}{line.currencyCode} {line.lineTotalMinor}</p>
        </li>)}</ul>
        <ul className="text-sm">{record.currencyTotals.map((total) =>
          <li key={total.currencyCode}>{total.currencyCode}: {total.totalMinor}</li>)}</ul>
      </div>}
    </div>
    {record && scope && <>
      <PurchaseReturnLifecyclePanel key={`${record.id}:${record.version}`} scope={scope}
        record={record} canManage={canManage} canApprove={canApprove} canPost={canPost}
        onUpdated={() => { refresh(); onUpdated() }}/>
      <PurchaseReturnReadinessPanel identityKey={identityKey} scope={scope} record={record}
        canCheckStock={canCheckStock} canCheckCredit={canCheckCredit}/>
      <PurchaseReturnIntegrityPanel identityKey={identityKey} scope={scope} record={record}
        canCheck={canCheckIntegrity}/>
    </>}
  </section>
}
