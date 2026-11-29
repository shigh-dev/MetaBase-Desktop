// src/renderer/src/features/purchasing/components/PurchaseResourcePicker.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PURCHASE_ORDER_METHODS } from '../../../../../shared/contracts/purchase-orders'
import { isMatchingPurchaseResource } from '../../../../../shared/contracts/purchase-order-options'
import type {
  PurchaseResourceKind, PurchaseResourceOption, PurchaseResourceRequest, PurchaseResourceResult
} from '../../../../../shared/contracts/purchase-order-options'
import { purchasingUiButton, purchasingUiControl, usePurchasingPage } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'

export function usePurchaseResources(identityKey: string, request: PurchaseResourceRequest | null) {
  const tenantId = identityKey.split(':')[0]
  return usePurchasingPage<PurchaseResourceOption, PurchaseResourceRequest>(
    identityKey, request,
    q => window.api.rpc.invoke<PurchaseResourceResult>(PURCHASE_ORDER_METHODS.OPTIONS, q),
    (row, q) => isMatchingPurchaseResource(row, q, tenantId)
  )
}

interface Props {
  readonly identityKey: string
  readonly scope: PurchasingBranchScope
  readonly kind: PurchaseResourceKind
  readonly label: string
  readonly value: string
  readonly disabled: boolean
  readonly optional?: boolean
  readonly onSelect: (row: PurchaseResourceOption | null) => void
}

const labels = {
  fa: { choose: 'انتخاب', change: 'تغییر', clear: 'پاک کردن', search: 'جستجوی نام یا کد...', unavailable: 'انتخاب قبلی در دسترس نیست' },
  ps: { choose: 'ټاکل', change: 'بدلول', clear: 'پاکول', search: 'نوم یا کوډ ولټوئ...', unavailable: 'مخکینی انتخاب شتون نه لري' },
  en: { choose: 'Select', change: 'Change', clear: 'Clear', search: 'Search by name or code...', unavailable: 'Previous selection is unavailable' }
} as const

export default function PurchaseResourcePicker({ identityKey, scope, kind, label, value,
  disabled, optional = false, onSelect }: Props): React.JSX.Element {
  const { t, i18n } = useTranslation('purchasing')
  const text = labels[i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa']
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState({ search: '', page: 1 })
  const [cached, setCached] = useState<PurchaseResourceOption | null>(null)
  const cachedMatch = cached && (kind === 'CURRENCY' ? cached.code : cached.id) === value && cached.kind === kind &&
    cached.tenantId === identityKey.split(':')[0] && cached.legalEntityId === scope.legalEntityId &&
    cached.branchId === scope.branchId ? cached : null

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(old => old.search === search.trim()
      ? old : { search: search.trim(), page: 1 }), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const lookup = usePurchaseResources(identityKey, value && !cachedMatch ? {
    ...scope, kind, page: 1, pageSize: 1, search: '',
    ...(kind === 'CURRENCY' ? { selectedCode: value } : { selectedId: value })
  } : null)
  const state = usePurchaseResources(identityKey, open ? { ...scope, kind, ...query, pageSize: 20 } : null)
  const selected = cachedMatch ?? lookup.items[0]
  const pages = Math.max(1, Math.ceil(state.total / 20))
  const blocked = state.loading || !!state.error || query.search !== search.trim()

  useEffect(() => {
    if (open && !state.loading && !state.error && query.page > pages) {
      setQuery(old => ({ ...old, page: pages }))
    }
  }, [open, state.loading, state.error, query.page, pages])

  return <div className="space-y-2">
    <span className="text-sm font-medium">{label}{optional ? '' : ' *'}</span>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={`${purchasingUiControl} flex-1 text-start`}
        disabled={disabled} aria-expanded={open} onClick={() => setOpen(old => !old)}>
        {selected ? <>{selected.name} · <bdi>{selected.code}</bdi></> : value
          ? lookup.loading ? t('messages.loading') : text.unavailable : text.choose}
      </button>
      {optional && value && <button type="button" className={purchasingUiButton} disabled={disabled}
        onClick={() => { setCached(null); onSelect(null); setOpen(false) }}>{text.clear}</button>}
    </div>
    {!cachedMatch && lookup.error && <p role="alert" className="text-xs text-danger">{t(lookup.error)}</p>}
    {open && !disabled && <div className="space-y-2 rounded-xl border border-line p-2">
      <input type="search" aria-label={text.search} placeholder={text.search} maxLength={120}
        className={purchasingUiControl} value={search} onChange={e => setSearch(e.target.value)}/>
      {state.loading && <p role="status" className="text-xs">{t('messages.loading')}</p>}
      {state.error && <p role="alert" className="text-xs text-danger">{t(state.error)}</p>}
      <div className="max-h-48 overflow-y-auto divide-y divide-line">
        {state.items.map(row => <button type="button" key={row.id} disabled={blocked}
          className="block w-full rounded-lg p-2 text-start text-sm hover:bg-surface-secondary"
          onClick={() => { setCached(row); onSelect(row); setOpen(false) }}>
          {row.name} · <bdi className="text-content-secondary">{row.code}</bdi>
        </button>)}
        {!blocked && !state.items.length && <p className="p-2 text-sm">{t('messages.noRecords')}</p>}
      </div>
      <div className="flex items-center justify-end gap-2">
        <button type="button" className={purchasingUiButton} disabled={blocked || query.page <= 1}
          onClick={() => setQuery(old => ({ ...old, page: old.page - 1 }))}>{t('pagination.previous')}</button>
        <bdi className="text-xs">{query.page}/{pages}</bdi>
        <button type="button" className={purchasingUiButton} disabled={blocked || query.page >= pages}
          onClick={() => setQuery(old => ({ ...old, page: old.page + 1 }))}>{t('pagination.next')}</button>
        {state.error && <button type="button" className={purchasingUiButton} onClick={state.refresh}>{t('actions.refresh')}</button>}
      </div>
    </div>}
  </div>
}
