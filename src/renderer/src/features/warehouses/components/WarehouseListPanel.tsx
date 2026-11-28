// src/renderer/src/features/warehouses/components/WarehouseListPanel.tsx
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'

import { Plus, RefreshCw, Warehouse as WarehouseIcon } from 'lucide-react'

import { useTranslation } from 'react-i18next'

import { WAREHOUSE_STATUSES } from '../../../../../shared/contracts/warehouses'

import type {
  WarehouseListRequest,
  WarehouseRecord,
  WarehouseStatus
} from '../../../../../shared/contracts/warehouses'

import { useWarehouses } from '../hooks/useWarehouseCore'
import { warehousePanelText } from '../navigation'

export interface WarehouseBranchScope {
  readonly legalEntityId: string
  readonly branchId: string
}

export interface WarehouseListPanelProps {
  readonly identityKey: string
  readonly scope: WarehouseBranchScope | null
  readonly pageSize?: number
  readonly revision?: number
  readonly selectedId?: string | null
  readonly canManage: boolean
  readonly canManageStatus: boolean
  readonly interactionLocked?: boolean
  readonly children?: ReactNode

  readonly onSelect: (warehouse: WarehouseRecord) => void

  readonly onRefresh?: () => void
  readonly onCreate?: () => void

  readonly onEdit?: (warehouse: WarehouseRecord) => void

  readonly onChangeStatus?: (warehouse: WarehouseRecord) => void
}

const control =
  'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const button =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

