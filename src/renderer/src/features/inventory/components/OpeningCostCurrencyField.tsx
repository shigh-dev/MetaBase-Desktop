// src/renderer/src/features/inventory/components/OpeningCostCurrencyField.tsx
// Shared currency selector for both opening-stock entry points.
import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { ensureInventoryTranslations } from '../routes'
import { useTranslation } from 'react-i18next'
import { INVENTORY_OPENING_METHODS } from '../../../../../shared/contracts/inventory-opening'
import { isOpeningCurrencyConfig, type OpeningCurrencyConfig } from '../../../../../shared/contracts/inventory-opening-fx'
import type { InventoryBranchScope } from '../../../../../shared/contracts/inventory-validation'
import { inventoryRpc, inventoryUiControl } from '../hooks/useInventoryResources'

ensureInventoryTranslations()

const missingRate = {
  fa: 'نرخ این ارز را در بخش «ارزها» تعیین کنید.',
  ps: 'د دې اسعارو نرخ د «اسعارو» په برخه کې وټاکئ.',
  en: 'Set this rate in Currencies before saving.'
} as const

export function useOpeningCurrencies(identity: string, scope: InventoryBranchScope | null, enabled: boolean) {
  const entity = scope?.legalEntityId
  const branch = scope?.branchId
  const key = enabled && entity && branch ? JSON.stringify([identity, entity, branch]) : ''
  const [state, setState] = useState<{ key: string; config: OpeningCurrencyConfig | null; failed: boolean }>({ key: '', config: null, failed: false })
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!key) return
    const unsubscribe = window.api.businessEvents.subscribe(({ topics }) => {
      if (topics.some(topic => ['*', 'pricing.currencies', 'settings', 'auth', 'permissions', 'license'].includes(topic))) {
        setRevision(n => n + 1)
      }
    })
    return () => { unsubscribe() }
  }, [key])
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
  disabled: boolean
  onChange: (code: string) => void
  equivalent?: string | null
}

export default function OpeningCostCurrencyField({ resource, code, disabled, onChange, equivalent }: Props) {
  const { t, i18n } = useTranslation('inventory')
  const lang = i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa'
  const config = resource.config
  const retry = (
    <button type="button" className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-app-sm
      text-content-secondary hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand"
      title={t('openingCurrencyRetry')} aria-label={t('openingCurrencyRetry')} onClick={resource.retry} disabled={disabled}>
      <RefreshCw size={14} aria-hidden="true" />
    </button>
  )
  if (!config) return resource.failed
    ? <div role="alert" className="text-xs text-danger">{t('errors.PRODUCT_OPENING_CURRENCY_INVALID')} {retry}</div>
    : <p role="status" className="text-xs text-content-secondary">{t('openingCurrencyLoading')}</p>
  const selected = code || config.baseCurrencyCode
  const source = config.currencies.find(c => c.code === selected)
  const foreign = selected !== config.baseCurrencyCode
  return (
    <div className="min-w-0 space-y-1.5">
      <select className={inventoryUiControl} aria-label={t('openingCostCurrency')} value={selected}
        aria-invalid={!source?.rate} disabled={disabled} onChange={event => onChange(event.target.value)}>
        {!source && <option value={selected} disabled>{selected}</option>}
        {config.currencies.map(c => <option key={c.code} value={c.code}>{c.code}</option>)}
      </select>
      {foreign && (
        <div className="flex flex-wrap items-center gap-1 text-xs text-content-secondary" aria-live="polite">
          {source?.rate
            ? <bdi dir="ltr" className="mb-pro-number" title={t('openingExchangeRate')}>
                1 {selected} = {source.rate} {config.baseCurrencyCode}
              </bdi>
            : <span role="alert" className="text-danger">
                {source ? missingRate[lang] : t('errors.PRODUCT_OPENING_CURRENCY_INVALID')}
              </span>}
          {retry}
        </div>
      )}
      {equivalent && foreign && (
        <p className="rounded-app-sm bg-surface-secondary px-2 py-1.5 text-xs text-content-secondary" role="status">
          {t('openingEquivalent')} <bdi dir="ltr" className="mb-pro-number">{equivalent} {config.baseCurrencyCode}</bdi>
        </p>
      )}
    </div>
  )
}
