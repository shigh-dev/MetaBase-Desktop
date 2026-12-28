import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/purchasing/components/PurchaseOrderTotalsPanel.tsx
import { Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PurchaseOrderRecord } from '../../../../../shared/contracts/purchase-orders'
import { purchasingUiCard } from '../hooks/usePurchasingResources'

export interface PurchaseOrderTotalsPanelProps {
  readonly order: PurchaseOrderRecord
}

export default function PurchaseOrderTotalsPanel({ order }: PurchaseOrderTotalsPanelProps) {
  const { t } = useTranslation('purchasing')
  return <section className={`${purchasingUiCard} mb-panel p-3!`} aria-label={t('sections.currencyTotals')}>
    <h3 className="mb-3 flex items-center gap-2 font-semibold"><Wallet size={18} aria-hidden="true"/>{t('sections.currencyTotals')}</h3>
    {order.currencyTotalsSnapshot.length === 0 ? <p>{t('messages.noTotals')}</p> :
      <ul className="divide-y divide-line">{order.currencyTotalsSnapshot.map((total) =>
        <li key={total.currencyCode} className="flex items-center justify-between gap-3 py-2 text-sm">
          <span>{total.currencyCode}</span><bdi className="font-semibold tabular-nums">{formatDisplayScaled(total.totalMinor, order.currencyMinorUnits?.[total.currencyCode] ?? -1)}</bdi>
        </li>)}</ul>}

  </section>
}
