// src/renderer/src/features/purchasing/components/PurchaseResourcePicker.tsx
import { useEffect, useId, useState } from 'react'
import { Check, ChevronDown, ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { ALL_BUSINESS_TOPICS, isBusinessInvalidation } from '../../../../../shared/contracts/business-events/business-events'
import { useTranslation } from 'react-i18next'
import { PURCHASE_ORDER_METHODS } from '../../../../../shared/contracts/purchase-orders'
import { isMatchingPurchaseResource } from '../../../../../shared/contracts/purchase-order-options'
import type { InvoicePriceTarget } from '../../../../../shared/contracts/invoice-line-selection'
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
  readonly priceTarget?: InvoicePriceTarget
  readonly currencyFilter?: string
  readonly customOption?: {label:string;selected:boolean;onSelect:()=>void}
  readonly onSelect: (row: PurchaseResourceOption | null) => void
}

const labels = {
  fa: { choose: 'انتخاب', change: 'تغییر', clear: 'پاک کردن', search: 'جستجوی نام یا کد...', unavailable: 'انتخاب قبلی در دسترس نیست' },
  ps: { choose: 'ټاکل', change: 'بدلول', clear: 'پاکول', search: 'نوم یا کوډ ولټوئ...', unavailable: 'مخکینی انتخاب شتون نه لري' },
  en: { choose: 'Select', change: 'Change', clear: 'Clear', search: 'Search by name or code...', unavailable: 'Previous selection is unavailable' }
} as const

