// Shared currency selector for both opening-stock entry points.
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { INVENTORY_OPENING_METHODS } from '../../../../../shared/contracts/inventory-opening'
import { isOpeningCurrencyConfig, parseOpeningRate, type OpeningCurrencyConfig } from '../../../../../shared/contracts/inventory-opening-fx'
import type { InventoryBranchScope } from '../../../../../shared/contracts/inventory-validation'
import { inventoryRpc, inventoryUiControl } from '../hooks/useInventoryResources'

export function useOpeningCurrencies(identity: string, scope: InventoryBranchScope | null, enabled: boolean) {
  const entity = scope?.legalEntityId
  const branch = scope?.branchId
  const key = enabled && entity && branch ? JSON.stringify([identity, entity, branch]) : ''
  const [state, setState] = useState<{ key: string; config: OpeningCurrencyConfig | null; failed: boolean }>({ key: '', config: null, failed: false })
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!key || !entity || !branch) return
    let active = true
    setState({ key, config: null, failed: false })
    void inventoryRpc<unknown>(INVENTORY_OPENING_METHODS.CURRENCIES, { legalEntityId: entity, branchId: branch })
      .then(value => {
        if (!isOpeningCurrencyConfig(value)) throw new Error('INVALID_RESPONSE')
        if (active) setState({ key, config: value, failed: false })
      })
      .catch(() => { if (active) setState({ key, config: null, failed: true }) })
    return () => { active = false }
  }, [key, entity, branch, revision])
  const current = key && state.key === key ? state : null
  return { config: current?.config ?? null, failed: current?.failed ?? false, retry: () => setRevision(n => n + 1) }
}
type Props = {
  resource: ReturnType<typeof useOpeningCurrencies>
  code: string
  rate: string
  disabled: boolean
  onChange: (code: string, rate: string) => void
  equivalent?: string | null
}
export default function OpeningCostCurrencyField({ resource, code, rate, disabled, onChange, equivalent }: Props) {
  const { t } = useTranslation('inventory')
  const config = resource.config
  if (!config) return resource.failed
    ? <div role="alert" className="text-xs text-danger">{t('errors.PRODUCT_OPENING_CURRENCY_INVALID')} <button type="button" className="underline" onClick={resource.retry} disabled={disabled}>{t('openingCurrencyRetry')}</button></div>
    : <p role="status" className="text-xs text-content-secondary">{t('openingCurrencyLoading')}</p>
  const selected = code || config.baseCurrencyCode
  return <div className="space-y-1.5">
    <select className={inventoryUiControl} aria-label={t('openingCostCurrency')} value={selected} disabled={disabled}
      onChange={event => onChange(event.target.value, '')}>
      {!config.currencies.some(c => c.code === selected) && <option value={selected}>{selected}</option>}
      {config.currencies.map(c => <option key={c.code} value={c.code}>{c.code}</option>)}
    </select>
    {selected !== config.baseCurrencyCode && <label className="block text-xs text-content-secondary">
      <span>{t('openingExchangeRate')} (1 {selected} = ? {config.baseCurrencyCode})</span>
      <input className={inventoryUiControl} inputMode="decimal" dir="ltr" maxLength={32} value={rate}
        aria-invalid={rate !== '' && parseOpeningRate(rate) === null} disabled={disabled} onChange={event => onChange(selected, event.target.value)} />
    </label>}
    {equivalent && selected !== config.baseCurrencyCode && <p className="text-xs text-content-secondary">{t('openingEquivalent')} <bdi>{equivalent} {config.baseCurrencyCode}</bdi></p>}
  </div>
}
