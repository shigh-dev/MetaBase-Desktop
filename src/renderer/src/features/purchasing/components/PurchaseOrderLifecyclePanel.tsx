// src/renderer/src/features/purchasing/components/PurchaseOrderLifecyclePanel.tsx
import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Send, XCircle } from 'lucide-react'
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
  const { t, i18n } = useTranslation('purchasing')
  const lang = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'
  const text = { fa: { confirm: 'تأیید سفارش', cancel: 'لغو سفارش', reason: 'دلیل لغو', missingWarehouse: 'پیش از تأیید، گدام مقصد را تعیین کنید.', prompt: 'سفارش تأیید شود؟', cancelPrompt: 'سفارش لغو شود؟', other: 'سایر دلایل', mistake: 'اشتباه در ثبت', changed: 'تغییر نیاز خرید' }, ps: { confirm: 'د فرمایش تایید', cancel: 'فرمایش لغوه کول', reason: 'د لغوه کولو دلیل', missingWarehouse: 'له تایید مخکې د مقصد ګدام وټاکئ.', prompt: 'فرمایش تایید شي؟', cancelPrompt: 'فرمایش لغوه شي؟', other: 'نور دلیلونه', mistake: 'د ثبت تېروتنه', changed: 'د پېرلو اړتیا بدله شوه' }, en: { confirm: 'Confirm order', cancel: 'Cancel order', reason: 'Cancellation reason', missingWarehouse: 'Select a receiving warehouse before confirming.', prompt: 'Confirm this order?', cancelPrompt: 'Cancel this order?', other: 'Other', mistake: 'Entry mistake', changed: 'Purchase requirements changed' } }[lang]
  const [reasonCode, setReasonCode] = useState('')
  const [validation, setValidation] = useState<string | null>(null)
  const mutation = usePurchasingMutation()
  const busy = useRef(false)
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const submit = async (action: PurchaseOrderAction) => {
    if (busy.current || mutation.saving || order.legalEntityId !== scope.legalEntityId || order.branchId !== scope.branchId ||
      action === 'APPLY_APPROVAL' && !canApprove || action !== 'APPLY_APPROVAL' && !canManage) return
    if (action === 'CONFIRM_LOCAL' && (!order.canConfirmLocal || !window.confirm(text.prompt))) return
    if (action === 'CANCEL_DRAFT' && (!reasonCode || !window.confirm(text.cancelPrompt))) return
    const request: PurchaseOrderTransitionRequest = { ...scope, orderId: order.id, version: order.version,
      action, ...(action === 'CANCEL_DRAFT' ? { reasonCode: reasonCode.trim().toUpperCase() } : {}) }
    if (!isPurchaseOrderTransitionRequest(request)) { setValidation('errors.invalidForm'); return }
    setValidation(null)
    busy.current = true
    try {
      const next = await mutation.execute(() => purchasingApi.transitionOrder(request))
      if (next.id !== order.id || next.legalEntityId !== scope.legalEntityId || next.branchId !== scope.branchId || next.orderCode !== order.orderCode || next.version !== order.version + 1 ||
        next.status !== ({ CONFIRM_LOCAL: 'APPROVED', SUBMIT: 'PENDING_APPROVAL', APPLY_APPROVAL: 'APPROVED', MARK_SENT: 'SENT', CANCEL_DRAFT: 'CANCELLED' } as const)[action]) {
        setValidation('errors.invalidResponse'); return
      }
      if (mounted.current) { setReasonCode(''); onSaved(next) }
    } catch { return } finally { busy.current = false }
  }
  const actions: readonly { action: PurchaseOrderAction; enabled: boolean }[] = [
    { action: 'CONFIRM_LOCAL', enabled: canManage && order.status === 'DRAFT' && order.canConfirmLocal === true && !!order.receivingWarehouseId },
    { action: 'SUBMIT', enabled: canManage && order.status === 'DRAFT' && !order.canConfirmLocal && !!order.receivingWarehouseId },
    { action: 'APPLY_APPROVAL', enabled: canApprove && order.status === 'PENDING_APPROVAL' },
    { action: 'MARK_SENT', enabled: canManage && order.status === 'APPROVED' },
    { action: 'CANCEL_DRAFT', enabled: canManage && order.status === 'DRAFT' }
  ]
  if (!actions.some(item => item.enabled) && !(canManage && order.status === 'DRAFT')) return null
  return <section className={`${purchasingUiCard} mb-panel p-3! space-y-3`} aria-label={t('sections.orderLifecycle')}>
    <h3 className="font-semibold">{t('sections.orderLifecycle')}</h3>
    {order.status === 'DRAFT' && !order.receivingWarehouseId && <p className="text-sm">{text.missingWarehouse}</p>}
    <div className="flex flex-wrap gap-2">{actions.filter(item => item.enabled && item.action !== 'CANCEL_DRAFT').map(({ action }) =>
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5! inline-flex items-center gap-2 bg-brand! text-on-brand! hover:bg-brand-hover!`} key={action} disabled={mutation.saving}
        onClick={() => void submit(action)}>{action === 'MARK_SENT' ? <Send size={16} aria-hidden="true"/> : <CheckCircle2 size={16} aria-hidden="true"/>}{action === 'CONFIRM_LOCAL' ? text.confirm : t(`actions.order.${action}`)}</button>)}</div>
    {canManage && order.status === 'DRAFT' && <details className="rounded-app-sm border border-line p-3">
      <summary className="cursor-pointer text-sm">{text.cancel}</summary>
      <label className="mt-2 block max-w-xs text-sm">{text.reason}
        <select className={`${purchasingUiControl} rounded-app-md!`} value={reasonCode} disabled={mutation.saving} onChange={e => setReasonCode(e.target.value)}>
          <option value="">—</option><option value="ENTRY_ERROR">{text.mistake}</option>
          <option value="REQUIREMENTS_CHANGED">{text.changed}</option><option value="OTHER">{text.other}</option>
        </select></label>
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5! mt-2`} disabled={!reasonCode || mutation.saving} onClick={() => void submit('CANCEL_DRAFT')}><span className="inline-flex items-center gap-2 text-danger"><XCircle size={16} aria-hidden="true"/>{text.cancel}</span></button>
    </details>}
    <PurchasingWorkflowFeedback saving={mutation.saving} error={validation ?? mutation.error}/>
  </section>
}
