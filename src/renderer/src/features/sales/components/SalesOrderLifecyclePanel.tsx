// src\renderer\src\features\sales\components\SalesOrderLifecyclePanel.tsx
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SalesOrderSummary } from
  '../../../../../shared/contracts/sales/sales-orders'
import type { SalesOrderLifecycleReadiness } from
  '../../../../../shared/contracts/sales/sales-orders/sales-order-lifecycle'
import { salesOrderApi, salesUiButton, salesUiCard,
  useSalesOrderMutation, salesErrorKey } from '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import SalesOrderWorkflowFeedback from './SalesOrderWorkflowFeedback'

export interface SalesOrderLifecyclePanelProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly summary: SalesOrderSummary
  readonly canManage: boolean
  readonly onUpdated: () => void
}

export default function SalesOrderLifecyclePanel({identityKey, scope, summary,
  canManage, onUpdated}: SalesOrderLifecyclePanelProps): React.JSX.Element {
  const {t} = useTranslation('sales')
  const [state, setState] = useState<{key: string; result: SalesOrderLifecycleReadiness | null;
    error: string | null; loading: boolean}>({key: '', result: null, error: null, loading: false})
  const [revision, setRevision] = useState(0)
  const [confirmed, setConfirmed] = useState(false)
  const mutation = useSalesOrderMutation()
  const key = `${identityKey}:${scope.legalEntityId}:${scope.branchId}:${summary.id}:${summary.version}:${revision}`
  const activeIdentity = useRef(key)
  activeIdentity.current = key
  useEffect(() => {
    activeIdentity.current = key
    let active = true
    setState({key, result: null, error: null, loading: true})
    void salesOrderApi.lifecycle({...scope, orderId: summary.id}).then((value) => {
      if (!active) return
      if (value.orderId !== summary.id || value.version !== summary.version ||
        value.legalEntityId !== scope.legalEntityId || value.branchId !== scope.branchId) {
        throw new Error('INVALID_RESPONSE')
      }
      setState({key, result: value, error: null, loading: false})
    }).catch((error: unknown) => {
      if (active) setState({key, result: null, error: salesErrorKey(error), loading: false})
    })
    return () => {active = false; activeIdentity.current = ''}
  }, [key, scope.legalEntityId, scope.branchId, summary.id, summary.version])
  const result = state.key === key ? state.result : null
  const cancel = async (): Promise<void> => {
    if (!confirmed || !canManage || !result?.canCancelDraft ||
      result.version !== summary.version || summary.status !== 'DRAFT') return
    const submittedIdentity = key
    try {
      const updated = await mutation.execute(() => salesOrderApi.cancelDraft({
        ...scope, orderId: summary.id, version: summary.version,
        reasonCode: 'CANCELLED_BY_USER'
      }))
      if (activeIdentity.current !== submittedIdentity) return
      if (updated.id !== summary.id || updated.status !== 'CANCELLED' ||
        updated.version !== summary.version + 1) throw new Error('INVALID_RESPONSE')
      setConfirmed(false)
      onUpdated()
    } catch {return}
  }
  return <section className={`${salesUiCard} space-y-3`}>
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-semibold">{t('sections.lifecycle', {defaultValue: 'Order lifecycle'})}</h3>
      <button type="button" className={salesUiButton} onClick={() => setRevision((v) => v + 1)}>
        {t('actions.refresh', {defaultValue: 'Refresh'})}</button>
    </div>
    <SalesOrderWorkflowFeedback loading={state.key !== key || state.loading || mutation.saving}
      error={state.key === key ? state.error ?? mutation.error : null}/>
    {result && <>
      <p className="text-sm">{t('fields.approval', {defaultValue: 'Approval'})}: {result.approvalEvidence}</p>
      {result.blockers.length > 0 && <ul className="list-inside list-disc text-sm text-content-secondary">
        {result.blockers.map((issue) => <li key={issue}>
          {t(`lifecycleBlockers.${issue}`, {defaultValue: issue})}</li>)}</ul>}
      <p className="text-xs text-content-secondary">{t('messages.confirmUnavailable', {
        defaultValue: 'Submission, approval and confirmation remain disabled until genuine tax, credit and approval workflows exist.'})}</p>
      {canManage && result.canCancelDraft && summary.status === 'DRAFT' && <>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}/>
          {t('messages.confirmCancellation', {defaultValue: 'Confirm cancellation of this draft.'})}</label>
        <button type="button" className={salesUiButton} disabled={!confirmed || mutation.saving}
          onClick={() => void cancel()}>{t('actions.cancelDraft', {defaultValue: 'Cancel draft'})}</button>
      </>}
    </>}
  </section>
}
