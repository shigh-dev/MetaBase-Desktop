// src/renderer/src/features/purchasing/components/PurchaseAccountingSetupPanel.tsx
import { useRef, useState } from 'react'
import { Settings2, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PURCHASE_INVOICE_METHODS, isMatchingPurchaseAccountingSetup } from '../../../../../shared/contracts/purchase-invoices'
import type { PurchaseAccountingSetupRequest, PurchaseAccountingSetupResult, PurchaseAccountingSetupAction } from '../../../../../shared/contracts/purchase-invoices'
import { purchasingUiButton } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'

interface Props {
  readonly scope: PurchasingBranchScope
  readonly goodsReceiptId: string
  readonly disabled: boolean
  readonly onBusyChange?: (busy: boolean) => void
  readonly onApplied?: () => void
}
const copy = {
  fa: { title: 'آماده‌سازی حسابداری خرید', help: 'برای نخستین خرید یا فروشنده‌ای که حساب پرداختنی متصل ندارد. این عملیات تنظیمات مالی واحد تجاری را تغییر می‌دهد، اما فاکتور یا بدهی ثبت نمی‌کند.', preview: 'بررسی آمادگی', apply: 'اعمال تنظیمات', confirm: 'تغییرات پیشنهادی حسابداری و بازه دوره مالی را تأیید می‌کنم.', ready: 'تنظیمات موردنیاز آماده است.', done: 'تنظیمات اعمال شد. اکنون می‌توانید ادامه دهید.', error: 'آماده‌سازی انجام نشد. مجوزها، تنظیمات موجود، ارز پایه و وضعیت دوره مالی را بررسی کنید. تنظیمات ناسازگار بازنویسی نمی‌شوند.', period: 'بازه دوره مالی (پایان غیرشامل)', actions: { CREATE_FISCAL_YEAR: 'ایجاد سال مالی مطابق تقویم و تنظیمات واحد تجاری', OPEN_FISCAL_YEAR: 'باز کردن سال مالی موجود', CREATE_PERIOD: 'ایجاد دوره مالی سالانه با ثبت خودکار', ENABLE_PERIOD: 'فعال کردن ثبت خودکار در دوره مالی موجود', CREATE_LEDGER_ACCOUNTS: 'ایجاد حساب دارایی موجودی و حساب پرداختنی تجاری', CREATE_RULES: 'فعال‌سازی دو قاعده بدهکار و بستانکار خرید', CREATE_PAYABLE: 'ایجاد حساب پرداختنی فروشنده به ارز پایه', LINK_PAYABLE: 'پیوند حساب پرداختنی بدون سابقه به دفتر کل', CREATE_TAX_ACCOUNT: 'ایجاد حساب دارایی مالیات قابل‌استرداد', ENABLE_TAX_RULES: 'فعال‌سازی نسخه سه‌سطری قواعد خرید با حفظ تاریخچه' } },
  ps: { title: 'د پېرلو حسابداري چمتو کول', help: 'د لومړي پېر یا د بې تړاوه پور حساب لرونکي پلورونکي لپاره. دا مالي امستنې بدلوي، خو بل یا پور نه ثبتوي.', preview: 'چمتووالی کتل', apply: 'امستنې پلي کول', confirm: 'وړاندیز شوي بدلونونه او مالي موده تاییدوم.', ready: 'اړینې امستنې چمتو دي.', done: 'امستنې پلي شوې. دوام ورکړئ.', error: 'چمتووالی ناکام شو. اجازې، شته امستنې، بنسټیز اسعار او مالي موده وګورئ. ناسازګارې امستنې نه بدلېږي.', period: 'مالي موده (د پای نېټه نه شامله)', actions: { CREATE_FISCAL_YEAR: 'د امستنو له مخې مالي کال جوړول', OPEN_FISCAL_YEAR: 'شته مالي کال پرانیستل', CREATE_PERIOD: 'کلنۍ مالي موده له اتومات ثبت سره جوړول', ENABLE_PERIOD: 'په شته مالي موده کې اتومات ثبت فعالول', CREATE_LEDGER_ACCOUNTS: 'د زېرمې او پور حسابونه جوړول', CREATE_RULES: 'د پېرلو دوه حسابداري قواعد فعالول', CREATE_PAYABLE: 'د پلورونکي پور حساب په بنسټیزو اسعارو جوړول', LINK_PAYABLE: 'بې سابقې پور حساب له عمومي دفتر سره تړل', CREATE_TAX_ACCOUNT: 'د بېرته ترلاسه کېدونکې مالیې حساب جوړول', ENABLE_TAX_RULES: 'د پخوانیو قواعدو په ساتلو سره د پېرلو درې کرښیز قواعد فعالول' } },
  en: { title: 'Purchase accounting setup', help: 'For the first purchase or an unlinked supplier payable. This changes legal-entity accounting settings; it does not post an invoice or create a debt.', preview: 'Check readiness', apply: 'Apply setup', confirm: 'I approve the proposed accounting changes and period dates.', ready: 'The required settings are ready.', done: 'Settings applied. You can continue.', error: 'Setup could not be completed. Check permissions, existing accounting settings, base currency and period status. Incompatible settings will not be overwritten.', period: 'Accounting period (exclusive end)', actions: { CREATE_FISCAL_YEAR: 'Create fiscal year from entity settings', OPEN_FISCAL_YEAR: 'Open existing fiscal year', CREATE_PERIOD: 'Create annual period with automatic posting', ENABLE_PERIOD: 'Enable automatic posting in existing period', CREATE_LEDGER_ACCOUNTS: 'Create inventory asset and trade payable accounts', CREATE_RULES: 'Activate purchase debit and credit rules', CREATE_PAYABLE: 'Create supplier payable in base currency', LINK_PAYABLE: 'Link unused supplier payable to general ledger', CREATE_TAX_ACCOUNT: 'Create recoverable tax asset account', ENABLE_TAX_RULES: 'Activate three-line purchase rules, preserving prior versions' } }
} satisfies Record<string, { title: string; help: string; preview: string; apply: string; confirm: string; ready: string; done: string; error: string; period: string; actions: Record<PurchaseAccountingSetupAction,string> }>