function Picker({ identityKey, scope, kind, label, value,
  disabled, optional = false, priceTarget, currencyFilter, customOption, onSelect }: Props): React.JSX.Element {
  const { t, i18n } = useTranslation('purchasing')
  const text = labels[i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa']
  const panelId = useId()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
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
    ...scope, kind, ...(priceTarget?{priceTarget}:{}), ...(currencyFilter?{priceCurrencyCode:currencyFilter}:{}), page: 1, pageSize: 1, search: '',
    ...(kind === 'CURRENCY' ? { selectedCode: value } : { selectedId: value })
  } : null)
  useEffect(() => {
    if (!disabled && !lookup.loading && !lookup.error && lookup.items[0]) setCached(lookup.items[0])
  }, [disabled, lookup.loading, lookup.error, lookup.items])
  const state = usePurchaseResources(identityKey, open && !disabled ? { ...scope, kind, ...(priceTarget?{priceTarget}:{}), ...(currencyFilter?{priceCurrencyCode:currencyFilter}:{}), ...query, pageSize: 20 } : null)
  const selected = cachedMatch ?? lookup.items[0]
  const pages = Math.max(1, Math.ceil(state.total / 20))
  const blocked = disabled || state.loading || !!state.error || query.search !== search.trim()
  const inputId = `${panelId}-input`
  const choose = (row: PurchaseResourceOption): void => {
    setCached(row)
    setSearch('')
    setQuery({ search: '', page: 1 })
    setActiveIndex(0)
    setOpen(false)
    onSelect(row)
  }

  useEffect(() => {
    if (open && !state.loading && !state.error && query.page > pages) {
      setQuery(old => ({ ...old, page: pages }))
    }
  }, [open, state.loading, state.error, query.page, pages])

  return <div className="space-y-1.5" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <label htmlFor={inputId} className="block text-xs font-medium">{label}{optional ? '' : ' *'}</label>
    <div className="flex items-center gap-2">
      <div className={`${purchasingUiControl} rounded-app-md! flex min-w-0 flex-1 items-center gap-2 px-2`}>
        <Search size={17} className="shrink-0 text-content-secondary" aria-hidden="true"/>
        <input id={inputId} type="search" role="combobox" aria-autocomplete="list"
          aria-expanded={open && !disabled} aria-controls={panelId}
          aria-activedescendant={open && !blocked && state.items[activeIndex] ? `${panelId}-option-${activeIndex}` : undefined}
          autoComplete="off" maxLength={120} disabled={disabled}
          className="w-full min-w-0 flex-1 bg-transparent py-1 text-sm text-content outline-none placeholder:text-content-secondary"
          placeholder={value ? text.change : text.search}
          value={open ? search : customOption?.selected?customOption.label:selected ? `${selected.name} · ${selected.currencyCode??selected.code}` : value ? (lookup.loading ? t('messages.loading') : text.unavailable) : ''}
          onFocus={() => { if (disabled) return; setOpen(true); setSearch(''); setQuery({ search: '', page: 1 }); setActiveIndex(0) }}
          onChange={event => { setSearch(event.target.value); setActiveIndex(0); if (!open) setOpen(true) }}
          onKeyDown={event => {
            if (event.key === 'Escape') { setOpen(false); event.preventDefault(); return }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              if (!open) { setOpen(true); return }
              if (!blocked && state.items.length) setActiveIndex(old =>
                event.key === 'ArrowDown' ? (old + 1) % state.items.length : (old - 1 + state.items.length) % state.items.length)
            }
            if (event.key === 'Enter' && open) {
              event.preventDefault()
              if (!blocked && state.items[activeIndex]) choose(state.items[activeIndex])
            }
          }}/>
        <ChevronDown size={16} className="shrink-0 text-content-secondary" aria-hidden="true"/>
      </div>
      {optional && value && <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={disabled}
        onClick={() => { setCached(null); setSearch(''); setOpen(false); onSelect(null) }}
        aria-label={text.clear} title={text.clear}><X size={16} aria-hidden="true"/></button>}
    </div>
    {!cachedMatch && lookup.error && <p role="alert" className="text-xs text-danger">{t(lookup.error)}</p>}
    {open && !disabled && <div className="space-y-2 rounded-app-md border border-line bg-surface p-2 shadow-sm">
      {state.loading && <p role="status" className="text-xs">{t('messages.loading')}</p>}
      {state.error && <p role="alert" className="text-xs text-danger">{t(state.error)}</p>}
      <div id={panelId} role="listbox" aria-label={label} className="max-h-48 overflow-y-auto divide-y divide-line">
        {customOption&&<button type="button" role="option" aria-selected={customOption.selected} className="flex w-full items-center justify-between gap-2 rounded-app-sm p-2 text-start text-sm font-medium hover:bg-surface-secondary" onClick={()=>{setOpen(false);setCached(null);customOption.onSelect()}}>{customOption.label}{customOption.selected&&<Check size={16}/>}</button>}
        {state.items.map((row, index) => <button type="button" role="option" id={`${panelId}-option-${index}`}
          key={row.id} disabled={blocked} aria-selected={(kind === 'CURRENCY' ? row.code : row.id) === value}
          className={`flex w-full items-center justify-between gap-2 rounded-app-sm p-2 text-start text-sm hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand ${activeIndex === index && !blocked ? 'bg-surface-secondary' : ''}`}
          onMouseEnter={() => setActiveIndex(index)} onClick={() => choose(row)}>
          <span>{row.name} · <bdi className="text-content-secondary">{row.currencyCode??row.code}</bdi></span>
          {(kind === 'CURRENCY' ? row.code : row.id) === value && <Check size={16} aria-hidden="true"/>}
        </button>)}
        {!blocked && !state.items.length && <p className="p-2 text-sm" role="status">{t('messages.noRecords')}</p>}
      </div>
      <div className="flex items-center justify-end gap-2">
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={blocked || query.page <= 1}
          onClick={() => { setQuery(old => ({ ...old, page: old.page - 1 })); setActiveIndex(0) }}
          aria-label={t('pagination.previous')}><ChevronLeft size={16} className="rtl:rotate-180" aria-hidden="true"/></button>
        <bdi className="text-xs">{query.page}/{pages}</bdi>
        <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5!`} disabled={blocked || query.page >= pages}
          onClick={() => { setQuery(old => ({ ...old, page: old.page + 1 })); setActiveIndex(0) }}
          aria-label={t('pagination.next')}><ChevronRight size={16} className="rtl:rotate-180" aria-hidden="true"/></button>
        {state.error && <button type="button" className={`${purchasingUiButton} rounded-app-md! min-h-9! py-1.5!`} onClick={state.refresh}>{t('actions.refresh')}</button>}
      </div>
    </div>}
  </div>
}

export default function PurchaseResourcePicker(props: Props): React.JSX.Element {
  return <Picker key={JSON.stringify([props.identityKey, props.scope.legalEntityId, props.scope.branchId, props.kind, props.priceTarget, props.currencyFilter])} {...props}/>
}
