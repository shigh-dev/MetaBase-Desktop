// src\renderer\src\features\purchasing\components\PurchaseInvoiceDetailPanel.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PurchaseInvoiceIdRequest } from '../../../../../shared/contracts/purchase-invoices'
import type { PurchaseInvoiceIntegrityResult } from '../../../../../shared/contracts/purchasing-financial-integrity'
import { formatPurchaseScaled, purchasingApi, purchasingUiButton, purchasingUiCard, usePurchasingMutation, usePurchasingRecord } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'
import PurchasingWorkflowFeedback from './PurchasingWorkflowFeedback'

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
  const { t } = useTranslation('purchasing')
  const [report, setReport] = useState<PurchaseInvoiceIntegrityResult | null>(null)
  const [reportId, setReportId] = useState<string | null>(null)
  const [validation, setValidation] = useState<string | null>(null)
  const mutation = usePurchasingMutation()
  const request: PurchaseInvoiceIdRequest | null = canView && scope && invoiceId ? { ...scope, invoiceId } : null
  const { record, loading, error, refresh } = usePurchasingRecord(identityKey, request,
    purchasingApi.invoice, (item, q) => item.id === q.invoiceId &&
      item.legalEntityId === q.legalEntityId && item.branchId === q.branchId, revision)
  const check = async () => {
    if (!scope || !record || !canInspectIntegrity || mutation.saving) return
    setValidation(null)
    setReport(null)
    setReportId(null)
    try {
      const result = await mutation.execute(() => purchasingApi.invoiceIntegrity({ ...scope, invoiceId: record.id }))
      if (result.invoiceId !== record.id) { setValidation('errors.invalidResponse'); return }
      setReport(result)
      setReportId(`${identityKey}:${scope.legalEntityId}:${scope.branchId}:${record.id}:${record.version}`)
    } catch { return }
  }
  if (!scope || !canView) return <p role="alert">{t('errors.ACCESS_DENIED')}</p>
  const key = record ? `${identityKey}:${scope.legalEntityId}:${scope.branchId}:${record.id}:${record.version}` : null
  return <section className={`${purchasingUiCard} space-y-4`} aria-label={t('sections.invoiceDetails')}>
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">{t('sections.invoiceDetails')}</h2>
      <div className="flex gap-2"><button type="button" className={purchasingUiButton} disabled={loading} onClick={() => { setReport(null); refresh() }}>
        {t('actions.refresh')}</button><button type="button" className={purchasingUiButton} onClick={onClose}>{t('actions.close')}</button></div></header>
    <PurchasingWorkflowFeedback loading={loading} error={error}/>
    {!loading && !error && !record && <p>{t('messages.notFound')}</p>}
    {record && <><div className="grid gap-2 text-sm sm:grid-cols-2">
      <p>{t('fields.invoiceCode')}: <strong>{record.invoiceCode}</strong></p>
      <p>{t('fields.status')}: {t(`invoiceStatuses.${record.status}`)}</p>
      <p>{t('fields.goodsReceipt')}: {record.goodsReceiptId}</p>
      <p>{t('fields.supplierPartyId')}: {record.supplierPartyId}</p>
      <p>{t('fields.version')}: {record.version}</p>
    </div>
    <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-sm">
      <thead><tr><th className="p-2 text-start">{t('fields.productId')}</th>
        <th className="p-2 text-start">{t('fields.quantity')}</th><th className="p-2 text-start">{t('fields.unitPrice')}</th>
        <th className="p-2 text-start">{t('fields.currencyCode')}</th><th className="p-2 text-start">{t('fields.amountMinor')}</th></tr></thead>
      <tbody>{record.lines.map((line) => <tr key={line.id} className="border-t border-line">
        <td className="p-2 break-all">{line.productId}</td><td className="p-2" dir="ltr">{formatPurchaseScaled(line.invoicedQuantityScaled, line.quantityScale)}</td>
        <td className="p-2" dir="ltr">{formatPurchaseScaled(line.unitPriceScaled, line.unitPriceScale)}</td>
        <td className="p-2">{line.currencyCode}</td><td className="p-2 font-mono" dir="ltr">{line.lineTotalMinor}</td>
      </tr>)}</tbody></table></div>
    <section className="space-y-2" aria-label={t('sections.currencyTotals')}>
      <h3 className="font-semibold">{t('sections.currencyTotals')}</h3>
      {record.currencyTotals.map((value) => <p key={value.currencyCode} className="flex justify-between gap-3 text-sm">
        <span>{value.currencyCode}</span><span className="font-mono" dir="ltr">{value.totalMinor}</span></p>)}
      <p className="text-xs text-content-secondary">{t('messages.amountsInMinorUnits')}</p>
    </section>
    {canInspectIntegrity && <button type="button" className={purchasingUiButton} disabled={mutation.saving}
      onClick={() => void check()}>{t('actions.checkIntegrity')}</button>}
    <PurchasingWorkflowFeedback saving={mutation.saving} error={validation ?? mutation.error}/>
    {report && reportId === key && <section className="space-y-2 rounded-lg border border-line p-3" aria-live="polite">
      <h3 className="font-semibold">{t('sections.integrity')}</h3>
      <p>{t(report.valid ? 'messages.integrityPassed' : 'messages.integrityFailed')}</p>
      <ul className="list-disc ps-5 text-sm">{report.issues.map((issue) => <li key={issue}>{t(`integrityIssues.${issue}`)}</li>)}</ul>
      <p className="text-xs text-content-secondary">{t('messages.invoiceDraftNoPayables')}</p>
    </section>}</>}
  </section>
}
