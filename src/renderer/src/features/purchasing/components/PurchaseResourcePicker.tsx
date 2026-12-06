// src/renderer/src/features/purchasing/components/PurchaseResourcePicker.tsx
import { useEffect, useId, useState } from 'react'
import { Check, ChevronDown, ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { ALL_BUSINESS_TOPICS, isBusinessInvalidation } from '../../../../../shared/contracts/business-events/business-events'
import { useTranslation } from 'react-i18next'
import { PURCHASE_ORDER_METHODS } from '../../../../../shared/contracts/purchase-orders'
import { isMatchingPurchaseResource } from '../../../../../shared/contracts/purchase-order-options'
import type {
  PurchaseResourceKind, PurchaseResourceOption, PurchaseResourceRequest, PurchaseResourceResult
} from '../../../../../shared/contracts/purchase-order-options'
import { purchasingUiButton, purchasingUiControl, usePurchasingPage } from '../hooks/usePurchasingResources'
import type { PurchasingBranchScope } from '../hooks/usePurchasingResources'

const pendingResources = new Map<string, Promise<PurchaseResourceResult>>()

export function purchaseResourcesInvalidated(event: unknown): boolean {
  return isBusinessInvalidation(event) && event.topics.some(topic =>
    topic === ALL_BUSINESS_TOPICS || ['auth', 'permissions', 'license', 'products',
      'catalog', 'warehouses', 'parties', 'pricing', 'currencies', 'purchasing'].some(prefix =>
        topic === prefix || topic.startsWith(prefix + '.')))
}

export function usePurchaseResources(identityKey: string, request: PurchaseResourceRequest | null) {
  const tenantId = identityKey.split(':')[0]
  const state = usePurchasingPage<PurchaseResourceOption, PurchaseResourceRequest>(
    identityKey, request,
    q => {
      const key = JSON.stringify([identityKey, q])
      const existing = pendingResources.get(key)
      if (existing) return existing
      const pending = window.api.rpc.invoke<PurchaseResourceResult>(PURCHASE_ORDER_METHODS.OPTIONS, q)
      pendingResources.set(key, pending)
      void pending.then(() => { if (pendingResources.get(key) === pending) pendingResources.delete(key) },
        () => { if (pendingResources.get(key) === pending) pendingResources.delete(key) })
      return pending
    },
    (row, q) => isMatchingPurchaseResource(row, q, tenantId)
  )
  const { refresh } = state
  const enabled = request !== null
  useEffect(() => {
    if (!enabled) return
    return window.api?.businessEvents?.subscribe(event => {
      if (!purchaseResourcesInvalidated(event)) return
      pendingResources.clear()
      refresh()
    })
  }, [enabled, refresh])
  return state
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

function Picker({ identityKey, scope, kind, label, value,
  disabled, optional = false, onSelect }: Props): React.JSX.Element {
  const { t, i18n } = useTranslation('purchasing')
  const text = labels[i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa']
  const panelId = useId()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState({ search: '', page: 1 })
  const [cached, setCached] = useState<PurchaseResourceOption | null>(null)
  const cachedMatch = cached && (kind === 'CURRENCY' ? cached.code : cached.id) === value && cached.kind === kind &&
    cached.tenantId === identityKey.split(':')[0] && cached.legalEntityId === scope.legalEntityId &&
    cached.branchId === scope.branchId ? cached : null

  useEffect(() => {
    if (!disabled) return
    setOpen(false)
  }, [disabled])
  useEffect(() => window.api?.businessEvents?.subscribe(event => {
    if (purchaseResourcesInvalidated(event)) setCached(null)
  }), [])

  useEffect(() => {
    if (!open || disabled) return
    const timer = window.setTimeout(() => setQuery(old => old.search === search.trim()
      ? old : { search: search.trim(), page: 1 }), 250)
    return () => window.clearTimeout(timer)
  }, [search, open, disabled])

  const lookup = usePurchaseResources(identityKey, value && !cachedMatch && !disabled ? {
    ...scope, kind, page: 1, pageSize: 1, search: '',
    ...(kind === 'CURRENCY' ? { selectedCode: value } : { selectedId: value })
  } : null)
  useEffect(() => {
    if (!disabled && !lookup.loading && !lookup.error && lookup.items[0]) setCached(lookup.items[0])
  }, [disabled, lookup.loading, lookup.error, lookup.items])
  const state = usePurchaseResources(identityKey, open && !disabled ? { ...scope, kind, ...query, pageSize: 20 } : null)
  const selected = cachedMatch ?? lookup.items[0]
  const pages = Math.max(1, Math.ceil(state.total / 20))
  const blocked = disabled || state.loading || !!state.error || query.search !== search.trim()

  useEffect(() => {
    if (open && !state.loading && !state.error && query.page > pages) {
      setQuery(old => ({ ...old, page: pages }))
    }
  }, [open, state.loading, state.error, query.page, pages])

  return <div className="space-y-2">
    <span className="text-sm font-medium">{label}{optional ? '' : ' *'}</span>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={`${purchasingUiControl} flex flex-1 items-center justify-between gap-2 text-start`}
        disabled={disabled} aria-label={label} aria-controls={panelId} aria-expanded={open && !disabled} onClick={() => setOpen(old => !old)}>
        {<span className="min-w-0 break-words">{selected ? <>{selected.name} · <bdi>{selected.code}</bdi></> : value
          ? disabled ? '—' : lookup.loading ? t('messages.loading') : text.unavailable : text.choose}</span>}<ChevronDown size={16} className="shrink-0" aria-hidden="true"/>
      </button>
      {optional && value && <button type="button" className={purchasingUiButton} disabled={disabled}
        onClick={() => { setCached(null); onSelect(null); setOpen(false) }} aria-label={text.clear} title={text.clear}><X size={16} aria-hidden="true"/></button>}
    </div>
    {!cachedMatch && lookup.error && <p role="alert" className="text-xs text-danger">{t(lookup.error)}</p>}
    {open && !disabled && <div id={panelId} className="space-y-2 rounded-xl border border-line p-2" onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}>
      <div className="flex items-center gap-2"><Search size={16} aria-hidden="true"/><input type="search" aria-label={text.search} placeholder={text.search} maxLength={120}
        className={purchasingUiControl} value={search} onChange={e => setSearch(e.target.value)}/></div>
      {state.loading && <p role="status" className="text-xs">{t('messages.loading')}</p>}
      {state.error && <p role="alert" className="text-xs text-danger">{t(state.error)}</p>}
      <div className="max-h-48 overflow-y-auto divide-y divide-line">
        {state.items.map(row => <button type="button" key={row.id} disabled={blocked}
          className="flex w-full items-center justify-between gap-2 rounded-lg p-2 text-start text-sm hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand"
          onClick={() => { setCached(row); onSelect(row); setOpen(false) }}>
          <span>{row.name} · <bdi className="text-content-secondary">{row.code}</bdi></span>{(kind === 'CURRENCY' ? row.code : row.id) === value && <Check size={16} aria-hidden="true"/>}
        </button>)}
        {!blocked && !state.items.length && <p className="p-2 text-sm">{t('messages.noRecords')}</p>}
      </div>
      <div className="flex items-center justify-end gap-2">
        <button type="button" className={purchasingUiButton} disabled={blocked || query.page <= 1}
          onClick={() => setQuery(old => ({ ...old, page: old.page - 1 }))}><ChevronLeft size={16} className="rtl:rotate-180" aria-hidden="true"/><span className="sr-only">{t('pagination.previous')}</span></button>
        <bdi className="text-xs">{query.page}/{pages}</bdi>
        <button type="button" className={purchasingUiButton} disabled={blocked || query.page >= pages}
          onClick={() => setQuery(old => ({ ...old, page: old.page + 1 }))}><ChevronRight size={16} className="rtl:rotate-180" aria-hidden="true"/><span className="sr-only">{t('pagination.next')}</span></button>
        {state.error && <button type="button" className={purchasingUiButton} onClick={state.refresh}>{t('actions.refresh')}</button>}
      </div>
    </div>}
  </div>
}

export default function PurchaseResourcePicker(props: Props): React.JSX.Element {
  return <Picker key={JSON.stringify([props.identityKey, props.scope.legalEntityId, props.scope.branchId, props.kind])} {...props}/>
}
