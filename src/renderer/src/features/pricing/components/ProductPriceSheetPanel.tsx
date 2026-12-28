// src/renderer/src/features/pricing/components/ProductPriceSheetPanel.tsx

import { useSearchParams } from 'react-router'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, RefreshCw, ClipboardList, Search, Lock, X, Printer } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import ProductCenterActions, {centerBranchPermission} from '../../products/components/ProductCenterActions'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { hasNavigationPermission } from '../../../app/navigation/registry'
import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'
import { PRICE_SHEET_LIST_PAGE_SIZE, PRICE_SHEET_PAGE_SIZE, PRICE_SHEET_PRINT_LIMIT, formatSheetAmount } from '../../../../../shared/contracts/pricing/product-price-sheet'
import type { PriceSheetList, PriceSheetRequest, SheetPrice } from '../../../../../shared/contracts/pricing/product-price-sheet'
import { PRICING_UI_PERMISSIONS } from '../ui-policy'
import { ensurePricingTranslations } from '../routes'
import { usePriceSheetOptions, useProductPriceSheet, printProductPriceSheet } from '../hooks/useProductPriceSheet'

import { pricingErrorKey } from '../hooks/usePricing'

ensurePricingTranslations()

const inputClass = 'min-h-10 min-w-0 w-full rounded-app-sm border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand'
const buttonClass = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-sm border border-line px-3 text-sm text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'

interface PageProps {
  readonly identityKey: string
  readonly workspace: WorkspaceContextResult
}

interface ListSelectorProps extends PageProps {
  readonly scope: { legalEntityId: string; branchId: string }
  readonly kind: 'SALE' | 'PURCHASE'
  readonly currency: string | null
  readonly selected: PriceSheetList | null
  readonly onSelect: (list: PriceSheetList | null) => void
}

function PageButtons({ page, totalPages, busy, onChange }: { page: number; totalPages: number; busy: boolean; onChange: (page: number) => void }) {
  const { t } = useTranslation('pricing')
  return <div className="flex flex-wrap items-center justify-end gap-2">
    <span className="text-xs tabular-nums text-content-muted" dir="ltr">{page} / {Math.max(1, totalPages)}</span>
    <button type="button" className={buttonClass} disabled={busy || page <= 1} onClick={() => onChange(page - 1)}>{t('sheet.previous')}</button>
    <button type="button" className={buttonClass} disabled={busy || page >= totalPages} onClick={() => onChange(page + 1)}>{t('sheet.next')}</button>
  </div>
}

function ListSelector({ identityKey, workspace, scope, kind, currency, selected, onSelect }: ListSelectorProps) {
  const { t } = useTranslation('pricing')
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(1)
  useEffect(() => {
    const timer = setTimeout(() => { setFilter(search.trim()); setPage(1) }, 250)
    return () => clearTimeout(timer)
  }, [search])
  const options = usePriceSheetOptions(identityKey, workspace.tenant.id, open ? {
    ...scope, kind, currencyCode: currency, search: filter, page, pageSize: PRICE_SHEET_LIST_PAGE_SIZE
  } : null)
  const title = t(kind === 'SALE' ? 'sheet.saleList' : 'sheet.purchaseList')
  return <div className="min-w-0 space-y-1.5">
    <div className="text-xs font-medium text-content-secondary">{title}</div>
    <div className="flex gap-2">
      <button type="button" className={`${buttonClass} flex-1 min-w-0 justify-between`} aria-expanded={open} onClick={() => setOpen(value => !value)}>
        <span className="min-w-0 truncate">{selected ? `${selected.name} · ${selected.currencyCode}` : t('sheet.selectList')}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {selected && <button type="button" className={buttonClass} aria-label={t('actions.clear')} onClick={() => { onSelect(null); setOpen(false) }}><X size={16} aria-hidden="true" /></button>}
    </div>
    {open && <div className="rounded-app-sm border border-line bg-surface p-3 space-y-2">
      <input className={inputClass} aria-label={title} value={search} maxLength={120} onChange={event => setSearch(event.target.value)} placeholder={t('sheet.searchLists')} />
      {options.loading && <p role="status" className="text-xs text-content-muted">{t('sheet.loading')}</p>}
      {options.error && <div role="alert" className="flex items-center justify-between gap-2 text-sm text-content"><span>{t(options.error)}</span><button type="button" className={buttonClass} onClick={options.refresh}>{t('actions.retry')}</button></div>}
      {options.value && <>
        <div className="max-h-48 overflow-y-auto space-y-1">
          {options.value.items.map(row => <button key={row.id} type="button" disabled={options.refreshing || search.trim() !== filter} className="w-full rounded-md border border-line p-2 text-start hover:bg-surface-secondary disabled:opacity-50" onClick={() => { onSelect(row); setOpen(false) }}>
            <span className="block break-words text-sm font-medium text-content">{row.name}</span><span className="block text-xs text-content-muted" dir="ltr">{row.code} · {row.currencyCode} · {t(`types.${row.type}`)}</span>
          </button>)}
          {options.value.items.length === 0 && <p className="p-2 text-sm text-content-muted">{t('sheet.noLists')}</p>}
        </div>
        <PageButtons page={page} totalPages={options.value.totalPages} busy={options.refreshing} onChange={setPage} />
      </>}
    </div>}
  </div>
}

