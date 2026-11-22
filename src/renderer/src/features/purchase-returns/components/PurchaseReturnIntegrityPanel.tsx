// src\renderer\src\features\purchase-returns\components\PurchaseReturnIntegrityPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PurchaseReturnRecord } from '../../../../../shared/contracts/purchase-returns'
import type { PurchaseReturnIntegrityResult } from
  '../../../../../shared/contracts/purchase-return-integrity'
import { purchaseReturnApi, purchaseReturnErrorKey,
  purchaseReturnUiButton, purchaseReturnUiCard } from '../hooks/usePurchaseReturnResources'
import type { PurchaseReturnScope } from '../hooks/usePurchaseReturnResources'
import PurchaseReturnWorkflowFeedback from './PurchaseReturnWorkflowFeedback'

export interface PurchaseReturnIntegrityPanelProps {
  readonly identityKey: string
  readonly scope: PurchaseReturnScope
  readonly record: PurchaseReturnRecord
  readonly canCheck: boolean
}

export default function PurchaseReturnIntegrityPanel({ identityKey, scope, record,
  canCheck }: PurchaseReturnIntegrityPanelProps): React.JSX.Element {
  const { t } = useTranslation('purchaseReturns')
  const [revision, setRevision] = useState(0)
  const [report, setReport] = useState<PurchaseReturnIntegrityResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!canCheck) return
    let current = true
    setReport(null)
    setLoading(true)
    setError(null)
    void purchaseReturnApi.integrity({ ...scope, returnId: record.id }).then((value) => {
      if (!current) return
      if (value.returnId !== record.id || value.version !== record.version ||
        value.financialPostingEnabled !== false || !Array.isArray(value.issues)) {
        throw new Error('INVALID_RESPONSE')
      }
      setReport(value)
    }).catch((failure: unknown) => {
      if (current) setError(purchaseReturnErrorKey(failure))
    }).finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [identityKey, scope.legalEntityId, scope.branchId, record.id, record.version, canCheck, revision])
  if (!canCheck) return <></>
  return <section className={`${purchaseReturnUiCard} space-y-3`}>
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-semibold">{t('sections.integrity', { defaultValue: 'Return integrity checks' })}</h3>
      <button type="button" className={purchaseReturnUiButton} disabled={loading}
        onClick={() => setRevision((value) => value + 1)}>
        {t('actions.refresh', { defaultValue: 'Refresh' })}</button>
    </div>
    <PurchaseReturnWorkflowFeedback loading={loading} error={error}/>
    {report && <div className="space-y-2 text-sm">
      <p role="status">{t('fields.integrityResult', { defaultValue: 'Integrity checks passed' })}:
        {' '}{report.integrityPassed ? t('messages.yes') : t('messages.no')}</p>
      <p className="text-content-secondary">{t('messages.auditLinkScope', {
        defaultValue: 'Audit check verifies chain references, not full cryptographic chain reconstruction.'
      })}</p>
      {report.issues.length > 0 && <ul className="list-disc pl-5">
        {report.issues.map((issue) => <li key={issue}>{t(`issues.${issue}`, { defaultValue: issue })}</li>)}
      </ul>}
      <p className="text-xs text-content-secondary">{report.checkedAt}</p>
    </div>}
  </section>
}
