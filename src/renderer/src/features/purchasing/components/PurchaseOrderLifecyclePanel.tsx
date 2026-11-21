// src\renderer\src\features\purchasing\components\PurchaseOrderLifecyclePanel.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PurchaseOrderRecord } from '../../../../../shared/contracts/purchase-orders'
import { isPurchaseOrderTransitionRequest } from '../../../../../shared/contracts/purchase-order-lifecycle-requests'
import type { PurchaseOrderAction, PurchaseOrderTransitionRequest } from '../../../../../shared/contracts/purchase-order-lifecycle-requests'
import { purchasingApi, purchasingUiButton, purchasingUiCard, purchasingUiControl, usePurchasingMutation } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'

export interface PurchaseOrderLifecyclePanelProps {
  readonly scope: PurchasingBranchScope
  readonly order: PurchaseOrderRecord
  readonly canManage: boolean
  readonly canApprove: boolean
  readonly onSaved: (order: PurchaseOrderRecord) => void
}

export default function PurchaseOrderLifecyclePanel({ scope, order, canManage, canApprove,
  onSaved }: PurchaseOrderLifecyclePanelProps) {
  const { t } = useTranslation('purchasing')
  const [reasonCode, setReasonCode] = useState('')
  const [validation, setValidation] = useState<string | null>(null)
  const mutation = usePurchasingMutation()
  const submit = async (action: PurchaseOrderAction) => {
    if (mutation.saving || order.legalEntityId !== scope.legalEntityId || order.branchId !== scope.branchId ||
      action === 'APPLY_APPROVAL' && !canApprove || action !== 'APPLY_APPROVAL' && !canManage) return
    const request: PurchaseOrderTransitionRequest = { ...scope, orderId: order.id, version: order.version,
      action, ...(action === 'CANCEL_DRAFT' ? { reasonCode: reasonCode.trim().toUpperCase() } : {}) }
    if (!isPurchaseOrderTransitionRequest(request)) { setValidation('errors.invalidForm'); return }
    setValidation(null)
    try {
      const next = await mutation.execute(() => purchasingApi.transitionOrder(request))
      if (next.id !== order.id || next.legalEntityId !== scope.legalEntityId || next.branchId !== scope.branchId) {
        setValidation('errors.invalidResponse'); return
      }
      setReasonCode('')
      onSaved(next)
    } catch { return }
  }
  const actions: readonly { action: PurchaseOrderAction; enabled: boolean }[] = [
    { action: 'SUBMIT', enabled: canManage && order.status === 'DRAFT' },
    { action: 'APPLY_APPROVAL', enabled: canApprove && order.status === 'PENDING_APPROVAL' },
    { action: 'MARK_SENT', enabled: canManage && order.status === 'APPROVED' },
    { action: 'CANCEL_DRAFT', enabled: canManage && order.status === 'DRAFT' }
  ]
  return <section className={`${purchasingUiCard} space-y-3`} aria-label={t('sections.orderLifecycle')}>
    <h3 className="font-semibold">{t('sections.orderLifecycle')}</h3>
    <p className="text-xs text-content-secondary">{t('messages.externalApprovalRequired')}</p>
    {actions.some((item) => item.action === 'CANCEL_DRAFT' && item.enabled) &&
      <label className="block max-w-xs text-sm">{t('fields.cancelReasonCode')}
        <input className={purchasingUiControl} dir="ltr" maxLength={64} value={reasonCode}
          onChange={(e) => setReasonCode(e.target.value.toUpperCase())}/></label>}
    <div className="flex flex-wrap gap-2">{actions.filter((item) => item.enabled).map(({ action }) =>
      <button type="button" className={purchasingUiButton} key={action} disabled={mutation.saving || action === 'CANCEL_DRAFT' && !reasonCode.trim()}
        onClick={() => void submit(action)}>{t(`actions.order.${action}`)}</button>)}</div>
    <PurchasingWorkflowFeedback saving={mutation.saving} error={validation ?? mutation.error}/>
  </section>
}