function PriceCell({ price, currency }: { price: SheetPrice; currency: string }) {
  const { t } = useTranslation('pricing')
  return price.state === 'CURRENT' ? <>
    <bdi className="block font-semibold tabular-nums" dir="ltr">{formatSheetAmount(price.amount, price.scale)} {currency}</bdi>
    <span className="block text-xs text-content-muted">{price.unit} · {t(price.taxIncluded ? 'sheet.taxIncluded' : 'sheet.taxExcluded')}</span>
  </> : <span className="text-xs text-content-muted">{t(`sheet.priceState.${price.state}`)}</span>
}

function PageContent({ identityKey, workspace }: PageProps) {
  const { t, i18n } = useTranslation('pricing')
  const [params]=useSearchParams()
  const branch = workspace.branches.find(row => row.id === (params.get('branchId')??workspace.activeBranchId))
  const canRead = !!branch && hasNavigationPermission(workspace,{code:'catalog.products.view',scope:'TENANT'}) &&
    ['inventory.balances.view','warehouses.view'].every(code=>centerBranchPermission(workspace,branch,code))
  const canPurchase = hasNavigationPermission(workspace, { code: PRICING_UI_PERMISSIONS.ITEMS_MANAGE, scope: 'TENANT' })
  const [sale, setSale] = useState<PriceSheetList | null>(null)
  const [purchase, setPurchase] = useState<PriceSheetList | null>(null)
  const [search, setSearch] = useState((params.get('search')??'').slice(0,120))
  const [category, setCategory] = useState('')
  const [filters, setFilters] = useState({ search: search.trim(), category: '' })
  const [page, setPage] = useState(1)
  const [securityRevision, setSecurityRevision] = useState(0)
  const [printing, setPrinting] = useState(false)
  const [printMessage, setPrintMessage] = useState<{ key: string; count?: number; error: boolean } | null>(null)
  const printLock = useRef(false)
  const printGeneration = useRef(0)
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; printGeneration.current++ } }, [])
  useEffect(() => {
    const timer = setTimeout(() => { setFilters({ search: search.trim(), category: category.trim() }); setPage(1) }, 250)
    return () => clearTimeout(timer)
  }, [search, category])
  useEffect(() => window.api.businessEvents.subscribe(({ topics }) => {
    if (topics.some(topic => ['*', 'auth', 'permissions', 'license'].includes(topic))) {
      printGeneration.current++; setPrintMessage(null)
      setSale(null); setPurchase(null); setSearch(''); setCategory(''); setFilters({ search: '', category: '' }); setPage(1)
      setSecurityRevision(value => value + 1)
    }
  }), [])
  const scope = branch ? { legalEntityId: branch.legalEntityId, branchId: branch.id } : null
  const request: PriceSheetRequest | null = canRead && scope && sale ? {
    ...scope, saleListId: sale.id, purchaseListId: canPurchase ? purchase?.id ?? null : null,
    ...filters, page, pageSize: PRICE_SHEET_PAGE_SIZE
  } : null
  const sheet = useProductPriceSheet(identityKey, workspace.tenant.id, request)
  const result = sheet.value
  const filterPending = search.trim() !== filters.search || category.trim() !== filters.category
  const busy = sheet.loading || sheet.refreshing || filterPending || printing
  const print = async () => {
    if (!request || !result || result.total === 0 || busy || printLock.current) return
    if (result.total > PRICE_SHEET_PRINT_LIMIT) { setPrintMessage({ key: 'sheet.printLimit', count: result.total, error: true }); return }
    const serial = ++printGeneration.current
    printLock.current = true
    setPrinting(true); setPrintMessage(null)
    try {
      const locale = i18n.language.startsWith('fa') ? 'fa' : i18n.language.startsWith('ps') ? 'ps' : 'en'
      printProductPriceSheet({ legalEntityId: request.legalEntityId, branchId: request.branchId, saleListId: request.saleListId,
        purchaseListId: request.purchaseListId, search: request.search, category: request.category, locale })

    } catch (error: unknown) {
      if (mounted.current && printGeneration.current === serial) setPrintMessage({ key: pricingErrorKey(error), error: true })
    } finally {
      printLock.current = false
      if (mounted.current) setPrinting(false)
    }
  }
  const selectSale = (value: PriceSheetList | null) => { setSale(value); setPurchase(null); setPage(1) }
  if (!branch || !scope || !canRead) return <section className="mb-panel rounded-app-md border border-line bg-surface p-4 text-sm text-content" role="status">{t(branch ? 'sheet.permission' : 'sheet.branchRequired')}</section>
  return <div className="space-y-3">
    <header className="flex flex-wrap items-center gap-3">
      <div className="flex size-11 shrink-0 items-center justify-center rounded-app-md border border-line bg-surface"><ClipboardList size={22} aria-hidden="true" /></div>
      <div className="flex-1 min-w-0"><h1 className="tracking-tight text-xl font-semibold text-content">{t('sheet.title')}</h1><p className="text-sm text-content-muted">{branch.name} · {t('sheet.readOnly')}</p></div>
      <button type="button" className={buttonClass} disabled={!request || busy} onClick={sheet.refresh}><RefreshCw size={16} aria-hidden="true" />{t('actions.refresh')}</button>
      <button type="button" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-app-sm bg-brand px-3 text-sm font-medium text-on-brand hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40" disabled={!result || !result.total || busy} onClick={() => void print()}><Printer size={16} aria-hidden="true" />{t(printing ? 'sheet.printPreparing' : 'sheet.printA4')}</button>
    </header>
    {printMessage && <div role={printMessage.error ? 'alert' : 'status'} className="rounded-app-sm border border-line bg-surface p-3 text-sm text-content">{t(printMessage.key, { count: printMessage.count ?? 0, limit: PRICE_SHEET_PRINT_LIMIT })}</div>}
    <fieldset disabled={printing} className="min-w-0 rounded-app-md border border-line bg-surface p-3 space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        <ListSelector key={`sale:${securityRevision}`} identityKey={identityKey} workspace={workspace} scope={scope} kind="SALE" currency={null} selected={sale} onSelect={selectSale} />
        {canPurchase && sale && <ListSelector key={`purchase:${sale.id}:${securityRevision}`} identityKey={identityKey} workspace={workspace} scope={scope} kind="PURCHASE" currency={null} selected={purchase} onSelect={value => { setPurchase(value); setPage(1) }} />}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="space-y-1.5 text-xs font-medium text-content-secondary"><span className="flex gap-1 items-center"><Search size={14} aria-hidden="true" />{t('sheet.search')}</span><input className={inputClass} value={search} maxLength={120} onChange={event => setSearch(event.target.value)} /></label>
        <label className="space-y-1.5 text-xs font-medium text-content-secondary"><span>{t('sheet.categoryFilter')}</span><input className={inputClass} value={category} maxLength={120} onChange={event => setCategory(event.target.value)} /></label>
      </div>
    </fieldset>
    {!sale && <div className="rounded-app-md border border-line bg-surface p-4 text-sm text-content-muted">{t('sheet.chooseSale')}</div>}
    {sheet.error && <div role="alert" className="rounded-app-md border border-line bg-surface p-4 flex items-center justify-between gap-3 text-sm"><span>{t(sheet.error)}</span><button type="button" className={buttonClass} onClick={sheet.refresh}>{t('actions.retry')}</button></div>}
    {sheet.loading && <div role="status" className="rounded-app-md border border-line bg-surface p-4 text-sm text-content-muted">{t('sheet.loading')}</div>}
    {result && <section className="mb-panel rounded-app-md border border-line bg-surface overflow-hidden" aria-busy={busy}>
      <div className="flex flex-wrap items-center gap-3 border-b border-line p-3 text-xs text-content-muted">
        <Lock size={14} aria-hidden="true" /><span>{result.saleList.name} · {result.saleList.currencyCode}</span>
        {result.purchaseList && <span>{t('sheet.purchaseList')}: {result.purchaseList.name}</span>}
        <span>{t('sheet.total')}: {result.total}</span><span className="ms-auto">{t('sheet.asOf')}: {new Date(result.asOf).toLocaleString(i18n.language)}</span>
        {busy && <span role="status">{t('sheet.updating')}</span>}
      </div>
      <div className="mb-pro-table-scroll ">
        <table className="mb-pro-table w-full min-w-[820px] text-start  text-content" data-density="compact">
          <thead className="bg-surface-secondary text-xs text-content-secondary"><tr>
            {['number', 'code', 'product', 'category', 'model', 'stockUnit', 'available', 'sale'].map(key => <th key={key} scope="col" data-align={['number','available','sale'].includes(key)?'end':undefined} className="text-xs px-3 py-2 text-start font-semibold">{t(`sheet.columns.${key}`)}</th>)}
            {result.purchaseList && <th scope="col" data-align="end" className="text-xs px-3 py-2 text-start font-semibold">{t('sheet.columns.purchase')}</th>}
          </tr></thead>
          <tbody>{result.items.map((row, index) => <tr key={row.id} className="border-t border-line align-middle hover:bg-surface-secondary">
            <td className="px-3 py-1.5 mb-pro-number" data-numeric="true">{(result.page - 1) * result.pageSize + index + 1}</td>
            <td className="px-3 py-2 text-xs"><bdi dir="ltr">{row.code}</bdi></td>
            <th scope="row" className="font-semibold text-xs px-3 py-2 font-medium text-start break-words max-w-[240px]">{row.name}</th>
            <td className="px-3 py-2 break-words max-w-[180px]">{row.category ?? '—'}</td>
            <td className="px-3 py-2 break-words max-w-[180px]">{row.model ?? '—'}</td>
            <td className="px-3 py-2">{row.stockUnit ?? '—'}</td>
            <td className="px-3 py-1.5 mb-pro-number" data-numeric="true">{row.stock.state === 'CURRENT' ? <bdi dir="ltr">{formatSheetAmount(row.stock.amount, row.stock.scale)}</bdi> : <span className="text-xs text-content-muted">{t(`sheet.stockState.${row.stock.state}`)}</span>}</td>
            <td className="px-3 py-1.5" data-numeric="true"><PriceCell price={row.sale} currency={result.saleList.currencyCode} /></td>
            {result.purchaseList && <td className="px-3 py-1.5" data-numeric="true">{row.purchase && <PriceCell price={row.purchase} currency={result.purchaseList.currencyCode} />}</td>}
          </tr>)}</tbody>
        </table>
        {result.items.length === 0 && <p className="p-4 text-center text-sm text-content-muted">{t('sheet.noProducts')}</p>}
      </div>
      <footer className="border-t border-line p-3 space-y-2">
        <PageButtons page={result.page} totalPages={result.totalPages} busy={busy} onChange={setPage} />
        <p className="text-xs text-content-muted">{t('sheet.hint')}</p>
        <p className="text-xs text-content-muted">{t('sheet.printHint', { limit: PRICE_SHEET_PRINT_LIMIT })}</p>
        {result.purchaseList && <p className="text-xs text-content-muted">{t('purchaseEditor.hint')}</p>}
      </footer>
    </section>}
  </div>
}

export default function ProductPricesPage() {
  const [params]=useSearchParams()
  return <WorkspaceLayout requiredPermission={{ code: PRICING_UI_PERMISSIONS.VIEW, scope: 'TENANT' }}>
    {({ auth, workspace }) => {
      const identityKey = JSON.stringify([auth.identity.tenantId, auth.identity.userId, workspace.device.id, workspace.activeBranchId, workspace.permissions, workspace.moduleAccess, params.toString()])
      return <div className="space-y-3"><ProductCenterActions workspace={workspace}/><PageContent key={identityKey} identityKey={identityKey} workspace={workspace} /></div>
    }}
  </WorkspaceLayout>
}
