// src\renderer\src\features\purchasing\components\PurchaseOrderTotalsPanel.tsx
import { useTranslation } from 'react-i18next'
import type { PurchaseOrderRecord } from '../../../../../shared/contracts/purchase-orders'
import { purchasingUiCard } from '../hooks/usePurchasingResources'

export interface PurchaseOrderTotalsPanelProps {
  readonly order: PurchaseOrderRecord
}

export default function PurchaseOrderTotalsPanel({ order }: PurchaseOrderTotalsPanelProps) {
  const { t } = useTranslation('purchasing')
  return <section className={purchasingUiCard} aria-label={t('sections.currencyTotals')}>
    <h3 className="mb-3 font-semibold">{t('sections.currencyTotals')}</h3>
    {order.currencyTotalsSnapshot.length === 0 ? <p>{t('messages.noTotals')}</p> :
      <ul className="space-y-2">{order.currencyTotalsSnapshot.map((total) =>
        <li key={total.currencyCode} className="flex items-center justify-between gap-3">
          <span>{total.currencyCode}</span><span dir="ltr" className="font-mono tabular-nums">{total.totalMinor}</span>
        </li>)}</ul>}
    <p className="mt-2 text-xs text-content-secondary">{t('messages.amountsInMinorUnits')}</p>
  </section>
}
