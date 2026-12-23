// src/renderer/src/features/purchase-returns/components/PurchaseReturnLifecyclePanel.tsx
import { useRef, useState } from 'react'
import { Check, PackageMinus, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isPurchaseReturnLifecycleRequest } from
  '../../../../../shared/contracts/purchase-return-lifecycle-requests'
import type { PurchaseReturnLifecycleAction, PurchaseReturnLifecycleRequest } from
  '../../../../../shared/contracts/purchase-return-lifecycle-requests'
import { isPostPurchaseReturnRequest } from '../../../../../shared/contracts/purchase-return-posting'
import { isInventoryUuid } from '../../../../../shared/contracts/purchasing-validation'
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
  readonly onBusyChange?: (busy: boolean) => void
  readonly disabled?: boolean
}

export default function PurchaseReturnLifecyclePanel({ scope, record, canManage,
  canApprove, canConfirmLocal = false, canPost, onUpdated, onBusyChange, disabled = false }: PurchaseReturnLifecyclePanelProps): React.JSX.Element {
  const { t, i18n } = useTranslation('purchaseReturns')
  const localText = i18n.language.startsWith('ps') ? { action: 'بېرته ستنول ثبت کړئ', confirm: 'تاییدوم چې ټاکل شوي توکي له ګدام څخه وځي. مالي سند او د پور کمښت هم ثبتېږي.' } : i18n.language.startsWith('en') ? { action: 'Confirm and issue return', confirm: 'I confirm the selected goods leave stock. The supplier credit is posted in the same transaction.' } : { action: 'تأیید و ثبت خروج برگشت', confirm: 'تأیید می‌کنم اجناس انتخاب‌شده از گدام خارج شوند. سند مالی و کاهش بدهی هم در همین عملیات ثبت می‌شود.' }
  const busy = useRef(false)
  const [reasonCode, setReasonCode] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [localConfirmed, setLocalConfirmed] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)
  const mutation = usePurchaseReturnMutation()
  const sameScope = record.legalEntityId === scope.legalEntityId && record.branchId === scope.branchId
  const actions: readonly { readonly value: PurchaseReturnLifecycleAction; readonly enabled: boolean }[] = [
    { value: 'SUBMIT', enabled: canManage && !canConfirmLocal && record.status === 'DRAFT' },
    { value: 'APPLY_APPROVAL', enabled: canApprove && record.status === 'PENDING_APPROVAL' },
    { value: 'CANCEL_DRAFT', enabled: canManage && record.status === 'DRAFT' }
  ]
  const submit = async (action: PurchaseReturnLifecycleAction): Promise<void> => {
    if (disabled || !sameScope || mutation.saving || busy.current || (action === 'CONFIRM_LOCAL' ? !canConfirmLocal || !localConfirmed || record.status !== 'DRAFT' : !actions.some(item => item.value === action && item.enabled))) return
    const request: PurchaseReturnLifecycleRequest = { ...scope, returnId: record.id,
      version: record.version, action,
      ...(action === 'CANCEL_DRAFT' ? { reasonCode: reasonCode.trim().toUpperCase() } : {}),
      ...(action === 'CONFIRM_LOCAL' ? { confirmed: true as const } : {}) }
    if (!isPurchaseReturnLifecycleRequest(request)) { setValidationError('errors.invalidForm'); return }
    busy.current = true; onBusyChange?.(true)
    setValidationError(null)
    try {
      const result = await mutation.execute(() => purchaseReturnApi.transition(request))
      if (!result || result.id !== record.id || result.legalEntityId !== scope.legalEntityId ||
        result.branchId !== scope.branchId || result.version !== record.version + (action === 'CONFIRM_LOCAL' ? 2 : 1) ||
        result.status !== (action === 'CONFIRM_LOCAL' ? 'POSTED' : action === 'SUBMIT' ? 'PENDING_APPROVAL' : action === 'APPLY_APPROVAL' ? 'APPROVED' : 'CANCELLED') ||
        (action === 'CONFIRM_LOCAL' && result.postedLineCount !== record.expectedLineCount)) {
        setValidationError('errors.invalidResponse')
        return
      }
      setReasonCode('')
      setLocalConfirmed(false)
      onUpdated()
    } catch { return } finally { busy.current = false; onBusyChange?.(false) }
  }
  const post = async (): Promise<void> => {
    if (disabled || !canPost || !confirmed || !sameScope || record.status !== 'APPROVED' || mutation.saving || busy.current) return
    const request = { ...scope, returnId: record.id, version: record.version }
    if (!isPostPurchaseReturnRequest(request)) { setValidationError('errors.invalidForm'); return }
    busy.current = true; onBusyChange?.(true)
    setValidationError(null)
    try {
      const result = await mutation.execute(() => purchaseReturnApi.post(request))
      if (!result || result.returnId !== record.id || result.status !== 'POSTED' || result.sourceEventId !== record.id ||
        result.version !== record.version + 1 ||
        result.postedLineCount !== record.expectedLineCount || !Array.isArray(result.stockMovementIds) ||
        result.stockMovementIds.length !== record.expectedLineCount || !result.stockMovementIds.every(isInventoryUuid) ||
        new Set(result.stockMovementIds).size !== result.stockMovementIds.length) {
        setValidationError('errors.invalidResponse')
        return
      }
      setConfirmed(false)
      onUpdated()
    } catch { return } finally { busy.current = false; onBusyChange?.(false) }
  }
  if (!sameScope || (!actions.some(item => item.enabled) && !(canConfirmLocal && record.status === 'DRAFT') && !(canPost && record.status === 'APPROVED'))) return <></>
  return <section className={`${purchaseReturnUiCard} mb-panel p-3!  space-y-3`}>
    <h3 className="font-semibold">{t('sections.lifecycle', { defaultValue: 'Return workflow' })}</h3>
    <p className="text-xs text-content-secondary">{canConfirmLocal ? localText.confirm : t('messages.approvalRequired', {
      defaultValue: 'Approval and stock posting require verified server-side permissions and an applied online approval.'
    })}</p>
    <fieldset disabled={disabled || mutation.saving} className="space-y-3">
    {canManage && record.status === 'DRAFT' && <details className="rounded-app-sm border border-line p-2"><summary className="cursor-pointer text-sm"><XCircle size={16} aria-hidden className="inline me-2"/>{t('actions.CANCEL_DRAFT')}</summary><label className="block max-w-sm text-sm">
      {t('fields.cancellationReason', { defaultValue: 'Cancellation reason code' })}
      <input className={`${purchaseReturnUiControl} rounded-app-md!`} dir="ltr" maxLength={64} value={reasonCode}
        onChange={(event) => setReasonCode(event.target.value.toUpperCase())}/></label><button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={!reasonCode.trim()} onClick={() => void submit('CANCEL_DRAFT')}>{t('actions.CANCEL_DRAFT')}</button></details>}
    <div className="flex flex-wrap gap-2">{actions.filter((item) => item.enabled && item.value !== 'CANCEL_DRAFT').map((item) =>
      <button key={item.value} type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-9! py-1.5!`}
        disabled={mutation.saving || !sameScope}
        onClick={() => void submit(item.value)}>
        {t(`actions.${item.value}`, { defaultValue: item.value.replaceAll('_', ' ') })}
      </button>)}</div>
    {canConfirmLocal && record.status === 'DRAFT' && <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={localConfirmed}
        onChange={(event) => setLocalConfirmed(event.target.checked)}/>{localText.confirm}</label>
      <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={!localConfirmed || mutation.saving || !sameScope}
        onClick={() => void submit('CONFIRM_LOCAL')}><PackageMinus size={16} aria-hidden className="inline me-2"/>{localText.action}</button>
    </div>}
    {canPost && record.status === 'APPROVED' && <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed}
        onChange={(event) => setConfirmed(event.target.checked)}/>
        {t('messages.confirmStockIssue', {
          defaultValue: 'I confirm that this operation issues returned goods from stock.'
        })}</label>
      <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-9! py-1.5!`}
        disabled={!confirmed || mutation.saving || !sameScope} onClick={() => void post()}>
        <Check size={16} aria-hidden className="inline me-2"/>{t('actions.post')}</button>
    </div>}
    </fieldset>
    <PurchaseReturnWorkflowFeedback saving={mutation.saving} error={validationError ?? mutation.error}/>
  </section>
}
