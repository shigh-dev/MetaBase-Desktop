import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/pricing/pages/CurrenciesPage.tsx

import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Banknote, Check, ChevronLeft, ChevronRight, Pencil, Plus, RefreshCw, Search, ShieldCheck, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { CUSTOM_CURRENCY_MAX_MINOR_UNITS, isCreateCurrencyRequest } from '../../../../../shared/contracts/pricing'
import type { CreateCurrencyRequest, CurrencyStatus } from '../../../../../shared/contracts/pricing'
import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'
import { currencyDisplayName, currencyLanguage } from '../../../../../shared/contracts/currency-reference'
import { openingRateFraction, type OpeningCurrency } from '../../../../../shared/contracts/inventory-opening-fx'
import { hasNavigationPermission } from '../../../app/navigation/registry'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { useSettings } from '../../settings/SettingsProvider'
import { pricingApi, pricingErrorKey, useCurrencies, useCurrencyRates } from '../hooks/usePricing'
import { PRICING_UI_PERMISSIONS } from '../ui-policy'
import { ensurePricingTranslations } from '../routes'

ensurePricingTranslations()


const inputClass = 'min-h-10 w-full rounded-app-sm border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const buttonClass = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-sm border border-line px-3 text-sm font-medium text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'
const primaryClass = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-sm bg-brand px-4 text-sm font-semibold text-on-brand hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'

interface Props {
  readonly identityKey: string
  readonly workspace: WorkspaceContextResult
  readonly canCreate: boolean
}

const emptyForm = { code: '', name: '', nativeName: '', symbol: '', minorUnits: '2' }

const rateLabels = {
  fa: {
    title: 'نرخ موجودی', base: 'ارز حسابداری', add: 'تعیین نرخ', edit: 'ویرایش نرخ',
    saved: 'نرخ برای ثبت‌های بعدی ذخیره شد.', invalid: 'نرخ مثبت با حداکثر ۱۲ رقم اعشار وارد کنید.',
    hint: 'تغییر نرخ فقط روی موجودی‌های جدید اثر دارد.', unavailable: 'برای تنظیم نرخ، شعبه را انتخاب کنید.'
  },
  ps: {
    title: 'د زېرمې نرخ', base: 'د حسابدارۍ اسعار', add: 'نرخ ټاکل', edit: 'نرخ بدلول',
    saved: 'نرخ د راتلونکو ثبتونو لپاره خوندي شو.', invalid: 'مثبت نرخ تر ۱۲ اعشاري رقمونو پورې ولیکئ.',
    hint: 'د نرخ بدلون یوازې پر نوې ثبتېدونکې زېرمې اغېز لري.', unavailable: 'د نرخ ټاکلو لپاره څانګه وټاکئ.'
  },
  en: {
    title: 'Stock rate', base: 'Accounting currency', add: 'Set rate', edit: 'Edit rate',
    saved: 'Rate saved for future entries.', invalid: 'Enter a positive rate with up to 12 decimal places.',
    hint: 'Changing a rate affects new stock entries only.', unavailable: 'Select a branch to set rates.'
  }
} as const

interface RateCellProps {
  currency: OpeningCurrency
  functional: string
  entityId: string
  canEdit: boolean
  refresh: () => void
}

