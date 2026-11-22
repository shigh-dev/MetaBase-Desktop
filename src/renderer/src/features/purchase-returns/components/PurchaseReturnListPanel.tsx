// src\renderer\src\features\purchase-returns\components\PurchaseReturnListPanel.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PURCHASE_RETURN_STATUSES } from '../../../../../shared/contracts/purchase-returns'
import type { PurchaseReturnStatus, PurchaseReturnSummary, PurchaseReturnListRequest } from
  '../../../../../shared/contracts/purchase-returns'
import { purchaseReturnApi, usePurchaseReturnPage,
  purchaseReturnUiButton, purchaseReturnUiCard, purchaseReturnUiControl } from
  '../hooks/usePurchaseReturnResources'
import type { PurchaseReturnScope } from '../hooks/usePurchaseReturnResources'
import PurchaseReturnWorkflowFeedback from './PurchaseReturnWorkflowFeedback'

export interface PurchaseReturnListPanelProps {
  readonly identityKey: string
  readonly scope: PurchaseReturnScope | null
  readonly canView: boolean
  readonly canManage: boolean
  readonly revision?: number
  readonly onSelect: (item: PurchaseReturnSummary) => void
  readonly onCreate: () => void
}

export default function PurchaseReturnListPanel({ identityKey, scope, canView, canManage,
  revision = 0, onSelect, onCreate }: PurchaseReturnListPanelProps): React.JSX.Element {
  const { t } = useTranslation('purchaseReturns')
  const [status, setStatus] = useState<PurchaseReturnStatus | ''>('')
  const [page, setPage] = useState(1)
  const request: PurchaseReturnListRequest | null = canView && scope ? {
    ...scope, page, pageSize: 20, ...(status ? { status } : {})
  } : null
  const { items, total, loading, error, refresh } = usePurchaseReturnPage(
    identityKey, request, purchaseReturnApi.list,
    (item, q) => item.legalEntityId === q.legalEntityId &&
      item.branchId === q.branchId && item.originalPurchaseInvoiceId.length > 0, revision
  )
  return <section className={`${purchaseReturnUiCard} space-y-3`} aria-label={t('sections.returns', { defaultValue: 'Purchase returns' })}>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{t('sections.returns', { defaultValue: 'Purchase returns' })}</h2>
      <div className="flex gap-2">
        <button type="button" className={purchaseReturnUiButton} disabled={loading || !canView} onClick={refresh}>
          {t('actions.refresh', { defaultValue: 'Refresh' })}</button>
        {canManage && <button type="button" className={purchaseReturnUiButton} onClick={onCreate}>
          {t('actions.create', { defaultValue: 'New return' })}</button>}
      </div>
    </header>
    <label className="block max-w-sm text-sm">{t('fields.status', { defaultValue: 'Status' })}
      <select value={status} className={purchaseReturnUiControl} disabled={!canView}
        onChange={(event) => { setStatus(event.target.value as PurchaseReturnStatus | ''); setPage(1) }}>
        <option value="">{t('filters.all', { defaultValue: 'All statuses' })}</option>
        {PURCHASE_RETURN_STATUSES.map((value) => <option key={value} value={value}>
          {t(`statuses.${value}`, { defaultValue: value })}</option>)}
      </select>
    </label>
    {!scope || !canView ? <p role="alert">{t('errors.ACCESS_DENIED', { defaultValue: 'Access denied' })}</p> : <>
      <PurchaseReturnWorkflowFeedback loading={loading} error={error}/>
      {!loading && !error && items.length === 0 && <p>{t('messages.empty', { defaultValue: 'No returns found' })}</p>}
      <ul className="divide-y divide-line">{items.map((item) => <li key={item.id}
        className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
        <div><strong>{item.returnCode}</strong>
          <p className="text-content-secondary">{t(`statuses.${item.status}`, { defaultValue: item.status })}
            {' · '}{item.expectedLineCount} {t('fields.lines', { defaultValue: 'lines' })}</p>
          <p className="break-all font-mono text-xs">{item.originalPurchaseInvoiceId}</p></div>
        <button type="button" className={purchaseReturnUiButton} onClick={() => onSelect(item)}>
          {t('actions.view', { defaultValue: 'View' })}</button>
      </li>)}</ul>
      <nav className="flex items-center justify-between gap-3 text-sm" aria-label={t('pagination.label')}>
        <button type="button" className={purchaseReturnUiButton} disabled={page <= 1 || loading}
          onClick={() => setPage((value) => value - 1)}>
          {t('actions.previous', { defaultValue: 'Previous' })}</button>
        <span>{page} · {total}</span>
        <button type="button" className={purchaseReturnUiButton} disabled={loading || page * 20 >= total}
          onClick={() => setPage((value) => value + 1)}>
          {t('actions.next', { defaultValue: 'Next' })}</button>
      </nav>
    </>}
  </section>
}
