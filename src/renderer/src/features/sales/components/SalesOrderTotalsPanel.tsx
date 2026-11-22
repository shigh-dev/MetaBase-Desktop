// src\renderer\src\features\sales\components\SalesOrderTotalsPanel.tsx
import { useTranslation } from 'react-i18next'
import type { SalesOrderRecord } from
  '../../../../../shared/contracts/sales/sales-orders'
import { formatSalesScaled, salesUiCard } from '../hooks/useSalesOrderResources'

export default function SalesOrderTotalsPanel({record}: {
  readonly record: SalesOrderRecord
}): React.JSX.Element {
  const {t} = useTranslation('sales')
  return <section className={`${salesUiCard} space-y-2`}>
    <h3 className="font-semibold">{t('sections.totals', {defaultValue: 'Draft estimates'})}</h3>
    {record.currencyTotalsSnapshot.map((item) => <div key={item.currencyCode}
      className="flex justify-between gap-3 text-sm">
      <span>{item.currencyCode}</span>
      <span dir="ltr">{formatSalesScaled(item.estimatedTotalMinor, 2)} {item.currencyCode}</span>
    </div>)}
    <p className="text-xs text-content-secondary">{t('messages.taxPending', {
      defaultValue: 'Amounts are estimated; tax determination and customer credit check are not finalized.'})}</p>
  </section>
}
