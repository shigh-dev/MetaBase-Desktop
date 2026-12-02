// src/renderer/src/features/catalog/components/UnitManager.tsx

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Ruler } from 'lucide-react'

import { PRESET_UNITS, PRESET_UNIT_GROUPS } from '../../../../../shared/contracts/product-presets'
import type { PresetLanguage, PresetUnit } from '../../../../../shared/contracts/product-presets'

import CatalogTable from './CatalogTable'
import type { CatalogTableColumn } from './CatalogTable'

interface UnitManagerProps {
  identityKey: string
  pageSize: number
  canManage: boolean
}

const systems = ['METRIC', 'IMPERIAL', 'CUSTOM'] as const

const fieldClass =
  'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const labelClass =
  'mb-2 block text-xs font-semibold text-content-secondary'

function normalizeSearch(value: string): string {
  return value.normalize('NFKC').trim().toLocaleLowerCase('en-US')
}

export default function UnitManager({ pageSize }: UnitManagerProps): React.JSX.Element {
  const { t, i18n } = useTranslation('catalog')
  const language: PresetLanguage = i18n.language.startsWith('en')
    ? 'en'
    : i18n.language.startsWith('ps')
      ? 'ps'
      : 'fa'

  const [search, setSearch] = useState('')
  const [dimension, setDimension] = useState('')
  const [system, setSystem] = useState('')
  const [page, setPage] = useState(1)

  const normalizedSearch = normalizeSearch(search)
  const filtered = PRESET_UNITS.filter((unit) => (
    (!dimension || unit.dimension === dimension) &&
    (!system || unit.system === system) &&
    (!normalizedSearch || [
      unit.code,
      unit.symbol,
      unit.names.fa,
      unit.names.ps,
      unit.names.en
    ].some((value) => normalizeSearch(value).includes(normalizedSearch)))
  ))
  const limit = Number.isSafeInteger(pageSize) && pageSize > 0 ? pageSize : 25
  const currentPage = Math.min(Math.max(1, page), Math.max(1, Math.ceil(filtered.length / limit)))
  const items = filtered.slice((currentPage - 1) * limit, currentPage * limit)

  const resetFilters = (): void => {
    setSearch('')
    setDimension('')
    setSystem('')
    setPage(1)
  }

  const columns: CatalogTableColumn<PresetUnit>[] = [
    {
      key: 'name',
      title: t('name'),
      render: (unit) => (
        <div className="min-w-36">
          <p className="font-semibold">{unit.names[language]}</p>
          <p className="mt-1 text-xs text-content-muted" dir="ltr">{unit.symbol}</p>
        </div>
      )
    },
    {
      key: 'code',
      title: t('code'),
      render: (unit) => <code dir="ltr" className="text-xs">{unit.code}</code>
    },
    {
      key: 'dimension',
      title: t('dimension'),
      render: (unit) => t(unit.dimension.toLowerCase())
    },
    {
      key: 'system',
      title: t('unitSystem'),
      render: (unit) => t(unit.system.toLowerCase())
    },
    {
      key: 'status',
      title: t('status'),
      render: () => (
        <div className="space-y-1">
          <p className="text-xs">{t('active')}</p>
          <p className="text-[11px] text-content-muted">{t('readOnly')}</p>
        </div>
      )
    }
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Ruler size={21} aria-hidden="true" />
            {t('units')}
          </h2>
          <p className="mt-2 text-xs leading-6 text-content-secondary">
            {t('unitsDescription')}
          </p>
        </div>
      </div>

      <p className="text-xs leading-6 text-content-secondary">
        {t('globalUnitInfo')}
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-44 flex-1">
          <span className={labelClass}>{t('search')}</span>
          <input
            type="search"
            value={search}
            maxLength={100}
            placeholder={t('searchPlaceholder')}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
            className={fieldClass}
          />
        </label>

        <label className="min-w-36">
          <span className={labelClass}>{t('dimension')}</span>
          <select
            value={dimension}
            onChange={(event) => {
              setDimension(event.target.value)
              setPage(1)
            }}
            className={fieldClass}
          >
            <option value="">{t('allDimensions')}</option>
            {PRESET_UNIT_GROUPS.map((group) => (
              <option key={group} value={group}>{t(group.toLowerCase())}</option>
            ))}
          </select>
        </label>

        <label className="min-w-36">
          <span className={labelClass}>{t('unitSystem')}</span>
          <select
            value={system}
            onChange={(event) => {
              setSystem(event.target.value)
              setPage(1)
            }}
            className={fieldClass}
          >
            <option value="">{t('allSystems')}</option>
            {systems.map((value) => (
              <option key={value} value={value}>{t(value.toLowerCase())}</option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={resetFilters}
          disabled={!search && !dimension && !system}
          className="min-h-11 rounded-xl border border-line px-5 text-sm font-medium hover:bg-surface-secondary disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-brand"
        >
          {t('clearUnitFilters')}
        </button>
      </div>

      <p className="text-xs leading-6 text-content-secondary">
        {t('productUnitInfo')}
      </p>

      <CatalogTable
        title={t('units')}
        items={items}
        columns={columns}
        getRowId={(unit) => unit.code}
        loading={false}
        error={null}
        page={currentPage}
        pageSize={limit}
        total={filtered.length}
        onPageChange={setPage}
        onRetry={resetFilters}
        emptyDescription={t('standardUnitsEmptyDescription')}
      />
    </div>
  )
}
