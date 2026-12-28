import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/purchasing/components/PurchaseInvoiceDetailPanel.tsx
import { useRef, useState } from 'react'
import { ClipboardCheck, Printer, RefreshCw, X } from 'lucide-react'
import { openPrintPreview } from '../../printing/printing.store'
import { useTranslation } from 'react-i18next'
import { PURCHASE_INVOICE_METHODS, isConfirmLocalPurchaseInvoiceRequest, isPostPurchaseInvoiceRequest } from '../../../../../shared/contracts/purchase-invoices'
import type { PurchaseInvoiceIdRequest, PurchaseInvoiceRecord, PurchaseInvoicePostingBlocker } from '../../../../../shared/contracts/purchase-invoices'
import { findPresetUnit } from '../../../../../shared/contracts/product-presets'
import type { PurchaseInvoiceIntegrityResult } from '../../../../../shared/contracts/purchasing-financial-integrity'
import { purchasingApi, purchasingUiButton, purchasingUiCard, usePurchasingMutation, usePurchasingRecord } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'
import PurchaseAccountingSetupPanel from './PurchaseAccountingSetupPanel'
import PurchaseSettlementPanel from './PurchaseSettlementPanel'

export interface PurchaseInvoiceDetailPanelProps {
  readonly identityKey: string
  readonly scope: PurchasingBranchScope | null
  readonly invoiceId: string | null
  readonly canView: boolean
  readonly canInspectIntegrity: boolean
  readonly revision?: number
  readonly onClose: () => void
}

