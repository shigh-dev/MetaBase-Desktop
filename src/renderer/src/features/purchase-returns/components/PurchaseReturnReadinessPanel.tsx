// src\renderer\src\features\purchase-returns\components\PurchaseReturnReadinessPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PurchaseReturnRecord } from '../../../../../shared/contracts/purchase-returns'
import type { PurchaseReturnLineReadinessResult } from
  '../../../../../shared/contracts/purchase-return-line-readiness'
import type { PurchaseReturnCreditReadinessResult } from
  '../../../../../shared/contracts/purchase-return-credit-readiness'
import { purchaseReturnApi, purchaseReturnErrorKey,
  purchaseReturnUiButton, purchaseReturnUiCard } from '../hooks/usePurchaseReturnResources'
import type { PurchaseReturnScope } from '../hooks/usePurchaseReturnResources'
import PurchaseReturnWorkflowFeedback from './PurchaseReturnWorkflowFeedback'

export interface PurchaseReturnReadinessPanelProps {
  readonly identityKey: string
  readonly scope: PurchaseReturnScope
  readonly record: PurchaseReturnRecord
  readonly canCheckStock: boolean
  readonly canCheckCredit: boolean
}

export default function PurchaseReturnReadinessPanel({ identityKey, scope, record,
  canCheckStock, canCheckCredit }: PurchaseReturnReadinessPanelProps): React.JSX.Element {
  const { t } = useTranslation('purchaseReturns')
  const [revision, setRevision] = useState(0)
  const [stock, setStock] = useState<PurchaseReturnLineReadinessResult | null>(null)
  const [credit, setCredit] = useState<PurchaseReturnCreditReadinessResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!canCheckStock && !canCheckCredit) return
    let current = true
    const request = { ...scope, returnId: record.id }
    setStock(null)
    setCredit(null)
    setLoading(true)
    setError(null)
    const tasks: Promise<void>[] = []
    if (canCheckStock) tasks.push(purchaseReturnApi.lineReadiness(request).then((result) => {
      if (!current) return
      if (result.returnId !== record.id || result.version !== record.version ||
        !Array.isArray(result.items)) throw new Error('INVALID_RESPONSE')
      setStock(result)
    }))
    if (canCheckCredit) tasks.push(purchaseReturnApi.creditReadiness(request).then((result) => {
      if (!current) return
      if (result.returnId !== record.id || result.version !== record.version ||
        result.creditApplied !== false || result.financialPostingEnabled !== false) {
        throw new Error('INVALID_RESPONSE')
      }
      setCredit(result)
    }))
    void Promise.all(tasks).catch((failure: unknown) => {
      if (current) setError(purchaseReturnErrorKey(failure))
    }).finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [identityKey, scope.legalEntityId, scope.branchId, record.id, record.version,
    canCheckStock, canCheckCredit, revision])
  if (!canCheckStock && !canCheckCredit) return <></>
  return <section className={`${purchaseReturnUiCard} space-y-3`}>
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-semibold">{t('sections.readiness', { defaultValue: 'Stock and credit readiness' })}</h3>
      <button type="button" className={purchaseReturnUiButton} disabled={loading}
        onClick={() => setRevision((value) => value + 1)}>
        {t('actions.refresh', { defaultValue: 'Refresh' })}</button>
    </div>
    <PurchaseReturnWorkflowFeedback loading={loading} error={error}/>
    {stock && <div className="space-y-1 text-sm">
      <p>{t('fields.stockReady', { defaultValue: 'Stock ready' })}: {stock.stockReady ? t('messages.yes') : t('messages.no')}</p>
      <ul>{stock.items.map((item) => <li key={item.lineKey}>
        {item.lineKey}: {item.stockIssueCode}</li>)}</ul>
    </div>}
    {credit && <div className="space-y-1 text-sm">
      <p>{t('messages.creditDisabled', {
        defaultValue: 'Financial credit posting is not available until the accounting module is completed.'
      })}</p>
      <ul>{credit.currencies.map((item) => <li key={item.currencyCode}>
        {item.currencyCode}: {item.returnTotalMinor} · {item.supplierPayableAccountReady ? t('fields.payableReady') : t('fields.payableUnavailable')}
      </li>)}</ul>
      <ul>{credit.blockers.map((item) => <li key={item}>{t(`blockers.${item}`, { defaultValue: item })}</li>)}</ul>
    </div>}
  </section>
}
