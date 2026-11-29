// src/renderer/src/features/sales/components/SalesDeliveryWorkspace.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SalesDeliverySummary, SalesDeliveryListRequest } from
  '../../../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import { salesUiButton, salesUiCard, formatSalesScaled } from '../hooks/useSalesOrderResources'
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
  readonly canLocalPost?: boolean
}

export default function SalesDeliveryWorkspace({identityKey, scope, canView,
  canManage, canPost, canLocalPost = false}: SalesDeliveryWorkspaceProps): React.JSX.Element {
  const {t, i18n} = useTranslation('sales')
  const language = i18n.language.toLowerCase()
  const localText = (fa: string, ps: string, en: string): string => language.startsWith('fa') ? fa : language.startsWith('ps') ? ps : en
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState<SalesDeliverySummary | null>(null)
  const [creating, setCreating] = useState(false)
  const [posting, setPosting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copyFailed, setCopyFailed] = useState(false)
  const request: SalesDeliveryListRequest | null = canView ?
    {...scope, page, pageSize: 20} : null
  const result = useSalesDeliveryPage(identityKey, request, revision)
  const detail = useSalesDeliveryRecord(identityKey, canView ? scope : null,
    selected?.id ?? null, revision)
  const record = detail.record && detail.record.version === selected?.version ?
    detail.record : null
  const pages = Math.max(1, Math.ceil(result.total / 20))
  const post = async (): Promise<void> => {
    if (!record || posting) return
    const local = record.status === 'DRAFT'
    if (local ? !canLocalPost : !canPost || record.status !== 'APPROVED') return
    if (!window.confirm(localText('آیا اجناس بررسی و واقعاً به مشتری تحویل شده‌اند؟ با تأیید، موجودی کاهش می‌یابد.',
      'ایا توکي کتل شوي او پیرودونکي ته سپارل شوي؟ په تایید سره موجودي کمیږي.',
      'Confirm that the goods have been checked and physically handed to the customer. This reduces inventory.'))) return
    const id = record.id
    const version = record.version
    setPosting(true)
    setError(null)
    setCopyFailed(false)
    try {
      const posted = await salesDocumentApi.deliveries.post({...scope, deliveryId: id, version, ...(local ? { confirmed: true as const } : {})})
      if (posted.deliveryId !== id || posted.status !== 'POSTED' ||
        posted.version !== version + (local ? 2 : 1)) throw new Error('INVALID_RESPONSE')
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
        {error && <div role="alert" className="space-y-1 text-sm">
          <p>{localText('ثبت خروج ناموفق بود. موجودی کافی، فاکتور خرید ثبت‌شده و ارزش‌گذاری معتبر را بررسی کنید.',
            'د وتلو ثبت ناکام شو. موجودي، ثبت شوی د پېر فاکتور او معتبر لګښت وګورئ.',
            'Issue failed. Check available stock, posted purchase invoices and supported valuation history.')}</p>
          <button type="button" className={salesUiButton} onClick={() => {setCopyFailed(false); void navigator.clipboard.writeText(`sales.deliveries.post: ${error}`).catch(() => setCopyFailed(true))}}>{localText('کپی خطا','خطا کاپي کړئ','Copy error')}</button>
          <code className="block">{error}</code>
          {copyFailed && <p>{localText('کپی ناموفق بود؛ کد بالا را دستی کپی کنید.','کاپي ناکامه شوه؛ پورته کوډ کاپي کړئ.','Copy failed; copy the code above manually.')}</p>}
        </div>}
        {record && <>
          <p className="text-sm">{t('fields.deliveryMethod')}: {t(`deliveryMethods.${record.deliveryMethod}`, {defaultValue: record.deliveryMethod})}</p>
          <p className="text-sm">{record.customerName ?? '—'}</p>
          <h4 className="font-semibold">{t('fields.lines')}</h4>
          {record.lines.map((line) => <div key={line.id} className="rounded-xl border border-line p-3 text-sm">
            <p>{line.productName ?? '—'}</p>
            <p>{t('fields.quantityScaled')}: <bdi>{formatSalesScaled(line.requestedQuantityScaled,line.quantityScale)}</bdi> {line.unitName}</p>
            <p>{t('fields.postedQuantity')}: <bdi>{formatSalesScaled(line.postedQuantityScaled,line.quantityScale)}</bdi> {line.unitName}</p>
            <p>{t('fields.status')}: {t(`statuses.${line.status}`, {defaultValue: line.status})}</p>
          </div>)}
          {canLocalPost && record.status === 'DRAFT' && <button type="button" className={salesUiButton}
            disabled={posting} onClick={() => void post()}>{localText('تأیید و ثبت خروج اجناس','د توکو وتل تایید او ثبت کړئ','Confirm and post issue')}</button>}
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