function RateCell({ currency, functional, entityId, canEdit, refresh }: RateCellProps): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')
  const labels = rateLabels[currencyLanguage(i18n.language)]
  const [value, setValue] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const locked = useRef(false)
  const alive = useRef(false)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  const { code, rate, rateId } = currency
  if (code === functional) return <span className="text-xs text-content-secondary">{labels.base}</span>
  const label = rate ? labels.edit : labels.add
  const pair = `1 ${code} = ${rate ?? '…'} ${functional}`
  const parsed = value === null ? null : openingRateFraction(value)
  const close = () => {
    if (!locked.current) { setValue(null); setError(null) }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canEdit || locked.current || !parsed || parsed.rate === rate) return
    locked.current = true
    setSaving(true)
    setError(null)
    try {
      await pricingApi.currencies.setRate({
        legalEntityId: entityId, currencyCode: code, functionalCurrencyCode: functional,
        previousRateId: rateId, rate: parsed.rate
      })
      if (alive.current) {
        setValue(null)
        toast.success(labels.saved)
        refresh()
      }
    } catch (failure: unknown) {
      if (alive.current) {
        const key = pricingErrorKey(failure)
        if (key === 'errors.conflict') { toast.error(t(key)); refresh() }
        setError(t(key))
      }
    } finally {
      locked.current = false
      if (alive.current) setSaving(false)
    }
  }

  if (!canEdit || value === null) return (
    <div className="flex items-center gap-2 whitespace-nowrap">
      {rate && <bdi dir="ltr" className="mb-pro-number">{pair}</bdi>}
      {canEdit ? <button type="button" className={buttonClass} title={label} aria-label={`${label} ${code}`}
        onClick={() => setValue(rate ?? '')}>
        <Pencil size={14} aria-hidden="true" />{!rate && label}
      </button> : !rate && '—'}
    </div>
  )
  return (
    <form className="space-y-1" onSubmit={submit} onKeyDown={e => { if (e.key === 'Escape') close() }}>
      <div className="flex items-center gap-1">
        <label dir="ltr" className="inline-flex items-center gap-1 whitespace-nowrap">
          1 {code} =
          <input className={`${inputClass} min-w-24 max-w-36`} inputMode="decimal" autoComplete="off"
            autoFocus required value={value} maxLength={32} disabled={saving} aria-label={`${labels.title} ${code} / ${functional}`}
            aria-invalid={Boolean(value && !parsed)} onChange={event => { setValue(event.target.value); setError(null) }} />
          {functional}
        </label>
        <button type="submit" className={primaryClass} aria-label={t('actions.save')}
          disabled={saving || !parsed || parsed.rate === rate}><Check size={16} aria-hidden="true" /></button>
        <button type="button" className={buttonClass} aria-label={t('actions.cancel')}
          disabled={saving} onClick={close}><X size={16} aria-hidden="true" /></button>
      </div>
      {(error || (value && !parsed)) && <p role="alert" className="text-xs text-danger">{error ?? labels.invalid}</p>}
      <p className="text-xs text-content-secondary">{labels.hint}</p>
    </form>
  )
}

