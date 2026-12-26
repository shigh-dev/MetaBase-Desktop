// src/renderer/src/features/workspace/dashboard/components/DashboardFilters.tsx
import { useId, useState } from 'react'
import { Building2, CalendarDays, Check, RefreshCw, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { UiButton, UiIconButton } from '@renderer/components/ui/UiButton'
import { DASHBOARD_PERIOD_PRESETS, isDashboardPeriodSelection } from '../../../../../../shared/contracts/dashboard/dashboard'
import type { DashboardPeriodPreset, DashboardPeriodSelection, DashboardResolvedPeriod } from '../../../../../../shared/contracts/dashboard/dashboard'
import { dashboardRangeLabel } from '../lib/dashboard-formatters'
import type { DashboardLanguage } from '../lib/dashboard-formatters'

const LABELS: Record<DashboardPeriodPreset | 'CUSTOM', string> = {
  TODAY: 'today', YESTERDAY: 'yesterday', LAST_7_DAYS: 'last7Days', THIS_WEEK: 'thisWeek', THIS_MONTH: 'thisMonth', THIS_YEAR: 'thisYear', CUSTOM: 'custom'
}

interface Props {
  readonly branchName: string
  readonly period: DashboardPeriodSelection
  readonly resolvedPeriod?: DashboardResolvedPeriod
  readonly language: DashboardLanguage
  readonly onChange: (period: DashboardPeriodSelection) => void
}

export default function DashboardFilters({ branchName, period, resolvedPeriod, language, onChange }: Props): React.JSX.Element {
  const { t } = useTranslation('dashboard')
  const formId = useId()
  const [draft, setDraft] = useState<{ from: string; to: string } | null>(null)
  const openEditor = (): void => {
    setDraft(period.kind === 'CUSTOM' ? { from: period.fromDate, to: period.toDate } : { from: resolvedPeriod?.fromDate ?? '', to: resolvedPeriod?.toDate ?? '' })
  }
  const candidate = { kind: 'CUSTOM' as const, fromDate: draft?.from ?? '', toDate: draft?.to ?? '' }
  const valid = draft !== null && isDashboardPeriodSelection(candidate)
  const inputClass = 'min-h-9 min-w-0 rounded-app-md border border-line bg-field px-2.5 text-sm text-content focus-visible:outline-2 focus-visible:outline-brand'
  const branch = branchName || t('filters.noBranches')

  return (
    <section className="mb-panel min-w-0 p-2.5 sm:px-3" aria-label={t('filters.title')}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <span className="inline-flex min-w-0 max-w-full items-center gap-2 text-sm font-medium text-content" title={t('filters.activeBranch')}>
          <Building2 size={17} className="shrink-0 text-brand" aria-hidden="true" />
          <span className="min-w-0 break-words" dir="auto">{branch}</span>
        </span>
        {resolvedPeriod && (
          <span className="min-w-0 text-xs text-content-muted" title={resolvedPeriod.timeZone}>
            <bdi>{dashboardRangeLabel(resolvedPeriod.fromDate, resolvedPeriod.toDate, language)}</bdi>
            <span className="sr-only"> · {resolvedPeriod.timeZone}</span>
          </span>
        )}
        <div className="ms-auto flex min-w-0 flex-wrap items-center gap-1.5">
          <label className="flex min-w-0 items-center gap-1.5">
            <CalendarDays size={16} className="shrink-0 text-content-muted" aria-hidden="true" />
            <span className="sr-only">{t('filters.period')}</span>
            <select className={inputClass} value={draft ? 'CUSTOM' : period.kind} onChange={event => {
              const value = event.target.value
              if (value === 'CUSTOM') { openEditor(); return }
              if (DASHBOARD_PERIOD_PRESETS.some(item => item === value)) {
                setDraft(null)
                onChange({ kind: value as DashboardPeriodPreset })
              }
            }}>
              {[...DASHBOARD_PERIOD_PRESETS, 'CUSTOM' as const].map(kind => <option key={kind} value={kind}>{t(`filters.${LABELS[kind]}`)}</option>)}
            </select>
          </label>
          {period.kind === 'CUSTOM' && !draft && <UiIconButton label={t('filters.editRange')} aria-expanded={false} aria-controls={formId} icon={<CalendarDays size={16} />} onClick={openEditor} />}
          {period.kind !== 'TODAY' && <UiIconButton label={t('filters.reset')} icon={<RefreshCw size={16} />} onClick={() => { setDraft(null); onChange({ kind: 'TODAY' }) }} />}
        </div>
      </div>
      <div id={formId} hidden={!draft}>
        {draft && (
          <form className="mt-2 flex min-w-0 flex-wrap items-end gap-2 border-t border-line pt-2.5" onSubmit={event => { event.preventDefault(); if (valid) { onChange(candidate); setDraft(null) } }}>
            <label className="grid min-w-0 gap-1 text-xs text-content-secondary">
              {t('filters.from')}
              <input type="date" required dir="ltr" value={draft.from} onChange={event => setDraft(previous => previous ? { ...previous, from: event.target.value } : previous)} className={inputClass} />
            </label>
            <label className="grid min-w-0 gap-1 text-xs text-content-secondary">
              {t('filters.to')}
              <input type="date" required dir="ltr" min={draft.from || undefined} value={draft.to} onChange={event => setDraft(previous => previous ? { ...previous, to: event.target.value } : previous)} className={inputClass} />
            </label>
            <UiButton type="submit" variant="primary" disabled={!valid} icon={<Check size={16} />}>{t('filters.apply')}</UiButton>
            <UiIconButton label={t('filters.cancel')} icon={<X size={16} />} onClick={() => setDraft(null)} />
            {!valid && (draft.from || draft.to) && <span role="status" className="basis-full text-xs text-danger">{t('filters.invalidRange')}</span>}
          </form>
        )}
      </div>
    </section>
  )
}
