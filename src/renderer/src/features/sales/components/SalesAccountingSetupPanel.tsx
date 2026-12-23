// src/renderer/src/features/sales/components/SalesAccountingSetupPanel.tsx
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SALES_ACCOUNTING_SETUP_METHODS, isSalesAccountingSetupResult } from '../../../../../shared/contracts/sales/sales-invoices/sales-accounting-setup'
import type { SalesAccountingSetupScope, SalesAccountingSetupResult, SalesAccountingSetupAction, SalesAccountingSetupBlocker } from '../../../../../shared/contracts/sales/sales-invoices/sales-accounting-setup'
import { salesErrorKey, salesUiButton, salesUiCard } from '../hooks/useSalesOrderResources'

interface SalesAccountingSetupPanelProps {
  readonly identityKey: string
  readonly scope: SalesAccountingSetupScope
  readonly onApplied: () => void
}
export default function SalesAccountingSetupPanel(props: SalesAccountingSetupPanelProps): React.JSX.Element {
  const { scope, identityKey } = props
  return <SetupPanel key={`${identityKey}:${scope.legalEntityId}:${scope.branchId}:${scope.invoiceId}:${scope.version}`} {...props}/>
}
function SetupPanel({ scope,onApplied }: SalesAccountingSetupPanelProps): React.JSX.Element {
  const { t,i18n } = useTranslation('sales')
  const tr = (fa: string,ps: string,en: string): string => i18n.language.startsWith('fa') ? fa : i18n.language.startsWith('ps') ? ps : en
  const [report,setReport] = useState<SalesAccountingSetupResult | null>(null)
  const [confirmed,setConfirmed] = useState(false)
  const [busy,setBusy] = useState(false)
  const [failure,setFailure] = useState<string | null>(null)
  const [needsReview,setNeedsReview] = useState(false)
  const [copyFailed,setCopyFailed] = useState(false)
  const mounted = useRef(false), pending = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } },[])
  const actions: Record<SalesAccountingSetupAction,string> = {
    EXPAND_RECEIVABLE_CURRENCY: tr('فعال‌سازی ارزهای فروش در حساب دریافتنی','د ترلاسه کېدونکو پیسو څو اسعار فعالول','Enable multiple currencies on sales receivables'),
    CREATE_RECEIVABLE_LEDGER: tr('ایجاد حساب دریافتنی مشتریان','د پېرودونکو د ترلاسه کېدونکو پیسو حساب جوړول','Create trade receivables ledger'),
    CREATE_REVENUE_LEDGER: tr('ایجاد حساب درآمد فروش','د پلور د عاید حساب جوړول','Create sales revenue ledger'),
    CREATE_COGS_LEDGER: tr('ایجاد حساب بهای تمام‌شده','د پلورل شوو توکو د لګښت حساب جوړول','Create cost of goods sold ledger'),
    CREATE_POSTING_RULES: tr('ایجاد چهار قاعده ثبت مالی فروش','د پلور څلور حسابداري قاعدې جوړول','Create four sales posting rules'),
    CREATE_CUSTOMER_ACCOUNT: tr('ایجاد حساب دریافتنی این مشتری','د دې پېرودونکي حساب جوړول','Create this customer’s receivable account'),
    LINK_CUSTOMER_ACCOUNT: tr('اتصال حساب بدون سابقه مشتری به دفتر کل','د پېرودونکي بې سابقې حساب له دفتر سره تړل','Link unused customer account to ledger')
  }
  const blockers: Record<SalesAccountingSetupBlocker,string> = {
    OWNER_OR_SETTINGS_REQUIRED: tr('مالک یگانه و تنظیمات فروش محلی لازم است.','یوازینی مالک او د محلي پلور امستنې اړینې دي.','Sole owner and local sales settings required.'),
    INVOICE_NOT_ELIGIBLE: tr('فاکتور یا نسخه آن معتبر نیست؛ صفحه را تازه کنید.','بل یا نسخه یې معتبره نه ده؛ پاڼه تازه کړئ.','Invoice or version is not eligible; refresh.'),
    FUNCTIONAL_CURRENCY_REQUIRED: tr('فاکتور باید با ارز عملیاتی کسب‌وکار باشد.','بل باید په اصلي اسعارو وي.','Invoice must use functional currency.'),
    OPEN_PERIOD_REQUIRED: tr('دوره مالی باز و معتبر لازم است.','پرانیستې معتبره مالي دوره اړینه ده.','An eligible open accounting period is required.'),
    INVENTORY_ACCOUNT_REQUIRED: tr('حساب موجودی خرید و سند خرید ثبت‌شده معتبر لازم است.','د پېرود موجودۍ حساب او معتبر ثبت شوی سند اړین دي.','Verified purchase inventory account and posted purchase journal required.'),
    LEDGER_CONFLICT: tr('حساب موجود با تنظیمات فروش سازگار نیست؛ تغییر خودکار انجام نشد.','موجود حساب د پلور له امستنو سره سمون نه لري.','Existing ledger conflicts with sales setup; no automatic change.'),
    RULE_CONFLICT: tr('قواعد حسابداری موجود نیازمند بررسی هستند.','موجودې حسابداري قاعدې بیاکتنې ته اړتیا لري.','Existing posting rules require review.'),
    CUSTOMER_ACCOUNT_CONFLICT: tr('حساب مشتری دارای سابقه، محدودیت یا اتصال ناسازگار است.','د پېرودونکي حساب سابقه، محدودیت یا ناسمه اړیکه لري.','Customer account has activity, restrictions or incompatible linkage.'),
    CUSTOMER_CREDIT_POLICY_EXISTS: tr('شرایط رسمی اعتبار مشتری باید جداگانه بررسی شود.','د پېرودونکي رسمي اعتباري شرایط باید وکتل شي.','Formal customer credit terms require separate review.')
  }
  async function execute(apply: boolean): Promise<void> {
    if (pending.current || (apply && (!confirmed || report?.status !== 'PREVIEW' || !!report.blocker || !report.fingerprint))) return
    const fingerprint = report?.fingerprint
    const request = { legalEntityId: scope.legalEntityId,branchId: scope.branchId,invoiceId: scope.invoiceId,version: scope.version }
    pending.current = true; setBusy(true); setFailure(null); setCopyFailed(false); setConfirmed(false); setReport(null); setNeedsReview(false)
    try {
      const response: unknown = await window.api.rpc.invoke(apply ? SALES_ACCOUNTING_SETUP_METHODS.APPLY : SALES_ACCOUNTING_SETUP_METHODS.PREVIEW,
        apply ? { ...request,fingerprint,confirmed: true } : request)
      if (!isSalesAccountingSetupResult(response) || response.invoiceId !== scope.invoiceId || response.version !== scope.version ||
        response.legalEntityId !== scope.legalEntityId || response.branchId !== scope.branchId ||
        (apply ? response.status === 'PREVIEW' : response.status === 'APPLIED')) throw new Error('INVALID_RESPONSE')
      if (mounted.current) { setReport(response); if (apply && (response.status === 'APPLIED' || response.status === 'READY')) onApplied() }
    } catch (error: unknown) { if (mounted.current) {setFailure(salesErrorKey(error)); setNeedsReview(apply)} }
    finally { pending.current = false; if (mounted.current) setBusy(false) }
  }
  const diagnostic = failure ?? report?.blocker ?? null
  return <section className={`${salesUiCard} mb-panel p-3! space-y-3`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="font-semibold">{tr('آماده‌سازی حسابداری فروش','د پلور حسابداري چمتو کول','Sales accounting setup')}</h4>
      <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={busy} onClick={() => void execute(false)}>{tr('بررسی تنظیمات','امستنې وګورئ','Preview setup')}</button>
    </div>
    {busy && <p role="status" className="text-sm">{tr('در حال بررسی…','کتنه روانه ده…','Checking…')}</p>}
    {failure && <div role="alert" className="space-y-2 text-sm text-danger">
      <p>{t(failure,{defaultValue: t('errors.INTERNAL_ERROR')})}</p>
      {needsReview && <p>{tr('نتیجه اعمال تنظیمات نامشخص است. قبل از هر تلاش جدید، تنظیمات را دوباره بررسی کنید.',
        'د امستنو د پلي کېدو پایله روښانه نه ده. د بلې هڅې مخکې یې بیا وګورئ.',
        'The setup outcome is uncertain. Preview current settings before another apply attempt.')}</p>}
    </div>}
    {report?.blocker && <p role="alert" className="text-sm text-danger">{blockers[report.blocker]}</p>}
    {diagnostic && <div><button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} onClick={() => void navigator.clipboard.writeText(diagnostic).then(() => setCopyFailed(false)).catch(() => setCopyFailed(true))}>{tr('کپی خطا','تېروتنه کاپي کړئ','Copy error')}</button>
      {copyFailed && <p role="alert">{tr('کپی ناموفق بود.','کاپي ناکامه شوه.','Copy failed.')}</p>}</div>}
    {report?.status === 'PREVIEW' && !report.blocker && <>
      <p className="text-sm">{tr('حساب موجودی خرید و دوره مالی فعلی حفظ می‌شوند.','د پېرود موجودۍ حساب او مالي دوره ساتل کېږي.','Existing purchase inventory account and fiscal period are preserved.')} ({report.currencyCode})</p>
      <ul className="list-disc ps-5 text-sm">{report.actions.map(action => <li key={action}>{actions[action]}</li>)}</ul>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)}/>{tr('تغییرات حسابداری بالا را تأیید می‌کنم.','پورته حسابداري بدلونونه تاییدوم.','I confirm the accounting changes listed above.')}</label>
      <button type="button" className={`${salesUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={busy || !confirmed || !report.fingerprint} onClick={() => void execute(true)}>{tr('اعمال تنظیمات','امستنې پلي کړئ','Apply setup')}</button>
    </>}
    {(report?.status === 'READY' || report?.status === 'APPLIED') && <p role="status" className="text-sm text-emerald-600">{tr('تنظیمات حسابداری آماده است؛ هیچ فاکتور یا پرداختی ثبت نشده است.','حسابداري چمتو ده؛ هېڅ بل یا تادیه نه ده ثبت شوې.','Accounting setup is ready; no invoice or payment was posted.')}</p>}
  </section>
}
