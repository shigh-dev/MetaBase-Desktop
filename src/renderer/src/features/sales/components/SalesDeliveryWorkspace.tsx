// src\renderer\src\features\sales\components\SalesDeliveryWorkspace.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SalesDeliverySummary, SalesDeliveryListRequest } from
  '../../../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import { salesUiButton, salesUiCard } from '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import { useSalesDeliveryPage, useSalesDeliveryRecord,
  salesDocumentApi } from '../hooks/useSalesDocumentResources'
import { salesErrorKey } from '../hooks/useSalesOrderResources'
import SalesOrderWorkflowFeedback from './SalesOrderWorkflowFeedback'
import SalesDeliveryCreateForm from './SalesDeliveryCreateForm'

export interface SalesDeliveryWorkspaceProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly canView: boolean
  readonly canManage: boolean
  readonly canPost: boolean
}

export default function SalesDeliveryWorkspace({identityKey, scope, canView,
  canManage, canPost}: SalesDeliveryWorkspaceProps): React.JSX.Element {
  const {t} = useTranslation('sales')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState<SalesDeliverySummary | null>(null)
  const [creating, setCreating] = useState(false)
  const [posting, setPosting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const request: SalesDeliveryListRequest | null = canView ?
    {...scope, page, pageSize: 20} : null
  const result = useSalesDeliveryPage(identityKey, request, revision)
  const detail = useSalesDeliveryRecord(identityKey, canView ? scope : null,
    selected?.id ?? null, revision)
  const record = detail.record && detail.record.version === selected?.version ?
    detail.record : null
  const pages = Math.max(1, Math.ceil(result.total / 20))
  const post = async (): Promise<void> => {
    if (!canPost || !record || record.status !== 'APPROVED' || posting ||
      !window.confirm(t('messages.postConfirmation', {
        defaultValue: 'Confirm physical inventory issue for this approved delivery?'}))) return
    const id = record.id
    const version = record.version
    setPosting(true)
    setError(null)
    try {
      const posted = await salesDocumentApi.deliveries.post({...scope, deliveryId: id, version})
      if (posted.deliveryId !== id || posted.status !== 'POSTED' ||
        posted.version !== version + 1) throw new Error('INVALID_RESPONSE')
      setSelected(null)
      setRevision((v) => v + 1)
    } catch (problem: unknown) {setError(salesErrorKey(problem))}
    finally {setPosting(false)}
  }
  return <div className="grid gap-4 xl:grid-cols-[minmax(300px,1fr)_minmax(0,1.5fr)]">
    <section className={`${salesUiCard} space-y-3`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{t('sections.deliveries', {defaultValue: 'Deliveries'})}</h2>
        <button type="button" className={salesUiButton} onClick={() => setRevision((v) => v + 1)}>
          {t('actions.refresh', {defaultValue: 'Refresh'})}</button>
      </div>
      {canManage && <button type="button" className={salesUiButton} onClick={() => setCreating((v) => !v)}>
        {t('actions.createDelivery', {defaultValue: 'Create delivery draft'})}</button>}
      <SalesOrderWorkflowFeedback loading={result.loading} error={result.error}/>
      <div className="space-y-2">{result.items.map((item) => <button type="button"
        key={item.id} aria-pressed={selected?.id === item.id} onClick={() => setSelected(item)}
        className="w-full rounded-xl border border-line px-3 py-2 text-start text-sm hover:bg-surface-secondary">
        <strong>{item.deliveryCode}</strong>
        <span className="ms-2">{t(`statuses.${item.status}`, {defaultValue: item.status})}</span>
        <span dir="ltr" className="block text-xs text-content-secondary">{item.id}</span>
      </button>)}</div>
      {!result.loading && !result.items.length && !result.error && <p>{t('states.emptyDeliveries', {
        defaultValue: 'No delivery documents found.'})}</p>}
      <div className="flex items-center justify-between gap-2 text-sm">
        <button type="button" className={salesUiButton} disabled={page <= 1}
          onClick={() => setPage((v) => Math.max(1, v - 1))}>{t('actions.previous')}</button>
        <span>{t('common.page')} {page} / {pages}</span>
        <button type="button" className={salesUiButton} disabled={result.loading || page >= pages}
          onClick={() => setPage((v) => Math.min(pages, v + 1))}>{t('actions.next')}</button>
      </div>
    </section>
    <div className="space-y-4">
      {creating && canManage && <SalesDeliveryCreateForm key={`${identityKey}:create-delivery`}
        identityKey={identityKey} scope={scope} onCreated={(created) => {
          if (created.legalEntityId !== scope.legalEntityId || created.branchId !== scope.branchId) return
          setCreating(false); setSelected(created); setPage(1); setRevision((v) => v + 1)
        }} onCancel={() => setCreating(false)}/>}
      {selected && <section className={`${salesUiCard} space-y-3`}>
        <h3 className="font-semibold">{selected.deliveryCode}</h3>
        <p className="text-sm">{t('fields.status')}: {t(`statuses.${selected.status}`, {defaultValue: selected.status})}</p>
        <SalesOrderWorkflowFeedback loading={detail.loading || posting}
          error={error ?? detail.error}/>
        {record && <>
          <p className="text-sm">{t('fields.deliveryMethod')}: {t(`deliveryMethods.${record.deliveryMethod}`, {defaultValue: record.deliveryMethod})}</p>
          <p dir="ltr" className="text-xs">{t('fields.orderId')}: {record.salesOrderId}</p>
          <h4 className="font-semibold">{t('fields.lines')}</h4>
          {record.lines.map((line) => <div key={line.id} className="rounded-xl border border-line p-3 text-sm">
            <p dir="ltr">{line.productId}</p>
            <p>{t('fields.quantityScaled')}: {line.requestedQuantityScaled}</p>
            <p>{t('fields.postedQuantity')}: {line.postedQuantityScaled}</p>
            <p>{t('fields.status')}: {t(`statuses.${line.status}`, {defaultValue: line.status})}</p>
          </div>)}
          {canPost && record.status === 'APPROVED' && <button type="button" className={salesUiButton}
            disabled={posting} onClick={() => void post()}>{t('actions.postDelivery', {
              defaultValue: 'Post inventory issue'})}</button>}
        </>}
        {!record && !detail.loading && !detail.error && <p>{t('messages.staleRecord')}</p>}
        <p className="text-xs text-content-secondary">{t('messages.deliveryGate', {
          defaultValue: 'Posting requires a genuine approved and picked/packed delivery; unsupported reservations and tracking are blocked.'})}</p>
      </section>}
    </div>
  </div>
}
