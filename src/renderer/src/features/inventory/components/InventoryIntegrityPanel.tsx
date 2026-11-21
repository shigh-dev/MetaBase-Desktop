import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { InventoryIntegrityResult } from '../../../../../shared/contracts/inventory-integrity'
import { inventoryApi, inventoryErrorKey, inventoryUiButton } from '../hooks/useInventoryResources'
import type { InventoryPanelProps } from '../hooks/useInventoryResources'

export default function InventoryIntegrityPanel({ identityKey, scope, canView, revision = 0 }: InventoryPanelProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  const [result, setResult] = useState<InventoryIntegrityResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const epoch = useRef(0)
  const scopeKey = JSON.stringify(scope)
  useEffect(() => { epoch.current += 1; setResult(null); setError(null); setLoading(false) }, [identityKey, scopeKey, revision, canView])
  const check = async (): Promise<void> => {
    if (!scope || !canView || loading) return
    const requestEpoch = ++epoch.current
    setResult(null); setError(null); setLoading(true)
    try {
      const response = await inventoryApi.integrity({ ...scope,
        maxBalances: 200, maxLedgerEvents: 5_000, maxTransferEvents: 500 })
      if (epoch.current !== requestEpoch) return
      if (response.legalEntityId !== scope.legalEntityId || response.branchId !== scope.branchId ||
        response.warehouseId !== scope.warehouseId || !Array.isArray(response.issues) ||
        !['OK', 'ISSUES', 'INCOMPLETE'].includes(response.status)) throw new Error('INVALID_RESPONSE')
      setResult(response)
    } catch (failure: unknown) {
      if (epoch.current === requestEpoch) setError(inventoryErrorKey(failure))
    } finally { if (epoch.current === requestEpoch) setLoading(false) }
  }
  return <section className="space-y-4 rounded-2xl border border-line bg-surface p-4" aria-label={t('sections.integrity')}>
    <header className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">{t('sections.integrity')}</h2>
      <button type="button" className={inventoryUiButton} onClick={() => void check()} disabled={!scope || !canView || loading}>
        {loading ? t('messages.checking') : t('actions.checkIntegrity')}</button></header>
    {!scope ? <p role="status">{t('messages.selectWarehouse')}</p> : !canView ? <p role="alert">{t('errors.ACCESS_DENIED')}</p> : <>
      {error && <p role="alert" className="text-danger">{t(error)}</p>}
      {result && <div className="space-y-3"><p role="status" className="font-semibold">{t(`integrityStatuses.${result.status}`)}</p>
        <dl className="grid gap-3 sm:grid-cols-4 text-sm">
          {([['balancesChecked', result.balancesChecked], ['ledgerEventsChecked', result.ledgerEventsChecked],
            ['transferEventsChecked', result.transferEventsChecked], ['serialsChecked', result.serialsChecked]] as const).map(([key, value]) =>
            <div key={key} className="rounded-xl bg-surface-secondary p-3"><dt>{t(`fields.${key}`)}</dt><dd dir="ltr" className="font-semibold">{value}</dd></div>)}
        </dl>
        {result.status === 'INCOMPLETE' && <p role="alert" className="text-sm text-danger">{t('messages.incompleteWarning')}</p>}
        <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-sm"><thead><tr><th className="p-2 text-start">{t('fields.issue')}</th>
          <th className="p-2 text-start">{t('fields.resource')}</th><th className="p-2 text-start">{t('fields.identifier')}</th></tr></thead><tbody>
          {result.issues.map((issue, index) => <tr className="border-t border-line" key={`${issue.code}:${issue.resourceId ?? 'unknown'}:${index}`}>
            <td className="p-2">{t(`integrityIssues.${issue.code}`)}</td><td className="p-2">{issue.resourceType}</td>
            <td className="p-2" dir="ltr">{issue.resourceId ?? '—'}</td></tr>)}
          {result.issues.length === 0 && <tr><td colSpan={3} className="p-4 text-center">{t('messages.noIssues')}</td></tr>}
        </tbody></table></div></div>}
    </>}
  </section>
}
