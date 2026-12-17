// src/renderer/src/features/workspace/dashboard/components/DashboardFilters.tsx

import { useState } from 'react'
import { CalendarDays, Building2, SlidersHorizontal } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DASHBOARD_PERIOD_PRESETS, isDashboardPeriodSelection } from '../../../../../../shared/contracts/dashboard/dashboard'
import type { DashboardPeriodPreset, DashboardPeriodSelection } from '../../../../../../shared/contracts/dashboard/dashboard'

const LABELS: Record<DashboardPeriodPreset | 'CUSTOM', string> = {
  TODAY: 'today', YESTERDAY: 'yesterday', LAST_7_DAYS: 'last7Days', THIS_MONTH: 'thisMonth', THIS_YEAR: 'thisYear', CUSTOM: 'custom'
}

interface Props {
  readonly branchName: string
  readonly period: DashboardPeriodSelection
  readonly onChange: (period: DashboardPeriodSelection) => void
}

export default function DashboardFilters({ branchName, period, onChange }: Props): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const [customOpen, setCustomOpen] = useState(period.kind === 'CUSTOM')
  const [from, setFrom] = useState(period.kind === 'CUSTOM' ? period.fromDate : '')
  const [to, setTo] = useState(period.kind === 'CUSTOM' ? period.toDate : '')
  const candidate = { kind: 'CUSTOM' as const, fromDate: from, toDate: to }
  const valid = isDashboardPeriodSelection(candidate)
  const inputClass = 'min-h-9 min-w-0 rounded-lg border border-line bg-field px-3 text-sm text-content outline-none focus:border-brand'
  return (
    <section className="mb-panel rounded-app-lg border border-line bg-surface p-3 sm:p-4" aria-label={t('filters.title')}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-content-secondary"><SlidersHorizontal size={17} aria-hidden="true" />{t('filters.title')}</div>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <span className="flex min-h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-content-secondary" title={t('filters.activeBranch')}><Building2 size={16} aria-hidden="true" />{branchName}</span>
          <label className="flex items-center gap-2"><CalendarDays size={16} className="text-content-muted" aria-hidden="true" /><span className="sr-only">{t('filters.period')}</span>
            <select className={inputClass} value={customOpen ? 'CUSTOM' : period.kind} onChange={event => {
              const value = event.target.value
              if (value === 'CUSTOM') { setCustomOpen(true); return }
              if (DASHBOARD_PERIOD_PRESETS.some(item => item === value)) { setCustomOpen(false); onChange({ kind: value as DashboardPeriodPreset }) }
            }}>
              {[...DASHBOARD_PERIOD_PRESETS, 'CUSTOM' as const].map(kind => <option key={kind} value={kind}>{t(`filters.${LABELS[kind]}`)}</option>)}
            </select>
          </label>
        </div>
      </div>
      {customOpen && <form className="mt-3 flex flex-wrap items-end gap-3 border-t border-line pt-3" onSubmit={event => { event.preventDefault(); if (valid) onChange(candidate) }}>
        <label className="grid gap-1 text-xs text-content-secondary">{t('filters.from')}<input type="date" required value={from} onChange={event => setFrom(event.target.value)} className={inputClass} /></label>
        <label className="grid gap-1 text-xs text-content-secondary">{t('filters.to')}<input type="date" required min={from || undefined} value={to} onChange={event => setTo(event.target.value)} className={inputClass} /></label>
        <button type="submit" disabled={!valid} className="min-h-9 rounded-lg bg-brand px-4 text-sm font-medium text-on-brand disabled:opacity-50">{t('filters.apply')}</button>
        <button type="button" onClick={() => { setCustomOpen(false); setFrom(''); setTo(''); onChange({ kind: 'TODAY' }) }} className="min-h-9 rounded-lg border border-line px-4 text-sm text-content-secondary hover:bg-surface-secondary">{t('filters.reset')}</button>
        {!valid && (from || to) && <p className="basis-full text-xs text-danger">{t('filters.invalidRange')}</p>}
      </form>}
    </section>
  )
}