const taxCopy = {
  fa: { optIn: 'فعال‌سازی حسابداری مالیات قابل‌استرداد (VAT خارج از قیمت)', help: 'فقط اگر واحد تجاری مجاز به استرداد تمام مالیات‌های خریدی است که این مسیر پشتیبانی می‌کند، انتخاب کنید. این تنظیم برای تمام شعب واحد تجاری اعمال می‌شود؛ نرخ یا قاعده مالیاتی ایجاد نمی‌کند و خودکار غیرفعال نمی‌شود.', enabled: 'قواعد مالیات قابل‌استرداد آماده‌اند یا با اعمال این پیشنهاد آماده می‌شوند.' },
  ps: { optIn: 'د بېرته ترلاسه کېدونکې مالیې حسابداري فعالول (له بیې بهر VAT)', help: 'یوازې هغه وخت یې وټاکئ چې سوداګریز واحد د دې لارې د ټولو ملاتړ شویو پېرلو مالیو د بېرته ترلاسه کولو حق ولري. دا د واحد پر ټولو څانګو پلي کېږي، د مالیې نرخ یا قاعده نه جوړوي او په اتومات ډول نه غیرفعالېږي.', enabled: 'د بېرته ترلاسه کېدونکې مالیې قواعد چمتو دي یا د دې وړاندیز په پلي کولو چمتو کېږي.' },
  en: { optIn: 'Enable recoverable purchase tax accounting (exclusive VAT)', help: 'Select only if the legal entity is entitled to recover all purchase taxes supported by this workflow. This applies to every branch of the legal entity; it does not create tax rates or tax rules, and it is not automatically disabled.', enabled: 'Recoverable tax rules are ready or will be ready after applying this plan.' }
} as const

export default function PurchaseAccountingSetupPanel({ scope, goodsReceiptId, disabled, onApplied, onBusyChange }: Props) {
  const { i18n } = useTranslation('purchasing')
  const language = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'
  const text = copy[language]
  const taxText = taxCopy[language]
  const [enableRecoverableTax, setEnableRecoverableTax] = useState(false)
  const [plan, setPlan] = useState<PurchaseAccountingSetupResult | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const busy = useRef(false)
  async function run(apply: boolean): Promise<void> {
    if (disabled || busy.current || (apply && (!plan || plan.applied || !confirmed || !plan.actions.length))) return
    const request: PurchaseAccountingSetupRequest = apply && plan
      ? { ...scope, goodsReceiptId, enableRecoverableTax, action: 'APPLY', fingerprint: plan.fingerprint, confirmed: true }
      : { ...scope, goodsReceiptId, enableRecoverableTax, action: 'PREVIEW' }
    if (!apply) setPlan(null)
    busy.current = true; onBusyChange?.(true); setSaving(true); setError(false); setConfirmed(false)
    try {
      const value = await window.api.rpc.invoke<unknown>(PURCHASE_INVOICE_METHODS.ACCOUNTING_SETUP, request)
      if (!isMatchingPurchaseAccountingSetup(value, request)) throw new Error('INVALID_RESPONSE')
      setPlan(value)
      if (value.applied) onApplied?.()
    } catch { setError(true); setPlan(null) }
    finally { busy.current = false; setSaving(false); onBusyChange?.(false) }
  }
  const date = (value: string, zone: string) => {
    try { return new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value)) }
    catch { return value }
  }
  return <details className="rounded-app-md border border-line p-3 space-y-2">
    <summary className="cursor-pointer text-sm font-medium"><Settings2 size={16} aria-hidden className="inline me-2"/>{text.title}</summary>
    <p className="text-sm text-content-secondary">{text.help}</p>
    <label className="flex gap-2 items-start text-sm">
      <input type="checkbox" checked={enableRecoverableTax} disabled={disabled || saving} onChange={e => {
        setEnableRecoverableTax(e.target.checked); setPlan(null); setConfirmed(false); setError(false)
      }}/>{taxText.optIn}
    </label>
    <p className="text-xs text-content-secondary">{taxText.help}</p>
    <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={disabled || saving} onClick={() => void run(false)}>{text.preview}</button>
    {error && <p role="alert" className="text-sm text-danger">{text.error}</p>}
    {plan && <section className="space-y-2 text-sm" aria-live="polite">
      <p>{text.period}: <bdi>{date(plan.startsAt, plan.timeZone)} – {date(plan.endsAt, plan.timeZone)} ({plan.timeZone})</bdi> · {plan.currencyCode}</p>
      {plan.recoverableTaxEnabled && <p>{taxText.enabled}</p>}
      {plan.applied ? <p>{text.done}</p> : !plan.actions.length ? <p>{text.ready}</p> : <>
        <ul className="list-disc ps-5">{plan.actions.map(action => <li key={action}>{text.actions[action]}</li>)}</ul>
        <label className="flex gap-2 items-center"><input type="checkbox" checked={confirmed} disabled={disabled || saving} onChange={e => setConfirmed(e.target.checked)}/>{text.confirm}</label>
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={disabled || saving || !confirmed} onClick={() => void run(true)}><ShieldCheck size={16} aria-hidden className="inline me-2"/>{text.apply}</button>
      </>}
    </section>}
  </details>
}