function Content({
  identityKey,
  scope,
  pageSize = 25,
  revision = 0,
  selectedId,
  canManage,
  canManageStatus,
  interactionLocked = false,
  children,
  onSelect,
  onRefresh,
  onCreate,
  onEdit,
  onChangeStatus
}: WarehouseListPanelProps): React.JSX.Element {
  const { t, i18n } = useTranslation('warehouses')

  const text = warehousePanelText(i18n.language)

  const size = Number.isSafeInteger(pageSize) ? Math.max(1, Math.min(100, pageSize)) : 25

  const [draft, setDraft] = useState('')

  const [search, setSearch] = useState('')

  const [status, setStatus] = useState<WarehouseStatus | 'ALL'>('ACTIVE')

  const [page, setPage] = useState(1)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const term = draft.trim()

      if (term !== search) {
        setSearch(term)
        setPage(1)
      }
    }, 250)

    return () => window.clearTimeout(timer)
  }, [draft, search])

  const query: WarehouseListRequest | null = scope
    ? {
        ...scope,
        page,
        pageSize: size,
        search,
        status
      }
    : null

  const data = useWarehouses(identityKey, query, revision)

  const pages = Math.max(1, Math.ceil(data.total / size))

  useEffect(() => {
    if (!data.loading && !data.error && page > pages) {
      setPage(pages)
    }
  }, [data.loading, data.error, page, pages])

  const pending = data.loading || draft.trim() !== search

  const blocked = pending || !!data.error || interactionLocked

  return (
    <section
      className="space-y-4 rounded-2xl border border-line bg-surface p-4 sm:p-5"
      aria-label={t('sections.warehouses')}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <WarehouseIcon size={20} className="text-brand" aria-hidden="true" />

          {t('sections.warehouses')}
        </h2>

        {canManage && onCreate && scope && (
          <button
            type="button"
            disabled={interactionLocked || pending}
            onClick={onCreate}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Plus size={17} aria-hidden="true" />

            {t('actions.newWarehouse')}
          </button>
        )}
      </header>

      {children}

      <div className="grid items-end gap-3 sm:grid-cols-[1fr_180px_auto]">
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-content-secondary">
            {t('actions.search')}
          </span>

          <input
            className={control}
            type="search"
            maxLength={120}
            disabled={interactionLocked || !scope}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t('placeholders.searchWarehouses')}
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-semibold text-content-secondary">{t('fields.status')}</span>

          <select
            className={control}
            value={status}
            disabled={interactionLocked || !scope}
            onChange={(event) => {
              const value = event.target.value

              if (value === 'ALL') {
                setStatus('ALL')
                setPage(1)
                return
              }

              const found = WAREHOUSE_STATUSES.find((item) => item === value)

              if (found) {
                setStatus(found)
                setPage(1)
              }
            }}
          >
            <option value="ALL">{t('statuses.ALL')}</option>

            {WAREHOUSE_STATUSES.map((value) => (
              <option key={value} value={value}>
                {t(`statuses.${value}`)}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={() => {
            data.refresh()
            onRefresh?.()
          }}
          disabled={!scope || pending || interactionLocked}
          className={button}
        >
          <RefreshCw size={16} aria-hidden="true" />

          {t('actions.refresh')}
        </button>
      </div>

      {!scope ? (
        <p role="status" className="p-5 text-center text-content-secondary">
          {t('messages.selectBranch')}
        </p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-line" aria-busy={pending}>
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-surface-secondary text-content-secondary">
                <tr>
                  <th scope="col" className="p-3 text-start">
                    {t('fields.name')}
                  </th>

                  <th scope="col" className="p-3 text-start">
                    {t('fields.code')}
                  </th>

                  <th scope="col" className="p-3 text-start">
                    {t('fields.status')}
                  </th>

                  <th scope="col" className="p-3 text-start">
                    {t('table.actions')}
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-line">
                {data.items.map((row) => (
                  <tr key={row.id} className={selectedId === row.id ? 'bg-brand-soft/30' : ''}>
                    <td className="p-3">
                      <span className="font-semibold">{row.name}</span>

                      {row.isDefault && (
                        <p className="mt-1 text-xs text-brand">{t('fields.isDefault')}</p>
                      )}

                      {row.isSystemProtected && (
                        <p className="text-xs text-content-secondary">{text.protected}</p>
                      )}
                    </td>

                    <td className="p-3">
                      <bdi className="font-mono text-xs">{row.code}</bdi>
                    </td>

                    <td className="p-3">
                      <span
                        className={`inline-flex rounded-lg px-2 py-1 text-xs font-medium ${
                          row.status === 'ACTIVE'
                            ? 'bg-brand-soft text-brand'
                            : 'bg-surface-secondary text-content-secondary'
                        }`}
                      >
                        {t(`statuses.${row.status}`)}
                      </span>
                    </td>

                    <td className="p-3">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={button}
                          disabled={blocked}
                          aria-pressed={selectedId === row.id}
                          onClick={() => onSelect(row)}
                        >
                          {t('actions.view')}
                        </button>

                        {canManage &&
                          onEdit &&
                          !row.isSystemProtected &&
                          ['DRAFT', 'ACTIVE', 'PAUSED'].includes(row.status) && (
                            <button
                              type="button"
                              disabled={blocked}
                              className={button}
                              onClick={() => onEdit(row)}
                            >
                              {t('actions.edit')}
                            </button>
                          )}

                        {canManageStatus &&
                          onChangeStatus &&
                          !row.isSystemProtected &&
                          row.status !== 'ARCHIVED' && (
                            <button
                              type="button"
                              disabled={blocked}
                              className={button}
                              onClick={() => onChangeStatus(row)}
                            >
                              {t('actions.changeStatus')}
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}

                {!pending && !data.error && !data.items.length && (
                  <tr>
                    <td colSpan={4} className="p-8 text-center text-content-secondary">
                      {t('messages.emptyWarehouses')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="min-h-5 text-xs text-content-secondary" role="status">
            {pending && t('messages.loading')}
          </div>

          {data.error && (
            <p role="alert" className="text-sm text-danger">
              {t(data.error)}
            </p>
          )}

          <footer className="flex flex-wrap items-center justify-between gap-3 text-xs text-content-secondary">
            <span>
              {t('table.showing', {
                from: data.items.length ? (page - 1) * size + 1 : 0,

                to: data.items.length ? (page - 1) * size + data.items.length : 0,

                total: data.total
              })}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={blocked || page <= 1}
                onClick={() => setPage((n) => n - 1)}
                className={button}
              >
                {t('table.previous')}
              </button>

              <span>
                {t('table.pageOf', {
                  page,
                  pages
                })}
              </span>

              <button
                type="button"
                disabled={blocked || page >= pages}
                onClick={() => setPage((n) => n + 1)}
                className={button}
              >
                {t('table.next')}
              </button>
            </div>
          </footer>
        </>
      )}
    </section>
  )
}

export default function WarehouseListPanel(props: WarehouseListPanelProps): React.JSX.Element {
  return (
    <Content
      key={JSON.stringify([
        props.identityKey,
        props.scope?.legalEntityId,
        props.scope?.branchId,
        props.pageSize,
        props.canManage,
        props.canManageStatus
      ])}
      {...props}
    />
  )
}
