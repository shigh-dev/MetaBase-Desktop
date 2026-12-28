import { formatDocumentMoney, useDocumentCurrencyScales } from '../../../lib/number-format'
import { isCurrencyCode } from '../../../../../shared/contracts/money'
// src/renderer/src/features/sales/components/SalesOrderTotalsPanel.tsx
import { useTranslation } from 'react-i18next'
import type { SalesOrderRecord } from
  '../../../../../shared/contracts/sales/sales-orders'
import { salesUiCard } from '../hooks/useSalesOrderResources'

const MAX_MINOR = 9223372036854775807n
function isValidTotal(value: string): boolean {
  return typeof value === 'string' && /^(0|[1-9][0-9]{0,18})$/.test(value) &&
    BigInt(value) <= MAX_MINOR
}

export default function SalesOrderTotalsPanel({ record, identityKey }: {
  readonly record: SalesOrderRecord
  readonly identityKey:string
}): React.JSX.Element {
  const { t } = useTranslation('sales')
  const totals = record.currencyTotalsSnapshot
  const valid = Array.isArray(totals) && totals.length > 0 && totals.length <= 2 &&
    new Set(totals.map(item => item.currencyCode)).size === totals.length &&
    totals.every(item => (isCurrencyCode(item.currencyCode)) &&
      item.taxCalculationStatus === 'PENDING' && isValidTotal(item.grossAmountMinor) &&
      isValidTotal(item.estimatedTotalMinor))

  const scales = useDocumentCurrencyScales(identityKey,record,valid?totals.map(item=>item.currencyCode):[],record.version)
  return <section className={`${salesUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`} aria-label={t('sections.totals')}>
    <h3 className="font-semibold">{t('sections.totals')}</h3>
    {!valid ? <p role="alert" className="text-sm text-red-600">
      {t('errors.invalidResponse')}
    </p> : <>
      <dl className="divide-y divide-line">
        {totals.map(item => <div key={item.currencyCode}
          className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
          <dt className="font-medium">{item.currencyCode}</dt>
          <dd dir="ltr" className="tabular-nums text-end">
            <bdi>{formatDocumentMoney(item.estimatedTotalMinor,item.currencyCode,scales,t('common.minorUnits'))}</bdi>
          </dd>
        </div>)}
      </dl>
      <p className="text-xs text-content-secondary">{t('messages.taxPending')}</p>
    </>}
  </section>
}
