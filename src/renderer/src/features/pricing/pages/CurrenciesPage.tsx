// src/renderer/src/features/pricing/pages/CurrenciesPage.tsx

import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Banknote, ChevronLeft, ChevronRight, Plus, RefreshCw, Search, ShieldCheck, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { CUSTOM_CURRENCY_MAX_MINOR_UNITS, isCreateCurrencyRequest } from '../../../../../shared/contracts/pricing'
import type { CreateCurrencyRequest, CurrencyStatus } from '../../../../../shared/contracts/pricing'
import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'
import { currencyDisplayName, currencyLanguage } from '../../../../../shared/contracts/currency-reference'
import { formatExactMoney } from '../../../../../shared/contracts/money-input'
import { hasNavigationPermission } from '../../../app/navigation/registry'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { useSettings } from '../../settings/SettingsProvider'
import { pricingApi, pricingErrorKey, useCurrencies } from '../hooks/usePricing'
import { PRICING_UI_PERMISSIONS } from '../navigation'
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

function CurrenciesContent({ identityKey, workspace, canCreate }: Props): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')
  const settings = useSettings()
  const language = currencyLanguage(i18n.language)
  const snapshot = settings.snapshot?.tenant.id === workspace.tenant.id && settings.snapshot.userId === workspace.user.id
    ? settings.snapshot : null
  const branch = workspace.branches.find((row) => row.id === workspace.activeBranchId)
  const entityId = branch?.legalEntityId ?? workspace.device.legalEntityId ?? null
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
          <button type="button" className={buttonClass} disabled={currencies.loading || currencies.refreshing || saving} onClick={() => { refresh(); void settings.reload() }} aria-label={t('actions.refresh')} title={t('actions.refresh')}><RefreshCw size={16} aria-hidden="true" /></button>
          {canCreate && <button type="button" className={primaryClass} disabled={open || saving} onClick={() => setOpen(true)}><Plus size={16} aria-hidden="true" />{t('currencyEditor.add')}</button>}
        </div>
      </header>
      <section className="mb-panel flex flex-wrap items-center justify-between gap-2 rounded-app-md border border-line bg-surface px-4 py-3">
        <div className="flex items-center gap-3"><span className="text-sm text-content-secondary">{t('currencyEditor.defaultCurrency')}</span><bdi className="font-semibold text-content">{defaultCode ?? '—'}</bdi></div>
        {defaultCode === null ? <button type="button" className="text-xs text-content-secondary underline" onClick={() => void settings.reload()}>{t('currencyEditor.unavailable')} {t('actions.retry')}</button>
          : snapshot && !snapshot.activeCurrencies.includes(defaultCode) ? <span className="text-xs text-danger">{t('currencyEditor.inactive')}</span> : null}
      </section>
      {open && canCreate && (
        <form onSubmit={submit} className="mb-panel space-y-3 rounded-app-md border border-line bg-surface p-4" aria-busy={saving}>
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
        {currencies.error && <div role="alert" className="flex items-center justify-between gap-2 border-b border-line p-3"><p className="text-sm text-danger">{t(currencies.error)}</p><button type="button" className={buttonClass} onClick={refresh}>{t('actions.retry')}</button></div>}
        <div className="overflow-x-auto">
          <table className="text-start w-full min-w-[560px] text-[13px]">
            <caption className="sr-only">{t('sections.currencies')}</caption>
            <thead className="border-b border-line bg-surface-secondary text-xs text-content-secondary"><tr>{[t('fields.currencyCode'), t('fields.currencyName'), t('fields.currencySymbol'), t('currencyEditor.example'), t('fields.status')].map((heading) => <th key={heading} scope="col" className="font-semibold text-xs px-3 py-2 text-start font-medium">{heading}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{currencies.items.map((row) => (
              <tr key={row.code} className="hover:bg-surface-secondary">
                <td className="px-3 py-2"><bdi className="font-semibold text-content">{row.code}</bdi></td>
                <td className="px-3 py-2"><div className="flex items-center gap-2 text-content">{currencyDisplayName(row, language)}{(row.code === 'AFN' || row.code === 'USD') && <span title={t('currencyEditor.standard')} aria-label={t('currencyEditor.standard')}><ShieldCheck size={15} className="text-content-secondary" aria-hidden="true" /></span>}</div><span className="text-xs text-content-secondary">{row.code === defaultCode ? t('currencyEditor.defaultCurrency') : row.isCustom ? t('currencyEditor.custom') : row.name}</span></td>
                <td className="px-3 py-2 text-content"><bdi>{row.symbol ?? '—'}</bdi></td>
                <td className="px-3 py-2 text-content"><bdi className="tabular-nums">{formatExactMoney((100n * 10n ** BigInt(row.minorUnits)).toString(), row.minorUnits, row.minorUnits) ?? '—'}</bdi><div className="text-xs text-content-secondary">{t('currencyEditor.precision')}: {row.minorUnits}</div></td>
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
