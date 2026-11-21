// src\renderer\src\features\purchasing\components\PurchaseOrderLineEditor.tsx
import { useTranslation } from 'react-i18next'
import type { PurchaseOrderLineDraft } from '../../../../../shared/contracts/purchase-orders'
import { purchasingUiButton, purchasingUiControl } from '../hooks/usePurchasingResources'

export interface PurchaseOrderLineEditorProps {
  readonly lines: readonly PurchaseOrderLineDraft[]
  readonly disabled: boolean
  readonly onChange: (lines: readonly PurchaseOrderLineDraft[]) => void
}

export function newPurchaseOrderLine(): PurchaseOrderLineDraft {
  return { lineKey: crypto.randomUUID(), productId: '', productVariantId: '', unitId: '',
    currencyCode: 'AFN', orderedQuantityScaled: '1', quantityScale: 0, baseQuantityScale: 0,
    conversionNumerator: '1', conversionDenominator: '1', unitPriceScaled: '0', unitPriceScale: 0 }
}

export default function PurchaseOrderLineEditor({ lines, disabled, onChange }: PurchaseOrderLineEditorProps) {
  const { t } = useTranslation('purchasing')
  const setField = <K extends keyof PurchaseOrderLineDraft>(index: number, key: K, value: PurchaseOrderLineDraft[K]) => {
    onChange(lines.map((line, i) => i === index ? { ...line, [key]: value } : line))
  }
  return <section className="space-y-3" aria-label={t('sections.orderLines')}>
    <div className="flex items-center justify-between gap-3">
      <h3 className="font-semibold">{t('sections.orderLines')}</h3>
      <button type="button" className={purchasingUiButton} disabled={disabled || lines.length >= 100}
        onClick={() => onChange([...lines, newPurchaseOrderLine()])}>{t('actions.addLine')}</button>
    </div>
    {lines.map((line, index) => <fieldset key={line.lineKey} disabled={disabled}
      className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-2 lg:grid-cols-4">
      <legend className="px-2 text-sm font-semibold">{t('fields.line')} {index + 1}</legend>
      {(['productId', 'productVariantId', 'unitId'] as const).map((key) =>
        <label key={key} className="text-sm">{t(`fields.${key}`)} *
          <input className={purchasingUiControl} required maxLength={36} dir="ltr" value={line[key]}
            onChange={(e) => setField(index, key, e.target.value.trim())}/></label>)}
      <label className="text-sm">{t('fields.currencyCode')}
        <select className={purchasingUiControl} value={line.currencyCode}
          onChange={(e) => setField(index, 'currencyCode', e.target.value as 'AFN' | 'USD')}>
          <option value="AFN">AFN</option><option value="USD">USD</option>
        </select></label>
      <label className="text-sm">{t('fields.orderedQuantityScaled')} *
        <input className={purchasingUiControl} dir="ltr" inputMode="numeric" required
          value={line.orderedQuantityScaled} onChange={(e) => setField(index, 'orderedQuantityScaled', e.target.value.trim())}/></label>
      <label className="text-sm">{t('fields.quantityScale')}
        <input className={purchasingUiControl} type="number" min={0} max={18} step={1}
          value={line.quantityScale} onChange={(e) => setField(index, 'quantityScale', Number(e.target.value))}/></label>
      <label className="text-sm">{t('fields.baseQuantityScale')}
        <input className={purchasingUiControl} type="number" min={0} max={18} step={1}
          value={line.baseQuantityScale} onChange={(e) => setField(index, 'baseQuantityScale', Number(e.target.value))}/></label>
      <label className="text-sm">{t('fields.conversionNumerator')}
        <input className={purchasingUiControl} dir="ltr" inputMode="numeric" value={line.conversionNumerator}
          onChange={(e) => setField(index, 'conversionNumerator', e.target.value.trim())}/></label>
      <label className="text-sm">{t('fields.conversionDenominator')}
        <input className={purchasingUiControl} dir="ltr" inputMode="numeric" value={line.conversionDenominator}
          onChange={(e) => setField(index, 'conversionDenominator', e.target.value.trim())}/></label>
      <label className="text-sm">{t('fields.unitPriceScaled')}
        <input className={purchasingUiControl} required dir="ltr" inputMode="numeric" value={line.unitPriceScaled}
          onChange={(e) => setField(index, 'unitPriceScaled', e.target.value.trim())}/></label>
      <label className="text-sm">{t('fields.unitPriceScale')}
        <input className={purchasingUiControl} type="number" min={0} max={18} step={1} value={line.unitPriceScale}
          onChange={(e) => setField(index, 'unitPriceScale', Number(e.target.value))}/></label>
      <div className="flex items-end"><button className={purchasingUiButton} type="button"
        disabled={disabled || lines.length <= 1} onClick={() => onChange(lines.filter((_, i) => i !== index))}>
        {t('actions.removeLine')}</button></div>
    </fieldset>)}
    <p className="text-xs text-content-secondary">{t('messages.scaledInputHelp')}</p>
  </section>
}