export default function PurchaseInvoiceDetailPanel({ identityKey, scope, invoiceId,
  canView, canInspectIntegrity, revision = 0, onClose }: PurchaseInvoiceDetailPanelProps) {
  const { t, i18n } = useTranslation('purchasing')
  const lang = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'
  const copy = {
    fa: { supplier: 'فروشنده', product: 'جنس', confirm: 'تأیید فاکتور', attest: 'اقلام و مبالغ فاکتور را بررسی و تأیید می‌کنم.', pending: 'فاکتور تأیید شده است؛ ثبت مالی هنوز انجام نشده است.' },
    ps: { supplier: 'پلورونکی', product: 'جنس', confirm: 'بل تاییدول', attest: 'د بل توکي او مبلغونه ګورم او تاییدوم.', pending: 'بل تایید شوی؛ مالي ثبت لا نه دی شوی.' },
    en: { supplier: 'Supplier', product: 'Product', confirm: 'Confirm invoice', attest: 'I have checked and confirm the invoice items and amounts.', pending: 'Invoice confirmed; financial posting has not been performed.' }
  }[lang]
  const financial = {
    fa: { post: 'ثبت نهایی مالی', attest: 'ثبت بدهی فروشنده و سند حسابداری را تأیید می‌کنم.', journal: 'سند حسابداری', done: 'ثبت مالی انجام شده است؛ موجودی دوباره تغییر نکرده است.',
      ACCESS_DENIED: 'مجوز ثبت مالی موجود نیست.', INVOICE_INVALID: 'فاکتور نیازمند بررسی است.', BASE_CURRENCY_REQUIRED: 'فعلاً فقط فاکتور تک‌ارزی به ارز پایه قابل ثبت است.', PERIOD_NOT_READY: 'دوره مالی مجاز برای ثبت خودکار آماده نیست.', RULES_NOT_READY: 'قواعد حسابداری خرید فعال و معتبر نیستند.', ACCOUNTS_NOT_READY: 'حساب موجودی و حساب پرداختنی فروشنده آماده نیستند.', RECEIPT_ALREADY_ACCOUNTED: 'ثبت مالی مرتبط از قبل وجود دارد؛ نیازمند بررسی است.' },
    ps: { post: 'وروستی مالي ثبت', attest: 'د پلورونکي پور او حسابدارۍ سند ثبت تاییدوم.', journal: 'د حسابدارۍ سند', done: 'مالي ثبت ترسره شو؛ زېرمه بیا نه ده بدله شوې.',
      ACCESS_DENIED: 'د مالي ثبت اجازه نشته.', INVOICE_INVALID: 'بل کتنې ته اړتیا لري.', BASE_CURRENCY_REQUIRED: 'اوس یوازې د بنسټیزو اسعارو یو ارزي بل ثبتېږي.', PERIOD_NOT_READY: 'د اتومات ثبت مالي دوره چمتو نه ده.', RULES_NOT_READY: 'د پېرلو حسابدارۍ قواعد فعال او معتبر نه دي.', ACCOUNTS_NOT_READY: 'د زېرمې او پلورونکي د پور حسابونه چمتو نه دي.', RECEIPT_ALREADY_ACCOUNTED: 'اړوند مالي ثبت شته؛ کتنه اړینه ده.' },
    en: { post: 'Post financial entry', attest: 'I confirm recording the supplier payable and journal entry.', journal: 'Journal entry', done: 'Financial posting completed; stock was not increased again.',
      ACCESS_DENIED: 'Financial posting permission is unavailable.', INVOICE_INVALID: 'Invoice requires review.', BASE_CURRENCY_REQUIRED: 'Only a single base-currency invoice is supported.', PERIOD_NOT_READY: 'An accounting period enabled for automatic posting is required.', RULES_NOT_READY: 'Active, valid purchase posting rules are required.', ACCOUNTS_NOT_READY: 'Inventory and supplier payable accounts are not ready.', RECEIPT_ALREADY_ACCOUNTED: 'Related financial posting already exists; review is required.' }
  }[lang]
  const moneyLabels = { fa: ['مبلغ اولیه', 'تخفیف', 'مالیات', 'مبلغ قابل پرداخت'],
    ps: ['لومړنی مبلغ', 'تخفیف', 'مالیه', 'د ورکړې وړ مبلغ'], en: ['Gross', 'Discount', 'Tax', 'Payable'] }[lang]
  const busy = useRef(false)
  const [childBusy, setChildBusy] = useState(false)
  const [confirmedKey, setConfirmedKey] = useState<string | null>(null)
  const [report, setReport] = useState<PurchaseInvoiceIntegrityResult | null>(null)
  const [reportId, setReportId] = useState<string | null>(null)
  const [validation, setValidation] = useState<string | null>(null)
  const mutation = usePurchasingMutation()
  const request: PurchaseInvoiceIdRequest | null = canView && scope && invoiceId ? { ...scope, invoiceId } : null
  const { record, loading, error, refresh } = usePurchasingRecord(identityKey, request,
    purchasingApi.invoice, (item, q) => item.id === q.invoiceId &&
      item.legalEntityId === q.legalEntityId && item.branchId === q.branchId, revision)
  const check = async () => {
    if (!scope || !record || !canInspectIntegrity || mutation.saving || busy.current || childBusy || loading || error) return
    setValidation(null)
    setReport(null)
    setReportId(null)
    busy.current = true
    try {
      const result = await mutation.execute(() => purchasingApi.invoiceIntegrity({ ...scope, invoiceId: record.id }))
      if (result.invoiceId !== record.id) { setValidation('errors.invalidResponse'); return }
      setReport(result)
      setReportId(`${identityKey}:${scope.legalEntityId}:${scope.branchId}:${record.id}:${record.version}`)
    } catch { return } finally { busy.current = false }
  }
  const confirm = async () => {
    if (!scope || !record || !record.canConfirmLocal || record.status !== 'DRAFT' || loading || error || mutation.saving || busy.current || childBusy ||
      confirmedKey !== `${identityKey}:${record.id}:${record.version}`) return
    const input = { ...scope, invoiceId: record.id, version: record.version, confirmed: true as const }
    if (!isConfirmLocalPurchaseInvoiceRequest(input)) return
    setValidation(null)
    busy.current = true
    try {
      await mutation.execute(async () => {
        const result = await window.api.rpc.invoke<PurchaseInvoiceRecord>(PURCHASE_INVOICE_METHODS.CONFIRM_LOCAL, input)
        if (!result || result.id !== record.id || result.legalEntityId !== scope.legalEntityId ||
          result.branchId !== scope.branchId || result.invoiceCode !== record.invoiceCode ||
          result.status !== 'APPROVED' || result.version !== record.version + 1) throw new Error('INVALID_RESPONSE')
        return result
      })
      setConfirmedKey(null); setReport(null); refresh()
    } catch { return } finally { busy.current = false }
  }
  const post = async () => {
    if (!scope || !record || record.status !== 'APPROVED' || record.postingBlocker !== null || loading || error || mutation.saving || busy.current || childBusy ||
      confirmedKey !== `${identityKey}:${record.id}:${record.version}:post`) return
    const input = { ...scope, invoiceId: record.id, version: record.version, confirmed: true as const }
    if (!isPostPurchaseInvoiceRequest(input)) return
    setValidation(null)
    busy.current = true
    try {
      await mutation.execute(async () => {
        const result = await window.api.rpc.invoke<PurchaseInvoiceRecord>(PURCHASE_INVOICE_METHODS.POST, input)
        if (!result || result.id !== record.id || result.legalEntityId !== scope.legalEntityId ||
          result.branchId !== scope.branchId || result.invoiceCode !== record.invoiceCode ||
          result.status !== 'POSTED' || result.version !== record.version + 1) throw new Error('INVALID_RESPONSE')
        return result
      })
      setConfirmedKey(null); setReport(null); refresh()
    } catch { setConfirmedKey(null); refresh() } finally { busy.current = false }
  }
  if (!scope || !canView) return <p role="alert">{t('errors.ACCESS_DENIED')}</p>
  const key = record ? `${identityKey}:${scope.legalEntityId}:${scope.branchId}:${record.id}:${record.version}` : null
  return <section className={`${purchasingUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`} aria-label={t('sections.invoiceDetails')}>
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">{t('sections.invoiceDetails')}</h2>
      <div className="flex flex-wrap gap-2">{record?.status==='POSTED'&&record.journalCode&&<button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={loading||!!error||mutation.saving||childBusy} onClick={()=>openPrintPreview({documentType:'purchasing.invoice',legalEntityId:scope.legalEntityId,branchId:scope.branchId,documentId:record.id},{locale:lang,direction:lang==='en'?'ltr':'rtl'})}><Printer size={16} aria-hidden className="inline me-2"/>{lang==='en'?'Print invoice':lang==='ps'?'بل چاپ':'چاپ فاکتور'}</button>}<button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={loading || mutation.saving || childBusy} onClick={() => { setReport(null); setConfirmedKey(null); refresh() }}>
        <RefreshCw size={16} aria-hidden className="inline me-2"/>{t('actions.refresh')}</button><button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={mutation.saving || childBusy} onClick={onClose}><X size={16} aria-hidden className="inline me-2"/>{t('actions.close')}</button></div></header>
    <PurchasingWorkflowFeedback loading={loading} error={error}/>
    {!loading && !error && !record && <p>{t('messages.notFound')}</p>}
    {record && <><div className="grid gap-2 text-sm sm:grid-cols-2">
      <p>{t('fields.invoiceCode')}: <strong>{record.invoiceCode}</strong></p>
      <p>{t('fields.status')}: {t(`invoiceStatuses.${record.status}`)}</p>
      <p>{t('fields.goodsReceipt')}: {record.receiptCode ?? '—'}</p>
      <p>{copy.supplier}: {record.supplierName}</p>
      {record.supplierInvoiceNumber && <p>{t('fields.supplierInvoiceNumber')}: {record.supplierInvoiceNumber}</p>}
      {record.description && <p className="sm:col-span-2">{record.description}</p>}
    </div>
    <div className="mb-pro-table-scroll"><table className="mb-pro-table text-start w-full min-w-[620px] text-[13px]">
      <thead><tr><th className="font-semibold text-xs p-2 text-start">{copy.product}</th>
        <th className="font-semibold text-xs p-2 text-start">{t('fields.quantity')}</th><th className="font-semibold text-xs p-2 text-start">{t('fields.unitPrice')}</th>
        <th className="font-semibold text-xs p-2 text-start">{t('fields.currencyCode')}</th><th className="font-semibold text-xs p-2 text-start">{lang === 'en' ? 'Total' : lang === 'ps' ? 'مجموعه' : 'مجموع'}</th></tr></thead>
      <tbody>{record.lines.map((line) => <tr key={line.id} className="border-t border-line">
        <td className="p-2">{line.productName} {line.productCode && <bdi className="text-xs">{line.productCode}</bdi>}{line.variantName && <p className="text-xs">{line.variantName}</p>}</td><td className="p-2 mb-pro-number" data-numeric="true" dir="ltr">{formatDisplayScaled(line.invoicedQuantityScaled, line.quantityScale)} {findPresetUnit(line.unitCode)?.names[lang] ?? line.unitName}</td>
        <td className="p-2 mb-pro-number" data-numeric="true" dir="ltr">{formatDisplayScaled(line.unitPriceScaled, line.unitPriceScale)}</td>
        <td className="p-2">{line.currencyCode}</td><td className="p-2 font-mono mb-pro-number" data-numeric="true" dir="ltr">{formatDisplayScaled(line.lineTotalMinor, record.currencyMinorUnits?.[line.currencyCode] ?? -1)}</td>
      </tr>)}</tbody></table></div>
    <section className="space-y-2" aria-label={t('sections.currencyTotals')}>
      <h3 className="font-semibold">{t('sections.currencyTotals')}</h3>
      {record.currencyTotals.map(value => <div key={value.currencyCode} className="space-y-1 rounded-app-sm border border-line p-2 text-sm">
        {value.laborFeeMinor && <p className="flex justify-between gap-3"><span>{t('labor.label')}</span><bdi className="font-mono">{formatDisplayScaled(value.laborFeeMinor,record.currencyMinorUnits?.[value.currencyCode] ?? -1)} {value.currencyCode}</bdi></p>}
        {[value.grossMinor, value.discountMinor, value.taxMinor, value.totalMinor].map((amount, index) => <p key={index} className="flex justify-between gap-3">
          <span>{moneyLabels[index]}</span><bdi className="font-mono">{formatDisplayScaled(amount, record.currencyMinorUnits?.[value.currencyCode] ?? -1)} {value.currencyCode}</bdi></p>)}</div>)}
    </section>
    {record.status === 'APPROVED' && <section className="space-y-2 border-t border-line pt-3">
      <p role="status" className="text-sm">{copy.pending}</p>
      {record.postingBlocker && <p role="status" className="text-sm">{financial[record.postingBlocker as PurchaseInvoicePostingBlocker]}</p>}
      {!loading && !error && record.postingBlocker && ['PERIOD_NOT_READY','RULES_NOT_READY','ACCOUNTS_NOT_READY'].includes(record.postingBlocker) &&
        <PurchaseAccountingSetupPanel key={`${identityKey}:${record.id}:${record.version}`} scope={scope} goodsReceiptId={record.goodsReceiptId} disabled={mutation.saving} onBusyChange={setChildBusy} onApplied={() => { setConfirmedKey(null); setReport(null); refresh() }}/>}
      {record.postingBlocker === null && !loading && !error && <fieldset disabled={mutation.saving} className="space-y-2">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox"
          checked={confirmedKey === `${identityKey}:${record.id}:${record.version}:post`}
          onChange={e => setConfirmedKey(e.target.checked ? `${identityKey}:${record.id}:${record.version}:post` : null)}/>{financial.attest}</label>
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={confirmedKey !== `${identityKey}:${record.id}:${record.version}:post`}
          onClick={() => void post()}>{financial.post}</button>
      </fieldset>}
    </section>}
    {record.status === 'POSTED' && <section className="space-y-2 border-t border-line pt-3">
      {record.journalCode && <p className="text-sm">{financial.journal}: <bdi>{record.journalCode}</bdi></p>}
      <p role="status" className="text-sm">{record.journalCode ? financial.done : financial.INVOICE_INVALID}</p>
      {record.journalCode && !loading && !error && <PurchaseSettlementPanel key={`${identityKey}:${record.id}:${record.version}`} scope={{ legalEntityId: scope.legalEntityId, branchId: scope.branchId, invoiceId: record.id }} onBusyChange={setChildBusy}/>}
    </section>}
    {record.status === 'DRAFT' && record.canConfirmLocal && !loading && !error && <fieldset disabled={mutation.saving} className="space-y-2 border-t border-line pt-3">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmedKey === `${identityKey}:${record.id}:${record.version}`}
        onChange={e => setConfirmedKey(e.target.checked ? `${identityKey}:${record.id}:${record.version}` : null)}/>{copy.attest}</label>
      <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={confirmedKey !== `${identityKey}:${record.id}:${record.version}`}
        onClick={() => void confirm()}>{copy.confirm}</button>
    </fieldset>}
    {canInspectIntegrity && <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-8! py-1!`} disabled={mutation.saving || childBusy || loading || !!error}
      onClick={() => void check()}><ClipboardCheck size={16} aria-hidden className="inline me-2"/>{t('actions.checkIntegrity')}</button>}
    <PurchasingWorkflowFeedback saving={mutation.saving} error={validation ?? mutation.error}/>
    {canInspectIntegrity && report && reportId === key && <section className="space-y-2 rounded-app-sm border border-line p-3" aria-live="polite">
      <h3 className="font-semibold">{t('sections.integrity')}</h3>
      <p>{t(report.valid ? 'messages.integrityPassed' : 'messages.integrityFailed')}</p>
      <ul className="list-disc ps-5 text-sm">{report.issues.map((issue) => <li key={issue}>{issue === 'INVOICE_JOURNAL_INVALID' ? financial.INVOICE_INVALID : t(`integrityIssues.${issue}`)}</li>)}</ul>
      <p className="text-xs text-content-secondary">{report.payablesPosted ? financial.done : t('messages.invoiceDraftNoPayables')}</p>
    </section>}</>}
  </section>
}
