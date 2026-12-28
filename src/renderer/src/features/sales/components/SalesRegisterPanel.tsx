import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/sales/components/SalesRegisterPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  SALES_REGISTER_METHODS, isMatchingSalesRegisterPage, isSalesRegisterQuery,
  sumVerifiedSalesRegisterPage
} from '../../../../../shared/contracts/sales/sales-register'
import type { SalesRegisterPage, SalesRegisterQuery } from '../../../../../shared/contracts/sales/sales-register'
import { salesErrorKey, salesUiButton, salesUiCard, salesUiControl } from '../hooks/useSalesOrderResources'

const labels = {
  fa: {
    title: 'دفتر فاکتورهای فروش ثبت‌شده', search: 'شماره فاکتور یا مشتری',
    from: 'از تاریخ (UTC)', to: 'تا تاریخ (UTC)', prev: 'قبلی', next: 'بعدی',
    invoice: 'فاکتور', customer: 'مشتری', revenue: 'درآمد خالص', cost: 'بهای تمام‌شده خالص',
    returns: 'برگشت ثبت‌شده / فعال',
    warning: 'برگشت مالی معتبر کسر شده است. جمع هر ارز فقط مربوط به اقلام تأییدشده همین صفحه است.',
    invalid: 'سند مالی نیازمند بررسی است.', empty: 'فاکتوری یافت نشد.',
    loading: 'در حال دریافت…', refreshing: 'در حال تازه‌سازی…',
    copy: 'کپی کد خطا', copyFailed: 'کپی ناموفق بود؛ کد را دستی کپی کنید.',
    refresh: 'تازه‌سازی', invalidDate: 'بازه تاریخ معتبر نیست؛ تاریخ شروع نباید بعد از تاریخ پایان باشد.'
  },
  ps: {
    title: 'د ثبت شوو پلور بلونو دفتر', search: 'د بل شمېره یا پېرودونکی',
    from: 'له نېټې (UTC)', to: 'تر نېټې (UTC)', prev: 'مخکینی', next: 'بل',
    invoice: 'بل', customer: 'پېرودونکی', revenue: 'خالص عاید', cost: 'خالص لګښت',
    returns: 'ثبت شوي / فعال بېرته ستنول',
    warning: 'معتبر مالي بېرته ستنول منفي شوي؛ مجموعه یوازې د دې مخ تایید شوي توکي رانغاړي.',
    invalid: 'مالي سند کتنې ته اړتیا لري.', empty: 'بل ونه موندل شو.',
    loading: 'د ترلاسه کولو په حال کې…', refreshing: 'تازه کېږي…',
    copy: 'د تېروتنې کوډ کاپي', copyFailed: 'کاپي ممکنه نه وه؛ کوډ په لاس کاپي کړئ.',
    refresh: 'تازه کول', invalidDate: 'د نېټو لړۍ ناسمه ده؛ د پیل نېټه باید له پای وروسته نه وي.'
  },
  en: {
    title: 'Posted sales invoice register', search: 'Invoice number or customer',
    from: 'From date (UTC)', to: 'To date (UTC)', prev: 'Previous', next: 'Next',
    invoice: 'Invoice', customer: 'Customer', revenue: 'Net revenue', cost: 'Net cost',
    returns: 'Posted / active returns',
    warning: 'Verified returns are deducted. Currency totals include verified rows on this page only.',
    invalid: 'Financial evidence needs review.', empty: 'No invoices found.',
    loading: 'Loading…', refreshing: 'Refreshing…', copy: 'Copy error code',
    copyFailed: 'Copy failed; select and copy the code manually.', refresh: 'Refresh',
    invalidDate: 'Invalid date range. The start date cannot be later than the end date.'
  }
} as const

interface Scope { readonly legalEntityId: string; readonly branchId: string }
interface PageState {
  readonly key: string
  readonly revision: number
  readonly data: SalesRegisterPage | null
  readonly error: string | null
  readonly loading: boolean
}

