// src/renderer/src/features/purchase-returns/components/PurchaseReturnLifecyclePanel.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isPurchaseReturnLifecycleRequest } from
  '../../../../../shared/contracts/purchase-return-lifecycle-requests'
import type { PurchaseReturnLifecycleAction, PurchaseReturnLifecycleRequest } from
  '../../../../../shared/contracts/purchase-return-lifecycle-requests'
import type { PurchaseReturnRecord } from '../../../../../shared/contracts/purchase-returns'
import { purchaseReturnApi, usePurchaseReturnMutation, purchaseReturnUiButton,
  purchaseReturnUiCard, purchaseReturnUiControl } from '../hooks/usePurchaseReturnResources'
import type { PurchaseReturnScope } from '../hooks/usePurchaseReturnResources'
import PurchaseReturnWorkflowFeedback from './PurchaseReturnWorkflowFeedback'

export interface PurchaseReturnLifecyclePanelProps {
  readonly scope: PurchaseReturnScope
  readonly record: PurchaseReturnRecord
  readonly canManage: boolean
  readonly canApprove: boolean
  readonly canConfirmLocal?: boolean
  readonly canPost: boolean
  readonly onUpdated: () => void
}

export default function PurchaseReturnLifecyclePanel({ scope, record, canManage,
  canApprove, canConfirmLocal = false, canPost, onUpdated }: PurchaseReturnLifecyclePanelProps): React.JSX.Element {
  const { t, i18n } = useTranslation('purchaseReturns')
  const localText = i18n.language.startsWith('ps') ? { action: 'بېرته ستنول ثبت کړئ', confirm: 'تاییدوم چې ټاکل شوي توکي له ګدام څخه وځي. مالي تصفیه جلا ده.' } : i18n.language.startsWith('en') ? { action: 'Confirm and issue return', confirm: 'I confirm the selected goods leave stock. Financial settlement is separate.' } : { action: 'تأیید و ثبت خروج برگشت', confirm: 'تأیید می‌کنم اجناس انتخاب‌شده از گدام خارج شوند. تسویه مالی جداگانه است.' }
  const [reasonCode, setReasonCode] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [localConfirmed, setLocalConfirmed] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)
  const mutation = usePurchaseReturnMutation()
  const sameScope = record.legalEntityId === scope.legalEntityId && record.branchId === scope.branchId
  const actions: readonly { readonly value: PurchaseReturnLifecycleAction; readonly enabled: boolean }[] = [
    { value: 'SUBMIT', enabled: canManage && record.status === 'DRAFT' },
    { value: 'APPLY_APPROVAL', enabled: canApprove && record.status === 'PENDING_APPROVAL' },
    { value: 'CANCEL_DRAFT', enabled: canManage && record.status === 'DRAFT' }
  ]
  const submit = async (action: PurchaseReturnLifecycleAction): Promise<void> => {
    if (!sameScope || mutation.saving || (action === 'CONFIRM_LOCAL' ? !canConfirmLocal || !localConfirmed : action === 'APPLY_APPROVAL' ? !canApprove : !canManage)) return
    const request: PurchaseReturnLifecycleRequest = { ...scope, returnId: record.id,
      version: record.version, action,
      ...(action === 'CANCEL_DRAFT' ? { reasonCode: reasonCode.trim().toUpperCase() } : {}),
      ...(action === 'CONFIRM_LOCAL' ? { confirmed: true as const } : {}) }
    if (!isPurchaseReturnLifecycleRequest(request)) { setValidationError('errors.invalidForm'); return }
    setValidationError(null)
    try {
      const result = await mutation.execute(() => purchaseReturnApi.transition(request))
      if (result.id !== record.id || result.legalEntityId !== scope.legalEntityId ||
        result.branchId !== scope.branchId || result.version !== record.version + (action === 'CONFIRM_LOCAL' ? 2 : 1) ||
        (action === 'CONFIRM_LOCAL' && (result.status !== 'POSTED' || result.postedLineCount !== record.expectedLineCount))) {
        setValidationError('errors.invalidResponse')
        return
      }
      setReasonCode('')
      setLocalConfirmed(false)
      onUpdated()
    } catch { return }
  }
  const post = async (): Promise<void> => {
    if (!canPost || !confirmed || !sameScope || record.status !== 'APPROVED' || mutation.saving) return
    setValidationError(null)
    try {
      const result = await mutation.execute(() => purchaseReturnApi.post({
        ...scope, returnId: record.id, version: record.version
      }))
      if (result.returnId !== record.id || result.status !== 'POSTED' ||
        result.version !== record.version + 1 ||
        result.postedLineCount !== record.expectedLineCount) {
        setValidationError('errors.invalidResponse')
        return
      }
      setConfirmed(false)
      onUpdated()
    } catch { return }
  }
  return <section className={`${purchaseReturnUiCard} space-y-3`}>
    <h3 className="font-semibold">{t('sections.lifecycle', { defaultValue: 'Return workflow' })}</h3>
    <p className="text-xs text-content-secondary">{canConfirmLocal ? localText.confirm : t('messages.approvalRequired', {
      defaultValue: 'Approval and stock posting require verified server-side permissions and an applied online approval.'
    })}</p>
    {canManage && record.status === 'DRAFT' && <label className="block max-w-sm text-sm">
      {t('fields.cancellationReason', { defaultValue: 'Cancellation reason code' })}
      <input className={purchaseReturnUiControl} dir="ltr" maxLength={64} value={reasonCode}
        onChange={(event) => setReasonCode(event.target.value.toUpperCase())}/></label>}
    <div className="flex flex-wrap gap-2">{actions.filter((item) => item.enabled).map((item) =>
      <button key={item.value} type="button" className={purchaseReturnUiButton}
        disabled={mutation.saving || !sameScope || item.value === 'CANCEL_DRAFT' && !reasonCode.trim()}
        onClick={() => void submit(item.value)}>
        {t(`actions.${item.value}`, { defaultValue: item.value.replaceAll('_', ' ') })}
      </button>)}</div>
    {canConfirmLocal && record.status === 'DRAFT' && <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={localConfirmed}
        onChange={(event) => setLocalConfirmed(event.target.checked)}/>{localText.confirm}</label>
      <button type="button" className={purchaseReturnUiButton} disabled={!localConfirmed || mutation.saving || !sameScope}
        onClick={() => void submit('CONFIRM_LOCAL')}>{localText.action}</button>
    </div>}
    {canPost && record.status === 'APPROVED' && <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed}
        onChange={(event) => setConfirmed(event.target.checked)}/>
        {t('messages.confirmStockIssue', {
          defaultValue: 'I confirm that this operation issues returned goods from stock.'
        })}</label>
      <button type="button" className={purchaseReturnUiButton}
        disabled={!confirmed || mutation.saving || !sameScope} onClick={() => void post()}>
        {t('actions.post', { defaultValue: 'Post stock issue' })}</button>
    </div>}
    <PurchaseReturnWorkflowFeedback saving={mutation.saving} error={validationError ?? mutation.error}/>
  </section>
}
