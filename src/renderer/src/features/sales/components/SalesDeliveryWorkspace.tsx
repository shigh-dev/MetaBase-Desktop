import { UiPagination } from '../../../components/ui/UiPagination'
import { UiTable, UiTableHead, UiTh, UiTd, UiCellText } from '../../../components/ui/UiTable'
import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/sales/components/SalesDeliveryWorkspace.tsx
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SalesDeliverySummary, SalesDeliveryListRequest } from
  '../../../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import { salesUiButton, salesUiCard, salesErrorKey } from '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import { useSalesDeliveryPage, useSalesDeliveryRecord, salesDocumentApi } from '../hooks/useSalesDocumentResources'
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
  const tr = (fa: string, ps: string, en: string): string =>
    i18n.language.startsWith('ps') ? ps : i18n.language.startsWith('fa') ? fa : en
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState<SalesDeliverySummary | null>(null)
  const [creating, setCreating] = useState(false)
  const [posting, setPosting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copyFailed, setCopyFailed] = useState(false)
  const pending = useRef(false)
  const active = useRef(true)
  useEffect(() => {active.current = true; return () => {active.current = false}}, [])
  const request: SalesDeliveryListRequest | null = canView ? {...scope, page, pageSize: 20} : null
  const result = useSalesDeliveryPage(identityKey, request, revision)
  const detail = useSalesDeliveryRecord(identityKey, canView ? scope : null, selected?.id ?? null, revision)
  const record = detail.record && detail.record.id === selected?.id &&
    detail.record.version === selected.version ? detail.record : null
  const pages = Math.max(1, Math.ceil(result.total / 20))
  const select = (item: SalesDeliverySummary): void => {
    if (pending.current) return
    setSelected(item)
    setError(null)
    setCopyFailed(false)
  }
  const refresh = (): void => {
    if (pending.current) return
    setRevision(value => value + 1)
    setError(null)
  }
  const post = async (): Promise<void> => {
    if (!record || pending.current) return
    const local = record.status === 'DRAFT'
    if (local ? !canLocalPost : !canPost || record.status !== 'APPROVED') return
    const confirmation = tr(
      'آیا اجناس بررسی و واقعاً به مشتری تحویل شده‌اند؟ با تأیید، موجودی کاهش می‌یابد.',
      'ایا توکي کتل شوي او پېرودونکي ته سپارل شوي؟ په تایید سره موجودي کمېږي.',
      'Confirm that the goods were checked and physically handed to the customer. Inventory will be reduced.')
    if (!window.confirm(confirmation)) return
    const id = record.id
    const version = record.version
    pending.current = true
    setPosting(true)
    setError(null)
    setCopyFailed(false)
    try {
      const posted = await salesDocumentApi.deliveries.post({
        ...scope, deliveryId: id, version, ...(local ? {confirmed: true as const} : {})
      })
      if (!posted || posted.deliveryId !== id || posted.status !== 'POSTED' ||
        posted.version !== version + (local ? 2 : 1) || !Array.isArray(posted.stockMovementIds)) {
        throw new Error('INVALID_RESPONSE')
      }
      if (active.current) {
        setSelected(null)
        setRevision(value => value + 1)
      }
    } catch (problem: unknown) {
      if (active.current) setError(salesErrorKey(problem))
    } finally {
      pending.current = false
      if (active.current) setPosting(false)
    }
  }
  return <div className="grid gap-3 2xl:grid-cols-[minmax(340px,0.8fr)_minmax(0,1.6fr)]">
    <section className={`${salesUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{t('sections.deliveries', {defaultValue: 'Deliveries'})}</h2>
        <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={posting || !canView} onClick={refresh}>
          {t('actions.refresh', {defaultValue: 'Refresh'})}</button>
      </div>
      {canManage && <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={posting}
        aria-expanded={creating} onClick={() => setCreating(value => !value)}>
        {t('actions.createDelivery', {defaultValue: 'Create delivery draft'})}</button>}
      <SalesOrderWorkflowFeedback loading={result.loading} error={result.error}/>
      <UiTable density="compact" label={t('sections.deliveries')}>
          <UiTableHead>
          <tr>
          <UiTh>{tr('شماره سند','د سند شمېره','Document')}</UiTh>
          <UiTh>{t('fields.status')}</UiTh>
          </tr>
          </UiTableHead>
          <tbody>{result.items.map(item=><tr key={item.id} data-selected={selected?.id===item.id}>
          <UiTd><button type="button" className="mb-pro-row-button" disabled={posting} aria-pressed={selected?.id===item.id} onClick={()=>select(item)}><bdi>{item.deliveryCode}</bdi></button></UiTd>
          <UiTd>{t(`statuses.${item.status}`,{defaultValue:item.status})}</UiTd>
          </tr>)}</tbody>
          </UiTable>
      {!result.loading && !result.items.length && !result.error && <p className="text-sm text-content-secondary">
        {t('states.emptyDeliveries', {defaultValue: 'No delivery documents found.'})}</p>}
      <UiPagination label={t('common.page')} previous={t('actions.previous')} next={t('actions.next')}
        busy={posting || result.loading || !canView} canPrevious={page>1} canNext={page<pages}
        onPrevious={()=>setPage(value=>Math.max(1,value-1))} onNext={()=>setPage(value=>Math.min(pages,value+1))}>
        <bdi>{page} / {pages}</bdi>
      </UiPagination>
    </section>
    <div className="min-w-0 space-y-3">
      {creating && canManage && <SalesDeliveryCreateForm key={`${identityKey}:create-delivery`}
        identityKey={identityKey} scope={scope} onCreated={created => {
          if (created.legalEntityId !== scope.legalEntityId || created.branchId !== scope.branchId) return
          setCreating(false)
          select(created)
          setPage(1)
          refresh()
        }} onCancel={() => setCreating(false)}/>}
      {selected && <section className={`${salesUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
        <h3 className="font-semibold"><bdi>{selected.deliveryCode}</bdi></h3>
        <p className="text-sm">{t('fields.status')}: {t(`statuses.${selected.status}`, {defaultValue: selected.status})}</p>
        <SalesOrderWorkflowFeedback loading={detail.loading || posting} error={error ?? detail.error}/>
        {error && <div role="alert" className="space-y-2 text-sm">
          <p>{tr('نتیجه ثبت خروج نیاز به بررسی دارد؛ وضعیت سند و موجودی را تازه‌سازی کنید و از ثبت مجدد بدون بررسی خودداری کنید.',
            'د توکو د وتلو پایله باید وکتل شي؛ د سند او موجودۍ حالت تازه کړئ او بې له کتنې بیا ثبت مه کوئ.',
            'Review the delivery status and stock before another posting attempt; the previous outcome may be uncertain.')}</p>
          <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} onClick={() => {
            setCopyFailed(false)
            void navigator.clipboard.writeText(`sales.deliveries.post: ${error}`).catch(() => setCopyFailed(true))
          }}>{tr('کپی کد خطا', 'د خطا کوډ کاپي کړئ', 'Copy error code')}</button>
          {copyFailed && <p>{tr('کپی ناموفق بود.', 'کاپي ناکامه شوه.', 'Copy failed.')}</p>}
        </div>}
        {record && <>
          <p className="text-sm">{t('fields.deliveryMethod')}: {t(`deliveryMethods.${record.deliveryMethod}`, {defaultValue: record.deliveryMethod})}</p>
          <p className="text-sm">{record.customerName ?? '—'}</p>
          <h4 className="font-semibold">{t('fields.lines')}</h4>
          <UiTable density="compact" bounded label={t('fields.lines')}>
          <UiTableHead>
          <tr>
          <UiTh>{tr('جنس','توکی','Product')}</UiTh>
          <UiTh align="end">{tr('تعداد درخواستی','غوښتل شوی مقدار','Requested quantity')}</UiTh>
          <UiTh align="end">{t('fields.postedQuantity')}</UiTh>
          <UiTh>{tr('واحد','واحد','Unit')}</UiTh>
          <UiTh>{t('fields.status')}</UiTh>
          </tr>
          </UiTableHead>
          <tbody>{record.lines.map(line=><tr key={line.id}>
          <UiTd><UiCellText value={line.productName??'—'}/></UiTd>
          <UiTd numeric><bdi dir="ltr" className="mb-pro-number">{formatDisplayScaled(line.requestedQuantityScaled,line.quantityScale)}</bdi></UiTd>
          <UiTd numeric><bdi dir="ltr" className="mb-pro-number">{formatDisplayScaled(line.postedQuantityScaled,line.quantityScale)}</bdi></UiTd>
          <UiTd><UiCellText value={line.unitName}/></UiTd>
          <UiTd>{t(`statuses.${line.status}`,{defaultValue:line.status})}</UiTd>
          </tr>)}</tbody>
          </UiTable>
          {canLocalPost && record.status === 'DRAFT' && !error && <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`}
            disabled={posting} onClick={() => void post()}>
            {tr('تأیید و ثبت خروج اجناس', 'د توکو وتل تایید او ثبت کړئ', 'Confirm and post issue')}</button>}
          {canPost && record.status === 'APPROVED' && !error && <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`}
            disabled={posting} onClick={() => void post()}>
            {t('actions.postDelivery', {defaultValue: 'Post inventory issue'})}</button>}
        </>}
        {!record && !detail.loading && !detail.error && <p className="text-sm text-content-secondary">
          {t('messages.staleRecord')}</p>}
        <p className="text-xs text-content-secondary">{t('messages.deliveryGate', {
          defaultValue: 'Inventory posting requires an eligible delivery and verified stock evidence.'})}</p>
      </section>}
    </div>
  </div>
}
