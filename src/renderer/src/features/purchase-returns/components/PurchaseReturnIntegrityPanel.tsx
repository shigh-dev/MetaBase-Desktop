// src/renderer/src/features/purchase-returns/components/PurchaseReturnIntegrityPanel.tsx
import { useCallback, useEffect, useRef, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PurchaseReturnRecord } from '../../../../../shared/contracts/purchase-returns'
import { PURCHASE_RETURN_INTEGRITY_ISSUES, isPurchaseReturnIntegrityRequest } from '../../../../../shared/contracts/purchase-return-integrity'
import type { PurchaseReturnIntegrityResult } from '../../../../../shared/contracts/purchase-return-integrity'
import { isInventoryTimestamp } from '../../../../../shared/contracts/purchasing-validation'
import { usePurchasingInvalidation } from '../../purchasing/hooks/usePurchasingResources'
import { purchaseReturnApi, purchaseReturnErrorKey, purchaseReturnUiButton, purchaseReturnUiCard } from '../hooks/usePurchaseReturnResources'
import type { PurchaseReturnScope } from '../hooks/usePurchaseReturnResources'
import PurchaseReturnWorkflowFeedback from './PurchaseReturnWorkflowFeedback'

export interface PurchaseReturnIntegrityPanelProps {
  readonly identityKey: string
  readonly scope: PurchaseReturnScope
  readonly record: PurchaseReturnRecord
  readonly canCheck: boolean
}

function matchingReport(result: PurchaseReturnIntegrityResult, record: PurchaseReturnRecord): boolean {
  if (!result || result.returnId !== record.id || result.version !== record.version ||
    result.status !== record.status || result.originalPurchaseInvoiceId !== record.originalPurchaseInvoiceId ||
    result.financialPostingEnabled !== false || !isInventoryTimestamp(result.checkedAt) ||
    !Array.isArray(result.issues) || result.issues.length > PURCHASE_RETURN_INTEGRITY_ISSUES.length ||
    new Set(result.issues).size !== result.issues.length || !result.issues.every(issue => PURCHASE_RETURN_INTEGRITY_ISSUES.includes(issue)) ||
    result.integrityPassed !== (result.issues.length === 0) ||
    (result.financialCreditStatus !== undefined && !['NOT_POSTED', 'PENDING', 'VERIFIED', 'INVALID'].includes(result.financialCreditStatus))) return false
  const checks = [result.documentStateValid, result.sourceInvoiceValid, result.sourceLinesValid,
    result.withinOriginalQuantities, result.currencyTotalsValid, result.stockEvidenceValid,
    result.auditEvidencePresent, result.auditChainLinksConsistent]
  return checks.every(value => typeof value === 'boolean') &&
    (!result.integrityPassed || (checks.every(Boolean) && result.financialCreditStatus !== 'INVALID'))
}

function Content({ scope, record, canCheck }: PurchaseReturnIntegrityPanelProps) {
  const { t } = useTranslation('purchaseReturns')
  const allowed = canCheck && scope.legalEntityId === record.legalEntityId && scope.branchId === record.branchId
  const [report, setReport] = useState<PurchaseReturnIntegrityResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [stale, setStale] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busy = useRef(false)
  const mounted = useRef(true)
  const generation = useRef(0)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; generation.current++ } }, [])
  const invalidate = useCallback(() => {
    generation.current++
    setReport(null)
    setError(null)
    setStale(true)
  }, [])
  usePurchasingInvalidation(allowed, invalidate)

  async function check() {
    if (!allowed || busy.current) return
    const request = { ...scope, returnId: record.id }
    if (!isPurchaseReturnIntegrityRequest(request)) return
    const epoch = generation.current
    busy.current = true
    setLoading(true); setReport(null); setError(null); setStale(false)
    try {
      const result = await purchaseReturnApi.integrity(request)
      if (!mounted.current || epoch !== generation.current) return
      if (!matchingReport(result, record)) throw new Error('INVALID_RESPONSE')
      setReport(result)
    } catch (failure: unknown) {
      if (mounted.current && epoch === generation.current) setError(purchaseReturnErrorKey(failure))
    } finally {
      busy.current = false
      if (mounted.current) setLoading(false)
    }
  }

  if (!allowed) return null
  return <section className={`${purchaseReturnUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">{t('sections.integrity')}</h3>
      <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-8! py-1!`} disabled={loading} onClick={() => void check()}><ShieldCheck size={16} aria-hidden className="inline me-2"/>{t('actions.checkIntegrity')}</button>
    </div>
    {stale && <p role="status" className="text-sm text-content-secondary">{t('messages.recheckRequired')}</p>}
    <PurchaseReturnWorkflowFeedback loading={loading} error={error}/>
    {report && <div className="space-y-2 text-sm rounded-app-sm border border-line p-3">
      <p role="status" className="font-semibold">{t(report.integrityPassed ? 'messages.integrityPassed' : 'messages.integrityFailed')}</p>
      {report.issues.length > 0 && <ul className="list-disc ps-5">{report.issues.map(issue => <li key={issue}>{t(`issues.${issue}`)}</li>)}</ul>}
      {report.financialCreditStatus && <p>{t('sections.credit')}: {t(`creditStatuses.${report.financialCreditStatus}`)}</p>}
      <p className="text-xs text-content-secondary">{t('messages.auditLinkScope')}</p>
      <p className="text-xs text-content-secondary"><bdi>{report.checkedAt}</bdi></p>
    </div>}
  </section>
}
export default function PurchaseReturnIntegrityPanel(props: PurchaseReturnIntegrityPanelProps): React.JSX.Element {
  return <Content key={JSON.stringify([props.identityKey, props.scope.legalEntityId, props.scope.branchId, props.record.id, props.record.version, props.record.status, props.canCheck])} {...props}/>
}
