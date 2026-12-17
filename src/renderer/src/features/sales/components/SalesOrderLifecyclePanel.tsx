// src/renderer/src/features/sales/components/SalesOrderLifecyclePanel.tsx
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SalesOrderSummary } from
  '../../../../../shared/contracts/sales/sales-orders'
import { SALES_ORDER_LIFECYCLE_METHODS } from '../../../../../shared/contracts/sales/sales-orders/sales-order-lifecycle'
import type { SalesOrderLifecycleReadiness, LocalSalesConfirmationBlocker } from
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
  const {t, i18n} = useTranslation('sales')
  const locale = i18n.language.startsWith('en') ? 'en' : i18n.language.startsWith('ps') ? 'ps' : 'fa'
  const tr = (fa: string, ps: string, en: string): string => locale === 'en' ? en : locale === 'ps' ? ps : fa
  const localMessages: Record<LocalSalesConfirmationBlocker, string> = {
    LOCAL_PERMISSION_REQUIRED: tr('مجوز تأیید محلی یا محاسبه مالیات موجود نیست.', 'د ځايي تایید یا مالیې اجازه نشته.', 'Local confirmation or tax permission is missing.'),
    LOCAL_OWNER_REQUIRED: tr('این عملیات فقط برای مالک یگانه فعال مجاز است.', 'دا عملیات یوازې د فعال یوازیني مالک لپاره دي.', 'Only the sole active owner may confirm locally.'),
    LOCAL_SETTINGS_DISABLED: tr('فروش محلی در تنظیمات فعال نیست.', 'ځايي پلور په تنظیماتو کې فعال نه دی.', 'Local sales are disabled in settings.'),
    LOCAL_ORDER_NOT_READY: tr('سفارش یا منابع آن آماده تأیید نیست.', 'فرمایش یا سرچینې یې تایید ته چمتو نه دي.', 'The order or its resources are not ready.'),
    LOCAL_CREDIT_POLICY_EXISTS: tr('مشتری شرایط اعتباری یا محدودیت حساب دارد.', 'پېرودونکی اعتباري شرایط یا حساب محدودیت لري.', 'Customer has a credit policy or account restriction.'),
    LOCAL_TAX_UNSUPPORTED: tr('قاعده مالیاتی نیازمند گردش تکمیلی است.', 'د مالیې قاعده بشپړ بهیر ته اړتیا لري.', 'Tax rule requires an additional workflow.'),
    LOCAL_PRICE_CHANGED: tr('قیمت یا اطلاعات جنس تغییر کرده؛ پیش‌نویس را به‌روز کنید.', 'بیه یا د توکي معلومات بدل شوي؛ مسوده تازه کړئ.', 'Price or item details changed; update the draft.'),
    LOCAL_CURRENCY_UNSUPPORTED: tr('تأیید محلی فعلاً یک ارز را می‌پذیرد.', 'ځايي تایید اوس یوازې یو اسعار مني.', 'Local confirmation currently accepts one currency.')
  }
  const [state, setState] = useState<{key: string; result: SalesOrderLifecycleReadiness | null;
    error: string | null; loading: boolean}>({key: '', result: null, error: null, loading: false})
  const [revision, setRevision] = useState(0)
  const [confirmed, setConfirmed] = useState(false)
  const [creditAccepted, setCreditAccepted] = useState(false)
  const [responseError, setResponseError] = useState<string | null>(null)
  const [needsReview, setNeedsReview] = useState(false)
  const mutation = useSalesOrderMutation()
  const key = `${identityKey}:${scope.legalEntityId}:${scope.branchId}:${summary.id}:${summary.version}:${revision}`
  const activeIdentity = useRef(key)
  activeIdentity.current = key
  useEffect(() => {
    activeIdentity.current = key
    let active = true
    setState({key, result: null, error: null, loading: true})
    setCreditAccepted(false)
    setConfirmed(false)
    setResponseError(null)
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
    if (needsReview || mutation.saving || !confirmed || !canManage || !result?.canCancelDraft ||
      result.version !== summary.version || summary.status !== 'DRAFT') return
    const submittedIdentity = key
    setResponseError(null)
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
    } catch (error: unknown) { if (activeIdentity.current === submittedIdentity) {
      setResponseError(salesErrorKey(error)); setNeedsReview(true); setConfirmed(false)
    } }
  }
  const confirmLocal = async (): Promise<void> => {
    if (needsReview || mutation.saving || !creditAccepted || !canManage || !result?.canConfirm || summary.status !== 'DRAFT') return
    const submittedIdentity = key
    setResponseError(null)
    try {
      const updated = await mutation.execute(() => window.api.rpc.invoke<SalesOrderSummary>(
        SALES_ORDER_LIFECYCLE_METHODS.CONFIRM_LOCAL, { ...scope, orderId: summary.id,
          version: summary.version, confirmed: true, acceptsCustomerCredit: true }))
      if (activeIdentity.current !== submittedIdentity) return
      if (!updated || updated.id !== summary.id || updated.status !== 'CONFIRMED' ||
        updated.version !== summary.version + 1 || updated.legalEntityId !== scope.legalEntityId ||
        updated.branchId !== scope.branchId) throw new Error('INVALID_RESPONSE')
      setCreditAccepted(false)
      onUpdated()
    } catch (error: unknown) {
      if (activeIdentity.current === submittedIdentity) {
        setResponseError(salesErrorKey(error)); setNeedsReview(true); setCreditAccepted(false)
      }
    }
  }
  const shownError = state.key === key ? state.error ?? mutation.error ?? responseError : null
  return <section className={`${salesUiCard} mb-panel p-3! space-y-3`}>
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-semibold">{t('sections.lifecycle', {defaultValue: 'Order lifecycle'})}</h3>
      <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={mutation.saving} onClick={() => {
        mutation.clearError(); setResponseError(null); setNeedsReview(false); setRevision(v => v + 1)
      }}>
        {t('actions.refresh', {defaultValue: 'Refresh'})}</button>
    </div>
    <SalesOrderWorkflowFeedback loading={state.key !== key || state.loading || mutation.saving}
      error={shownError}/>
    {needsReview && <p role="alert" className="text-sm text-content-secondary">
      {tr('نتیجه عملیات باید دوباره بررسی شود. وضعیت سفارش را تازه کنید و سپس تصمیم بگیرید.',
        'د عملیاتو پایله باید بیا وکتل شي. د فرمایش حالت تازه کړئ او بیا پرېکړه وکړئ.',
        'The operation outcome needs verification. Refresh the order state before another action.')}</p>}
    {result && <>
      <p className="text-sm">{t('fields.approval', {defaultValue: 'Approval'})}: {result.approvalEvidence === 'LOCAL' ? tr('تأیید محلی مالک', 'د مالک ځايي تایید', 'Local owner confirmation') : result.approvalEvidence}</p>
      {!result.canConfirm && result.approvalEvidence !== 'LOCAL' && result.blockers.length > 0 && <ul className="list-inside list-disc text-sm text-content-secondary">
        {result.blockers.map((issue) => <li key={issue}>
          {t(`lifecycleBlockers.${issue}`, {defaultValue: issue})}</li>)}</ul>}
      {result.localConfirmationBlocker && <p className="text-sm text-content-secondary" role="status">
        {localMessages[result.localConfirmationBlocker]}</p>}
      {result.approvalEvidence === 'LOCAL' && <p className="text-sm">{tr('تأیید محلی مالک ثبت شد؛ ثبت خروج و فاکتور هنوز آماده نیست.', 'د مالک ځايي تایید ثبت شو؛ تحویلي او بل لا چمتو نه دي.', 'Owner confirmation recorded; delivery and invoicing are not yet enabled.')}</p>}
      {canManage && !needsReview && result.canConfirm && summary.status === 'DRAFT' && <>
        <p className="text-sm text-content-secondary">{tr('این تأیید فقط سفارش را نهایی می‌کند؛ پول یا موجودی تغییر نمی‌کند.', 'دا تایید یوازې فرمایش تاییدوي؛ پیسې یا موجودي نه بدلېږي.', 'This confirms only the order; no cash or stock changes.')}</p>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={creditAccepted} disabled={mutation.saving}
          onChange={event => setCreditAccepted(event.target.checked)}/>{tr('مسئولیت اعتبار مشتری و مبلغ این سفارش را می‌پذیرم.', 'د پېرودونکي اعتبار او د فرمایش مبلغ منم.', 'I accept responsibility for this customer credit and order amount.')}</label>
        <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={!creditAccepted || mutation.saving}
          onClick={() => void confirmLocal()}>{tr('تأیید سفارش فروش', 'د پلور فرمایش تایید', 'Confirm sales order')}</button>
      </>}
      {canManage && !needsReview && result.canCancelDraft && summary.status === 'DRAFT' && <>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={mutation.saving}
          onChange={(event) => setConfirmed(event.target.checked)}/>
          {t('messages.confirmCancellation', {defaultValue: 'Confirm cancellation of this draft.'})}</label>
        <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={!confirmed || mutation.saving}
          onClick={() => void cancel()}>{t('actions.cancelDraft', {defaultValue: 'Cancel draft'})}</button>
      </>}
    </>}
  </section>
}