export default function SalesRegisterPanel({scope}: {readonly scope: Scope}): React.JSX.Element {
  const {i18n, t} = useTranslation('sales')
  const labelsForLanguage = labels[i18n.language.startsWith('ps') ? 'ps' : i18n.language.startsWith('en') ? 'en' : 'fa']
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState({search: '', from: '', to: '', page: 1})
  const [state, setState] = useState<PageState | null>(null)
  const [revision, setRevision] = useState(0)
  const [copyFailed, setCopyFailed] = useState(false)
  const normalizedSearch = search.normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, 100)

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(previous => previous.search === normalizedSearch
      ? previous : {...previous, search: normalizedSearch, page: 1}), 250)
    return () => window.clearTimeout(timer)
  }, [normalizedSearch])

  const request: SalesRegisterQuery = {...scope, ...query, pageSize: 25}
  const key = JSON.stringify(request)
  const dateInvalid = (!!query.from && !!query.to && query.from > query.to) || !isSalesRegisterQuery(request)
  const pendingSearch = query.search !== normalizedSearch

  useEffect(() => {
    if (dateInvalid) return
    let active = true
    setState(previous => previous?.key === key
      ? {...previous, revision, loading: true, error: null}
      : {key, revision, data: null, error: null, loading: true})
    void window.api.rpc.invoke<unknown>(SALES_REGISTER_METHODS.LIST, request).then(response => {
      if (!active) return
      if (!isMatchingSalesRegisterPage(response, request)) throw new Error('INVALID_RESPONSE')
      setState({key, revision, data: response, error: null, loading: false})
    }).catch((error: unknown) => {
      if (active) setState({key, revision, data: null, error: salesErrorKey(error), loading: false})
    })
    return () => {active = false}
  }, [key, revision, dateInvalid])

  const current = !dateInvalid && !pendingSearch && state?.key === key ? state : null
  const data = current?.data ?? null
  const loading = !dateInvalid && (pendingSearch || !current || current.revision !== revision || current.loading)
  const error = dateInvalid ? 'INVALID_DATE_RANGE' : current?.revision === revision ? current?.error ?? null : null
  const totals = sumVerifiedSalesRegisterPage(data?.items ?? [])
  const diagnostic = `${SALES_REGISTER_METHODS.LIST} · ${error ?? ''}`

  return <section className={`${salesUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`}>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{labelsForLanguage.title}</h2>
      <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={loading}
        onClick={() => setRevision(previous => previous + 1)}>{labelsForLanguage.refresh}</button>
    </header>
    <p className="text-xs text-content-secondary">{labelsForLanguage.warning}</p>
    <div className="grid gap-2 md:grid-cols-3">
      <label className="text-sm">{labelsForLanguage.search}
        <input type="search" className={`${salesUiControl} rounded-app-md!`} maxLength={100} value={search}
          onChange={event => setSearch(event.target.value)}/>
      </label>
      <label className="text-sm">{labelsForLanguage.from}
        <input type="date" className={`${salesUiControl} rounded-app-md!`} value={query.from}
          onChange={event => setQuery(previous => ({...previous, from: event.target.value, page: 1}))}/>
      </label>
      <label className="text-sm">{labelsForLanguage.to}
        <input type="date" className={`${salesUiControl} rounded-app-md!`} value={query.to}
          onChange={event => setQuery(previous => ({...previous, to: event.target.value, page: 1}))}/>
      </label>
    </div>
    {error && <div role="alert" aria-live="assertive" className="space-y-2 text-sm text-danger">
      <p>{error === 'INVALID_DATE_RANGE' ? labelsForLanguage.invalidDate :
        t(error, {defaultValue: t('errors.INTERNAL_ERROR', {defaultValue: 'Operation failed.'})})}</p>
      <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} onClick={() => {
        if (!navigator.clipboard) {setCopyFailed(true); return}
        void navigator.clipboard.writeText(diagnostic).then(() => setCopyFailed(false)).catch(() => setCopyFailed(true))
      }}>{labelsForLanguage.copy}</button>
      {copyFailed && <input readOnly className={`${salesUiControl} rounded-app-md!`} dir="ltr" value={diagnostic}
        onFocus={event => event.currentTarget.select()}/>}
    </div>}
    {loading && <p role="status" className="text-sm text-content-secondary">
      {data ? labelsForLanguage.refreshing : labelsForLanguage.loading}
    </p>}
    {data && <>
      <div className="mb-pro-table-scroll">
        <table className="mb-pro-table text-start w-full text-[13px]">
          <thead><tr>{[labelsForLanguage.invoice, labelsForLanguage.customer,
            labelsForLanguage.revenue, labelsForLanguage.cost, labelsForLanguage.returns]
            .map(heading => <th className="font-semibold text-xs p-2 text-start" key={heading}>{heading}</th>)}</tr></thead>
          <tbody>{data.items.map(row => <tr className="border-t border-line" key={row.id}>
            <td className="p-2"><bdi>{row.invoiceCode}</bdi>
              <span className="block text-xs text-content-secondary">{row.postedAt.slice(0, 10)}</span></td>
            <td className="p-2">{row.customerName}</td>
            {row.verified && row.minorUnits !== null ? <>
              <td className="p-2 mb-pro-number" data-numeric="true" dir="ltr">{formatDisplayScaled(row.netRevenueMinor, row.minorUnits)} {row.currencyCode}</td>
              <td className="p-2 mb-pro-number" data-numeric="true" dir="ltr">{formatDisplayScaled(row.netCostMinor, row.minorUnits)} {row.currencyCode}</td>
            </> : <td colSpan={2} role="alert" className="p-2 text-danger">{labelsForLanguage.invalid}</td>}
            <td className="p-2"><bdi>{row.postedReturnCount} / {row.returnCount}</bdi></td>
          </tr>)}</tbody>
        </table>
      </div>
      {!data.items.length && <p className="text-sm text-content-secondary">{labelsForLanguage.empty}</p>}
      {totals.map(total => <p key={`${total.currencyCode}:${total.minorUnits}`} className="text-sm">
        <bdi>{total.currencyCode}</bdi> · {labelsForLanguage.revenue}:{' '}
        <bdi>{formatDisplayScaled(total.netRevenueMinor.toString(), total.minorUnits)}</bdi> ·{' '}
        {labelsForLanguage.cost}: <bdi>{formatDisplayScaled(total.netCostMinor.toString(), total.minorUnits)}</bdi>
        {' '}({total.count})
      </p>)}
      <div className="flex items-center justify-between gap-2 text-sm">
        <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={loading || query.page <= 1}
          onClick={() => setQuery(previous => ({...previous, page: previous.page - 1}))}>{labelsForLanguage.prev}</button>
        <span><bdi>{query.page} / {Math.max(1, Math.ceil(data.total / 25))}</bdi></span>
        <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={loading || query.page * 25 >= data.total || query.page >= 100000}
          onClick={() => setQuery(previous => ({...previous, page: previous.page + 1}))}>{labelsForLanguage.next}</button>
      </div>
    </>}
  </section>
}
