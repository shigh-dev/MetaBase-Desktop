import { formatDocumentMoney, useDocumentCurrencyScales } from '../../../lib/number-format'
import { UiTable, UiTableHead, UiTh, UiTd } from '../../../components/ui/UiTable'
// src/renderer/src/features/sales/components/SalesInvoiceReadinessPanel.tsx
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SALES_INVOICE_READINESS_METHODS,
  isMatchingSalesInvoiceReadinessReport } from '../../../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'
import type { SalesInvoiceSummary } from '../../../../../shared/contracts/sales/sales-invoices/sales-invoices'
import type { SalesInvoiceReadinessReport } from
  '../../../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'
import { salesDocumentApi } from '../hooks/useSalesDocumentResources'
import { salesErrorKey, salesUiButton, salesUiCard } from
  '../hooks/useSalesOrderResources'
import type { SalesBranchScope } from '../hooks/useSalesOrderResources'
import SalesOrderWorkflowFeedback from './SalesOrderWorkflowFeedback'

export interface SalesInvoiceReadinessPanelProps {
  readonly identityKey: string
  readonly scope: SalesBranchScope
  readonly invoiceId: string
  readonly onApproved: (invoice: SalesInvoiceSummary) => void
}
export default function SalesInvoiceReadinessPanel({identityKey, scope,
  invoiceId, onApproved}: SalesInvoiceReadinessPanelProps): React.JSX.Element {
  const {t, i18n} = useTranslation('sales')
  const lang = i18n.language
  const tr = (fa: string, ps: string, en: string) => lang.startsWith('ps') ? ps : lang.startsWith('fa') ? fa : en
  const postingIssues: Record<string, string> = {
    POSTING_PERMISSION_REQUIRED: tr('مجوز ثبت مالی یا دستگاه تأییدشده لازم است.','د مالي ثبت اجازه یا تایید شوی وسیله اړینه ده.','Financial posting permission or verified device required.'),
    POSTING_PERIOD_REQUIRED: tr('دوره مالی باز و معتبر لازم است.','پرانیستې او معتبره مالي دوره اړینه ده.','An open valid accounting period is required.'),
    POSTING_RULES_REQUIRED: tr('چهار قاعده فعال و معتبر ثبت فروش لازم است.','د پلور څلور فعالې او معتبرې قاعدې اړینې دي.','Four active valid sales posting rules are required.'),
    POSTING_ACCOUNTS_REQUIRED: tr('حساب دریافتنی، درآمد، هزینه و موجودی باید معتبر و هماهنگ باشند.','د ترلاسه کولو، عاید، لګښت او موجودي حسابونه باید معتبر وي.','Receivable, revenue, cost and inventory accounts must be valid and consistent.'),
    POSTING_COST_INVALID: tr('شواهد بهای تمام‌شده یا گردش موجودی معتبر نیست.','د توکو لګښت یا موجودي شواهد ناسم دي.','Stock issue or cost evidence is invalid.'),
    POSTING_INVOICE_INVALID: tr('اطلاعات یا تأیید فاکتور برای ثبت مالی معتبر نیست.','د بل معلومات یا تایید د مالي ثبت لپاره معتبر نه دي.','Invoice data or approval is invalid for posting.'),
    POSTING_JOURNAL_CONFLICT: tr('سند مالی مرتبط قبلاً وجود دارد.','اړوند مالي سند مخکې شته.','A related journal already exists.'),
    POSTING_BASE_CURRENCY_REQUIRED: tr('ارز پایه و نرخ تبدیل معتبر برای ثبت مالی لازم است.','ثبت یوازې په عملیاتي اسعارو کې مجاز دی.','Functional currency is required.'),
    POSTING_JOURNAL_INVALID: tr('فاکتور ثبت‌شده سند مالی معتبر ندارد؛ بررسی لازم است.','ثبت شوی بل معتبر مالي سند نه لري.','Posted invoice has invalid journal evidence; investigation required.')
  }
  const [confirmed, setConfirmed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const busy = useRef(false)
  const mounted = useRef(false)
  const submittingKey = useRef<string | null>(null)
  const [copyFailed, setCopyFailed] = useState(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const [revision, setRevision] = useState(0)
  const [state, setState] = useState<{key: string; report: SalesInvoiceReadinessReport | null;
    error: string | null; loading: boolean}>({key: '', report: null, loading: false, error: null})
  const key = `${identityKey}:${scope.legalEntityId}:${scope.branchId}:${invoiceId}:${revision}`
  useEffect(() => {
    let active = true
    setConfirmed(false)
    setState({key, report: null, error: null, loading: true})
    void salesDocumentApi.invoices.readiness({...scope, invoiceId}).then((report) => {
      if (!active) return
      if (!isMatchingSalesInvoiceReadinessReport(report, { ...scope, invoiceId }))
        throw new Error('INVALID_RESPONSE')
      setState({key, report, error: null, loading: false})
    }).catch((problem: unknown) => {
      if (active) setState({key, report: null, loading: false,
        error: salesErrorKey(problem)})
    })
    return () => {active = false}
  }, [key, scope.legalEntityId, scope.branchId, invoiceId])
  const report = state.key === key ? state.report : null
  const scales = useDocumentCurrencyScales(identityKey,scope,report?.currencies.map(row=>row.currencyCode)??[],revision)
  async function submit(post: boolean): Promise<void> {
    if (!report || !(post ? report.canPostNow : report.canApproveLocal) || !confirmed || busy.current) return
    const submittedKey = key
    submittingKey.current = submittedKey
    busy.current = true; setSaving(true); setFailure(null); setCopyFailed(false)
    try {
      const result = await window.api.rpc.invoke<SalesInvoiceSummary>(post ? SALES_INVOICE_READINESS_METHODS.POST : SALES_INVOICE_READINESS_METHODS.APPROVE_LOCAL,
        { ...scope, invoiceId, version: report.invoiceVersion, confirmed: true, ...(post ? {} : { acceptsCustomerCredit: true }) })
      if (!result || result.id !== invoiceId || result.legalEntityId !== scope.legalEntityId || result.branchId !== scope.branchId ||
        result.status !== (post ? 'POSTED' : 'APPROVED') || result.version !== report.invoiceVersion + 1) throw new Error('INVALID_RESPONSE')
      if (mounted.current && submittingKey.current === submittedKey) {
        setConfirmed(false)
        onApproved(result)
      }
    } catch (error: unknown) {
      if (mounted.current && submittingKey.current === submittedKey) {
        setConfirmed(false)
        setFailure(salesErrorKey(error))
        setState({key: submittedKey, report: null, error: null, loading: false})
      }
    } finally {
      busy.current = false
      if (mounted.current && submittingKey.current === submittedKey) setSaving(false)
      submittingKey.current = null
    }
  }
  return <section className={`${salesUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
    <div className="flex items-center justify-between gap-2">
      <h4 className="font-semibold">{t('sections.readiness', {defaultValue: 'Invoice readiness'})}</h4>
      <button className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} type="button" disabled={saving} onClick={() => {setFailure(null); setConfirmed(false); setRevision((v) => v + 1)}}>
        {t('actions.refresh')}</button>
    </div>
    <SalesOrderWorkflowFeedback loading={state.key !== key || state.loading}
      error={state.key === key ? state.error : null}/>
    {failure && <div role="alert" className="space-y-2 text-sm text-danger">
      <p>{t(failure, {defaultValue: t('errors.INTERNAL_ERROR')})}</p>
      <p>{tr('پیش از تلاش دوباره، وضعیت فاکتور را تازه‌سازی کنید. ممکن است عملیات قبلی ثبت شده باشد.',
        'له بیا هڅې مخکې د بل حالت تازه کړئ. ښايي مخکینی عملیات ثبت شوي وي.',
        'Refresh the invoice status before trying again; the previous operation may have completed.')}</p>
      <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} onClick={() => {
        setCopyFailed(false)
        void navigator.clipboard.writeText(failure).catch(() => setCopyFailed(true))
      }}>{tr('کپی کد خطا', 'د تېروتنې کوډ کاپي کړئ', 'Copy error code')}</button>
      {copyFailed && <p>{tr('کپی خطا ناموفق بود.', 'تېروتنه کاپي نه شوه.', 'Copy failed.')}</p>}
    </div>}
    {report && !failure && <>
      <p>{t('fields.taxState')}: {report.invoiceTaxFinalized ? tr('نهایی','وروستی','Final') : t('messages.invoiceTaxPending')}</p>
      <UiTable density="compact" label={t('sections.readiness')}>
          <UiTableHead>
          <tr>
          <UiTh>{t('fields.currency')}</UiTh>
          <UiTh align="end">{tr('مجموع','ټول','Total')}</UiTh>
          <UiTh>{t('fields.receivableAccount')}</UiTh>
          </tr>
          </UiTableHead>
          <tbody>{report.currencies.map(currency=><tr key={currency.currencyCode}>
          <UiTd><bdi dir="ltr" className="mb-pro-number">{currency.currencyCode}</bdi></UiTd>
          <UiTd numeric><bdi dir="ltr" className="mb-pro-number">{formatDocumentMoney(currency.totalAmountMinor,currency.currencyCode,scales,t('common.minorUnits'))}</bdi></UiTd>
          <UiTd>{t(currency.receivableAccountReady?'common.yes':'common.no')}</UiTd>
          </tr>)}</tbody>
          </UiTable>
      {report.issues.length > 0 && <ul className="list-inside list-disc text-sm text-content-secondary">
        {report.issues.map((issue) => <li key={issue}>
          {t(`readinessIssues.${issue}`, {defaultValue: issue === 'SOURCE_COST_EVIDENCE_MISSING' ? tr('شواهد بهای تمام‌شده خروج موجودی موجود نیست.','د وتلو توکو د لګښت شواهد نشته.','Stock issue cost evidence is missing.') : issue === 'LOCAL_OWNER_REQUIRED' ? tr('تأیید فقط برای مالک یگانه مجاز است.','تایید یوازې د یوازیني مالک لپاره دی.','Sole owner required.') : issue === 'LOCAL_TAX_UNSUPPORTED' ? tr('قاعده مالیاتی فعلی در این مسیر پشتیبانی نمی‌شود.','د مالیې اوسنۍ قاعده نه ملاتړ کېږي.','Current tax rule is unsupported.') : postingIssues[issue] ?? issue})}</li>)}
      </ul>}
      {report.canApproveLocal && <div className="space-y-2">
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={saving}
          onChange={e => setConfirmed(e.target.checked)}/>{tr('مبلغ فاکتور و مسئولیت اعتبار مشتری را تأیید می‌کنم.','د بل اندازه او د پېرودونکي اعتبار منم.','I confirm the invoice amount and accept responsibility for customer credit.')}</label>
        <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={!confirmed || saving} onClick={() => void submit(false)}>{tr('تأیید فاکتور','بل تایید کړئ','Approve invoice')}</button>
      </div>}
      {report.canPostNow && <div className="space-y-2">
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={saving}
          onChange={e => setConfirmed(e.target.checked)}/>{tr('ثبت نهایی درآمد، بدهی مشتری و بهای تمام‌شده را تأیید می‌کنم.','د عاید، د پېرودونکي پور او لګښت وروستی ثبت منم.','I confirm final posting of revenue, customer debt and cost of goods.')}</label>
        <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={!confirmed || saving} onClick={() => void submit(true)}>{tr('ثبت مالی فاکتور','د بل مالي ثبت','Post invoice')}</button>
      </div>}
      {report.financialPostingPerformed && <p role="status">{tr('سند مالی ثبت شد','مالي سند ثبت شو','Journal posted')}: {report.journalCode}</p>}
      {report.status !== 'POSTED' && <p className="text-xs text-content-secondary">{tr('تأیید فاکتور به معنی ثبت مالی نیست.','د بل تایید مالي ثبت نه دی.','Approval is not financial posting.')}</p>}
    </>}
  </section>
}