function CurrenciesContent({ identityKey, workspace, canCreate }: Props): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')
  const settings = useSettings()
  const language = currencyLanguage(i18n.language)
  const snapshot = settings.snapshot?.tenant.id === workspace.tenant.id && settings.snapshot.userId === workspace.user.id
    ? settings.snapshot : null
  const branch = workspace.branches.find((row) => row.id === workspace.activeBranchId)
  const entityId = branch?.legalEntityId ?? workspace.device.legalEntityId ?? null
  const rates = useCurrencyRates(identityKey, entityId)
  const rateText = rateLabels[language]
  const byCode = useMemo(()=>new Map(rates.config?.currencies.map(row => [row.code, row] as const)),[rates.config])
  const defaultCode = entityId === null ? snapshot?.configuration.defaultCurrencyCode ?? null
    : snapshot?.legalEntity?.id === entityId ? snapshot.legalEntityConfiguration?.defaultCurrencyCode ?? null : null
  const configuredSize = snapshot?.preferences.defaultPageSize ?? 25
  const pageSize = Number.isSafeInteger(configuredSize) ? Math.max(1, Math.min(100, configuredSize)) : 25
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const lock = useRef(false)
  const mounted = useRef(false)
  const generation = useRef(0)
  const currencies = useCurrencies(identityKey, { page: 1, pageSize, search: '', status: 'ALL' })
  const { setQuery, refresh } = currencies

  useEffect(() => {
    mounted.current = true
    const unsubscribe = window.api.businessEvents.subscribe(({ topics }) => {
      if (topics.some((topic) => ['*', 'auth', 'permissions', 'license'].includes(topic))) {
        generation.current += 1
        setOpen(false)
        setForm(emptyForm)
        setFormError(null)
      }
    })
    return () => { mounted.current = false; generation.current += 1; unsubscribe() }
  }, [])

  useEffect(() => {
    setQuery((previous) => previous.pageSize === pageSize ? previous : { ...previous, pageSize, page: 1 })
  }, [pageSize, setQuery])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const value = search.trim()
      setQuery((previous) => previous.search === value ? previous : { ...previous, search: value, page: 1 })
    }, 250)
    return () => window.clearTimeout(timer)
  }, [search, setQuery])

  const pages = Math.max(1, Math.ceil(currencies.total / currencies.query.pageSize))
  const blocked = currencies.loading || currencies.refreshing || Boolean(currencies.error) || (currencies.query.search ?? '') !== search.trim()
  const Previous = language === 'en' ? ChevronLeft : ChevronRight
  const Next = language === 'en' ? ChevronRight : ChevronLeft

  function closeForm(): void {
    if (lock.current) return
    setOpen(false)
    setForm(emptyForm)
    setFormError(null)
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (lock.current || !canCreate || !mounted.current) return
    const request: CreateCurrencyRequest = {
      code: form.code.trim().toUpperCase(), name: form.name.trim(), nativeName: form.nativeName.trim() || null,
      symbol: form.symbol.trim() || null, minorUnits: Number(form.minorUnits)
    }
    if (!isCreateCurrencyRequest(request)) { setFormError(t('currencyEditor.invalid')); return }
    lock.current = true
    setSaving(true)
    setFormError(null)
    const serial = ++generation.current
    try {
      await pricingApi.currencies.create(request)
      if (!mounted.current || serial !== generation.current) return
      setOpen(false)
      setForm(emptyForm)
      refresh()
      rates.refresh()
      void settings.reload()
      toast.success(t('currencyEditor.success'))
    } catch (error: unknown) {
      if (!mounted.current || serial !== generation.current) return
      const key = pricingErrorKey(error)
      const busy = typeof error === 'object' && error !== null && 'code' in error && error.code === 'BUSY'
      const message = busy ? t('currencyEditor.busy') : key === 'errors.conflict' ? t('currencyEditor.duplicate') : key === 'errors.accessDenied' ? t('currencyEditor.ownerOnly')
        : key === 'errors.invalidRequest' ? t('currencyEditor.invalid') : t(key)
      setFormError(message)
      toast.error(message)
    } finally {
      lock.current = false
      if (mounted.current) setSaving(false)
    }
  }

  return (
    <div className="space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-app-sm border border-line bg-surface"><Banknote size={21} aria-hidden="true" /></div>
          <div><h1 className="tracking-tight text-xl font-semibold text-content">{t('sections.currencies')}</h1><p className="text-xs text-content-secondary">{t('currencyEditor.description')}</p></div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className={buttonClass} disabled={currencies.loading || currencies.refreshing || saving} onClick={() => { refresh(); rates.refresh(); void settings.reload() }} aria-label={t('actions.refresh')} title={t('actions.refresh')}><RefreshCw size={16} aria-hidden="true" /></button>
          {canCreate && <button type="button" className={primaryClass} disabled={open || saving} onClick={() => setOpen(true)}><Plus size={16} aria-hidden="true" />{t('currencyEditor.add')}</button>}
        </div>
      </header>
      <section className="mb-panel flex flex-wrap items-center justify-between gap-2 rounded-app-md border border-line bg-surface px-4 py-3">
        <div className="flex items-center gap-3"><span className="text-sm text-content-secondary">{t('currencyEditor.defaultCurrency')}</span><bdi className="font-semibold text-content">{defaultCode ?? '—'}</bdi></div>
        {defaultCode === null ? <button type="button" className="text-xs text-content-secondary underline" onClick={() => void settings.reload()}>{t('currencyEditor.unavailable')} {t('actions.retry')}</button>
          : snapshot && !snapshot.activeCurrencies.includes(defaultCode) ? <span className="text-xs text-danger">{t('currencyEditor.inactive')}</span> : null}
      </section>
      {open && canCreate && (
        <form onSubmit={submit} className="mb-panel mb-pro-surface space-y-2.5 rounded-app-md border border-line bg-surface p-4" aria-busy={saving}>
          <header className="flex items-center justify-between gap-2"><h2 className="font-semibold text-content">{t('currencyEditor.add')}</h2><button type="button" disabled={saving} className={buttonClass} onClick={closeForm} aria-label={t('actions.close')}><X size={16} aria-hidden="true" /></button></header>
          <fieldset disabled={saving} className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm text-content-secondary">{t('fields.currencyCode')} *<input className={inputClass} dir="ltr" maxLength={3} autoComplete="off" required value={form.code} onChange={(event) => setForm((old) => ({ ...old, code: event.target.value.toUpperCase() }))} placeholder="EUR" /></label>
            <label className="space-y-1 text-sm text-content-secondary">{t('fields.currencyName')} *<input className={inputClass} maxLength={120} required value={form.name} onChange={(event) => setForm((old) => ({ ...old, name: event.target.value }))} /></label>
            <label className="space-y-1 text-sm text-content-secondary">{t('currencyEditor.native')}<input className={inputClass} maxLength={120} value={form.nativeName} onChange={(event) => setForm((old) => ({ ...old, nativeName: event.target.value }))} /></label>
            <label className="space-y-1 text-sm text-content-secondary">{t('fields.currencySymbol')}<input className={inputClass} maxLength={16} value={form.symbol} onChange={(event) => setForm((old) => ({ ...old, symbol: event.target.value }))} /></label>
            <label className="space-y-1 text-sm text-content-secondary">{t('currencyEditor.precision')}<select className={inputClass} value={form.minorUnits} onChange={(event) => setForm((old) => ({ ...old, minorUnits: event.target.value }))}>{Array.from({ length: CUSTOM_CURRENCY_MAX_MINOR_UNITS + 1 }, (_, index) => <option key={index} value={index}>{index}</option>)}</select></label>
          </fieldset>
          <p className="text-xs leading-5 text-content-secondary">{t('currencyEditor.notice')}</p>
          {formError && <p role="alert" className="text-sm text-danger">{formError}</p>}
          <footer className="flex justify-end gap-2 border-t border-line pt-3"><button type="button" className={buttonClass} disabled={saving} onClick={closeForm}>{t('actions.cancel')}</button><button type="submit" className={primaryClass} disabled={saving}>{saving ? t('actions.saving') : t('actions.save')}</button></footer>
        </form>
      )}
      <section aria-busy={currencies.loading || currencies.refreshing} className="mb-panel overflow-hidden rounded-app-md border border-line bg-surface">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="relative min-w-40 flex-1"><Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-muted" aria-hidden="true" /><input className={`${inputClass} ps-9`} type="search" maxLength={120} value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('actions.search')} aria-label={t('actions.search')} /></div>
          <select aria-label={t('fields.status')} className={`${inputClass} max-w-44`} value={currencies.query.status ?? 'ALL'} onChange={(event) => setQuery((previous) => ({ ...previous, page: 1, status: event.target.value as CurrencyStatus | 'ALL' }))}>{(['ALL', 'ACTIVE', 'INACTIVE', 'HISTORICAL'] as const).map((status) => <option key={status} value={status}>{t(`statuses.${status}`)}</option>)}</select>
        </div>
        {!entityId && <p className="px-3 py-2 text-xs text-content-secondary">{rateText.unavailable}</p>}
        {rates.error && <div role="alert" className="flex items-center justify-between gap-2 border-b border-line p-3">
          <span className="text-sm text-danger">{rateText.title} · {t(rates.error)}</span>
          <button type="button" className={buttonClass} onClick={rates.refresh}>{t('actions.retry')}</button>
        </div>}
        {currencies.error && <div role="alert" className="flex items-center justify-between gap-2 border-b border-line p-3"><p className="text-sm text-danger">{t(currencies.error)}</p><button type="button" className={buttonClass} onClick={refresh}>{t('actions.retry')}</button></div>}
        <div className="mb-pro-table-scroll ">
          <table className="mb-pro-table text-start w-full min-w-[560px]" data-density="compact">
            <caption className="sr-only">{t('sections.currencies')}</caption>
            <thead className="border-b border-line bg-surface-secondary text-xs text-content-secondary"><tr>{[t('fields.currencyCode'), t('fields.currencyName'), t('fields.currencySymbol'), t('currencyEditor.example'), rateText.title, t('fields.status')].map((heading) => <th key={heading} scope="col" className="font-semibold text-xs px-3 py-2 text-start font-medium">{heading}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{currencies.items.map((row) => (
              <tr key={row.code} className="hover:bg-surface-secondary">
                <td className="px-3 py-2"><bdi className="font-semibold text-content">{row.code}</bdi></td>
                <td className="px-3 py-2"><div className="flex items-center gap-2 text-content">{currencyDisplayName(row, language)}{(row.code === 'AFN' || row.code === 'USD') && <span title={t('currencyEditor.standard')} aria-label={t('currencyEditor.standard')}><ShieldCheck size={15} className="text-content-secondary" aria-hidden="true" /></span>}</div><span className="text-xs text-content-secondary">{row.code === defaultCode ? t('currencyEditor.defaultCurrency') : row.isCustom ? t('currencyEditor.custom') : row.name}</span></td>
                <td className="px-3 py-2 text-content"><bdi>{row.symbol ?? '—'}</bdi></td>
                <td className="mb-pro-number px-3 py-2 text-content" data-numeric="true"><bdi className="mb-pro-number">{formatDisplayScaled((100n * 10n ** BigInt(row.minorUnits)).toString(), row.minorUnits, row.minorUnits)}</bdi><div className="text-xs text-content-secondary">{t('currencyEditor.precision')}: {row.minorUnits}</div></td>
                <td className="px-3 py-2 text-content">
                  {entityId && rates.config && row.status === 'ACTIVE' && byCode.has(row.code)
                    ? <RateCell key={JSON.stringify([entityId, rates.config.baseCurrencyCode, byCode.get(row.code)?.rateId])}
                        currency={byCode.get(row.code)!} functional={rates.config.baseCurrencyCode} entityId={entityId}
                        canEdit={canCreate} refresh={rates.refresh} />
                    : '—'}
                </td>
                <td className="px-3 py-2 text-content-secondary">{t(`statuses.${row.status}`)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {currencies.loading && <p role="status" className="py-6 text-center text-sm text-content-secondary">{t('table.loading')}</p>}
        {!currencies.loading && !currencies.error && !currencies.items.length && <p className="py-6 text-center text-sm text-content-secondary">{t('table.empty')}</p>}
        <footer className="flex items-center justify-between gap-3 border-t border-line p-3 text-xs text-content-secondary"><span>{currencies.total.toLocaleString(i18n.language)} {t('sections.currencies')}</span><nav className="rounded-app-lg border border-line bg-surface p-1.5 flex items-center gap-2" aria-label={t('table.pageOf', { page: currencies.query.page, pages })}><button className={buttonClass} type="button" disabled={blocked || currencies.query.page <= 1} onClick={() => setQuery((old) => ({ ...old, page: old.page - 1 }))} aria-label={t('table.previous')}><Previous size={16} /></button><bdi>{currencies.query.page} / {pages}</bdi><button className={buttonClass} type="button" disabled={blocked || currencies.query.page >= pages} onClick={() => setQuery((old) => ({ ...old, page: old.page + 1 }))} aria-label={t('table.next')}><Next size={16} /></button></nav></footer>
      </section>
      <p className="text-xs leading-5 text-content-secondary">{t('currencyEditor.notice')}</p>
    </div>
  )
}

export default function CurrenciesPage(): React.JSX.Element {
  return <WorkspaceLayout requiredPermission={{ code: PRICING_UI_PERMISSIONS.CURRENCIES_VIEW, scope: 'TENANT' }}>{({ auth, workspace }) => {
    const canCreate = hasNavigationPermission(workspace, { code: PRICING_UI_PERMISSIONS.CURRENCIES_CREATE, scope: 'TENANT' }) && workspace.roles.some((role) => role.code === 'OWNER' && role.scope === 'TENANT')
    const identityKey = JSON.stringify([auth.identity.tenantId, auth.identity.userId, workspace.device.id, workspace.activeBranchId, canCreate])
    return <CurrenciesContent key={identityKey} identityKey={identityKey} workspace={workspace} canCreate={canCreate} />
  }}</WorkspaceLayout>
}
