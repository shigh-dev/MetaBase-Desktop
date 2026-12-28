import { formatDisplayScaled } from '../../../lib/number-format'
// src/renderer/src/features/pricing/components/ProductPriceListDetailPanel.tsx

import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'

import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Tag
} from 'lucide-react'

import { useTranslation } from 'react-i18next'

import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'

import { PRICE_LIST_ITEM_STATUSES } from '../../../../../shared/contracts/pricing'

import type {
  PriceListRecord,
  PriceListItemRecord,
  PriceListItemStatus
} from '../../../../../shared/contracts/pricing'

import ProductCenterActions from '../../products/components/ProductCenterActions'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { useSettings } from '../../settings/SettingsProvider'

import { hasNavigationPermission } from '../../../app/navigation/registry'

import { ensurePricingTranslations } from '../routes'
import { PRICING_UI_PERMISSIONS } from '../ui-policy'

import {
  isExpectedPriceList,
  priceListErrorKey,
  priceListsApi,
  usePriceListMutation
} from '../hooks/usePriceLists'

import {
  isExpectedPriceItem,
  priceItemsApi,
  
  usePriceItems
} from '../hooks/usePriceItems'

import PriceListItemForm from '../components/PriceListItemForm'

ensurePricingTranslations()

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const inputClass =
  'min-h-10 w-full rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const primaryButton =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-md bg-brand px-4 text-sm font-semibold text-on-brand hover:opacity-90 focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const secondaryButton =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-md border border-line px-3 text-xs font-semibold text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const iconButton =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-app-sm border border-line text-content-secondary hover:bg-surface-secondary hover:text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40'

type Editor =
  | { readonly mode: 'new' }
  | {
      readonly mode: 'edit'
      readonly row: PriceListItemRecord
    }
  | null

interface ListSnapshot {
  readonly key: string
  readonly list: PriceListRecord | null
  readonly pending: boolean
  readonly error: string | null
}

function nextStatuses(status: PriceListItemStatus): readonly PriceListItemStatus[] {
  switch (status) {
    case 'DRAFT':
      return ['ACTIVE', 'ARCHIVED']

    case 'ACTIVE':
      return ['SUSPENDED', 'SUPERSEDED']

    case 'SUSPENDED':
      return ['ACTIVE', 'SUPERSEDED', 'ARCHIVED']

    case 'SUPERSEDED':
      return ['ARCHIVED']

    case 'ARCHIVED':
      return []
  }
}

const statusColors: Record<PriceListItemStatus, string> = {
  ACTIVE: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',

  DRAFT: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',

  SUSPENDED: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',

  SUPERSEDED: 'bg-surface-secondary text-content-secondary',

  ARCHIVED: 'bg-surface-secondary text-content-muted'
}

function ItemEditorDialog({
  editor,
  priceList,
  identityKey,
  canManage,
  onSaved,
  onCancel
}: {
  editor: Exclude<Editor, null>
  priceList: PriceListRecord
  identityKey: string
  canManage: boolean
  onSaved: (row: PriceListItemRecord) => void
  onCancel: () => void
}): React.JSX.Element {
  const { t } = useTranslation('pricing')

  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current

    if (!dialog) return

    if (!dialog.open) {
      dialog.showModal()
    }

    return () => {
      if (dialog.open) {
        dialog.close()
      }
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="price-item-editor-title"
      onCancel={(event) => event.preventDefault()}
      className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%_-_2rem)] max-w-2xl overflow-y-auto rounded-app-lg border border-line bg-surface p-0 text-content shadow-2xl backdrop:bg-black/40"
    >
      <header className="flex items-center gap-3 border-b border-line px-4 py-2 sm:px-4">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-app-md bg-brand-soft text-brand">
          <Tag size={22} aria-hidden="true" />
        </div>

        <div className="min-w-0">
          <h2 id="price-item-editor-title" className="text-lg font-semibold text-content">
            {t(editor.mode === 'new' ? 'actions.addItem' : 'actions.edit')}
          </h2>

          <p className="mt-1 break-words text-xs text-content-secondary">
            {priceList.name}
            {' · '}
            <bdi>{priceList.currencyCode}</bdi>
          </p>
        </div>
      </header>

      <div className="p-4 sm:p-4">
        <PriceListItemForm
          key={
            editor.mode === 'new'
              ? `${identityKey}:${priceList.id}:new`
              : `${identityKey}:${editor.row.id}:${editor.row.version}`
          }
          priceList={priceList}
          identityKey={identityKey}
          initial={editor.mode === 'edit' ? editor.row : null}
          canManage={canManage}
          onSaved={onSaved}
          onCancel={onCancel}
        />
      </div>
    </dialog>
  )
}

function ItemsContent({
  identityKey,
  workspace,
  priceList,
  parentRefreshing,
  parentError,
  reloadList
}: {
  identityKey: string
  workspace: WorkspaceContextResult
  priceList: PriceListRecord
  parentRefreshing: boolean
  parentError: string | null
  reloadList: () => void
}): React.JSX.Element {
  const { t, i18n } = useTranslation('pricing')

  const navigate = useNavigate()
  const { snapshot } = useSettings()

  const configured =
    snapshot?.tenant.id === workspace.tenant.id && snapshot.userId === workspace.user.id
      ? snapshot.preferences.defaultPageSize
      : 25

  const pageSize = Number.isSafeInteger(configured) ? Math.max(1, Math.min(100, configured)) : 25

  const language = i18n.language.startsWith('en')
    ? 'en'
    : i18n.language.startsWith('ps')
      ? 'ps'
      : 'fa'

  const labels = {
    fa: {
      add: 'افزودن قیمت جنس',
      inactive: 'برای ثبت قیمت جدید، ابتدا لیست قیمت را فعال کنید.',
      price: 'قیمت',
      variant: 'نوع جنس',
      tier: 'حداقل مقدار',
      status: 'تغییر وضعیت',
      taxIncluded: 'شامل مالیات',
      future: 'دارای تاریخ شروع در آینده',
      expired: 'دوره اعتبار پایان یافته است',
      empty: 'هنوز هیچ قیمتی در این لیست ثبت نشده است.'
    },

    ps: {
      add: 'د جنس بیه زیاته کړئ',
      inactive: 'د نوې بیې لپاره لومړی د بیو لېست فعال کړئ.',
      price: 'بیه',
      variant: 'د جنس ډول',
      tier: 'لږ تر لږه مقدار',
      status: 'د حالت بدلون',
      taxIncluded: 'مالیه پکې شامله ده',
      future: 'د پیل نېټه په راتلونکي کې ده',
      expired: 'د اعتبار موده پای ته رسېدلې ده',
      empty: 'تر اوسه په دې لېست کې کومه بیه نه ده ثبت شوې.'
    },

    en: {
      add: 'Add product price',
      inactive: 'Activate this price list before adding a new price.',
      price: 'Price',
      variant: 'Variant',
      tier: 'Minimum quantity',
      status: 'Change status',
      taxIncluded: 'Tax included',
      future: 'Scheduled for a future date',
      expired: 'The validity period has ended',
      empty: 'No prices have been added to this list yet.'
    }
  }[language]

  const Previous = language === 'en' ? ChevronLeft : ChevronRight

  const Next = language === 'en' ? ChevronRight : ChevronLeft

  const Back = language === 'en' ? ArrowLeft : ArrowRight

  const canManage = hasNavigationPermission(workspace, {
    code: PRICING_UI_PERMISSIONS.ITEMS_MANAGE,
    scope: 'TENANT'
  })

  const canWrite =
    canManage && !priceList.isSystemProtected && !['ARCHIVED', 'EXPIRED'].includes(priceList.status)

  const [editor, setEditor] = useState<Editor>(null)

  const [notice, setNotice] = useState<string | null>(null)

  const state = usePriceItems(
    `${identityKey}:${priceList.id}`,
    {
      priceListId: priceList.id,
      page: 1,
      pageSize,
      status: 'ALL'
    },
    workspace.tenant.id
  )

  const mutation = usePriceListMutation()

  const mounted = useRef(false)
  const statusLock = useRef(false)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    state.setQuery((current) =>
      current.pageSize === pageSize
        ? current
        : {
            ...current,
            page: 1,
            pageSize
          }
    )
  }, [pageSize, state.setQuery])

  useEffect(() => {
    if (
      !canWrite ||
      state.error === 'errors.accessDenied' ||
      parentError === 'errors.accessDenied'
    ) {
      setEditor(null)
    }
  }, [canWrite, state.error, parentError])

  const busy = editor !== null || mutation.saving

  const blocked =
    busy ||
    state.loading ||
    state.refreshing ||
    parentRefreshing ||
    Boolean(state.error) ||
    Boolean(parentError)

  const canAdd = canWrite && priceList.status === 'ACTIVE' && !blocked

  const pages = Math.max(1, Math.ceil(state.total / state.query.pageSize))

  const from =
    state.total === 0 ? 0 : Math.min(state.total, (state.query.page - 1) * state.query.pageSize + 1)

  const to = Math.min(state.total, state.query.page * state.query.pageSize)

  function refresh(): void {
    if (busy) return

    mutation.clearError()
    state.refresh()
    reloadList()
  }

  function editable(row: PriceListItemRecord): boolean {
    return (
      canWrite &&
      row.tenantId === workspace.tenant.id &&
      row.priceListId === priceList.id &&
      !['ARCHIVED', 'SUPERSEDED'].includes(row.status) &&
      (row.status !== 'ACTIVE' || priceList.status === 'ACTIVE')
    )
  }

  function openNew(): void {
    if (!canAdd) return

    mutation.clearError()
    setNotice(null)
    setEditor({ mode: 'new' })
  }

  function openEdit(row: PriceListItemRecord): void {
    if (blocked || !editable(row)) return

    mutation.clearError()
    setNotice(null)

    setEditor({
      mode: 'edit',
      row
    })
  }

  function handleSaved(row: PriceListItemRecord): void {
    if (!mounted.current || !isExpectedPriceItem(row, workspace.tenant.id, priceList.id)) return

    setNotice(editor?.mode === 'new' ? 'messages.created' : 'messages.saved')

    setEditor(null)

    state.refresh()
    reloadList()
  }

  async function changeStatus(
    row: PriceListItemRecord,
    status: PriceListItemStatus
  ): Promise<void> {
    if (
      !canWrite ||
      blocked ||
      statusLock.current ||
      row.tenantId !== workspace.tenant.id ||
      row.priceListId !== priceList.id ||
      !nextStatuses(row.status).includes(status) ||
      (status === 'ACTIVE' && priceList.status !== 'ACTIVE')
    )
      return

    if (
      !window.confirm(
        `${row.productName}\n${t(`statuses.${status}`)}\n${t('messages.confirmation')}`
      )
    )
      return

    statusLock.current = true
    setNotice(null)

    try {
      await mutation.execute(async () => {
        const result = await priceItemsApi.changeStatus({
          priceListId: priceList.id,
          priceListItemId: row.id,
          version: row.version,
          status,
          reason: 'MANUAL',
          reasonDetail: null
        })

        if (
          !isExpectedPriceItem(result, workspace.tenant.id, priceList.id) ||
          result.id !== row.id ||
          result.status !== status ||
          result.version !== row.version + 1
        ) {
          throw new Error('INVALID_REQUEST')
        }

        return result
      })

      if (!mounted.current) return

      setNotice('messages.statusChanged')
      state.refresh()
      reloadList()
    } catch {
      if (mounted.current) {
        state.refresh()
        reloadList()
      }
    } finally {
      statusLock.current = false
    }
  }

  function date(value: string): string {
    const parsed = new Date(value)

    if (!Number.isFinite(parsed.getTime())) {
      return '—'
    }

    try {
      return new Intl.DateTimeFormat(
        language === 'fa' ? 'fa-AF' : language === 'ps' ? 'ps-AF' : 'en-US',
        { dateStyle: 'medium' }
      ).format(parsed)
    } catch {
      return parsed.toISOString().slice(0, 10)
    }
  }

  const visibleError = mutation.error ?? parentError ?? state.error

  const now = Date.now()

  return (
    <div className="space-y-3">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-app-lg bg-brand-soft text-brand">
            <Tag size={24} aria-hidden="true" />
          </div>

          <div className="min-w-0">
            <h1 className="break-words text-xl font-semibold tracking-tight text-content">
              {priceList.name}
            </h1>

            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-content-secondary">
              <bdi className="font-medium">{priceList.code}</bdi>

              <span>·</span>

              <bdi className="rounded-md bg-surface-secondary px-2 py-1 font-semibold text-content">
                {priceList.currencyCode}
              </bdi>

              <span>{priceList.customTypeName || t(`types.${priceList.type}`)}</span>

              <span
                className={`rounded-full px-2.5 py-1 font-medium ${
                  priceList.status === 'ACTIVE'
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'bg-surface-secondary text-content-secondary'
                }`}
              >
                {t(`statuses.${priceList.status}`)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => navigate('/products/price-lists')}
            className={secondaryButton}
          >
            <Back size={17} aria-hidden="true" />
            {t('actions.back')}
          </button>

          <button
            type="button"
            disabled={busy || state.loading || state.refreshing || parentRefreshing}
            onClick={refresh}
            className={secondaryButton}
          >
            <RefreshCw
              size={16}
              className={state.refreshing || parentRefreshing ? 'animate-spin' : ''}
              aria-hidden="true"
            />

            {t('actions.refresh')}
          </button>

          {canWrite && (
            <button type="button" disabled={!canAdd} onClick={openNew} className={primaryButton}>
              <Plus size={18} aria-hidden="true" />
              {labels.add}
            </button>
          )}
        </div>
      </header>

      <div className="min-h-5 text-xs" aria-live="polite">
        {visibleError ? (
          <p role="alert" className="text-danger">
            {t(visibleError)}
          </p>
        ) : notice ? (
          <p className="font-medium text-emerald-600 dark:text-emerald-300">{t(notice)}</p>
        ) : null}
      </div>

      {priceList.status !== 'ACTIVE' && (
        <p className="rounded-app-md border border-line bg-surface p-3 text-sm leading-6 text-content-secondary">
          {labels.inactive}
        </p>
      )}

      <section className="mb-panel flex flex-wrap items-center justify-between gap-3 rounded-app-md border border-line bg-surface p-4">
        <div>
          <p className="text-xs text-content-secondary">{t('fields.itemCount')}</p>

          <p className="mt-1 text-2xl font-bold tabular-nums text-content">
            {priceList.itemCount.toLocaleString(i18n.language)}
          </p>
        </div>

        <label className="block w-full max-w-60">
          <span className="mb-2 block text-xs font-semibold text-content-secondary">
            {t('fields.status')}
          </span>

          <select
            className={inputClass}
            value={state.query.status ?? 'ALL'}
            disabled={busy}
            onChange={(event) => {
              setNotice(null)
              mutation.clearError()

              state.setQuery((current) => ({
                ...current,
                page: 1,
                status: event.target.value as PriceListItemStatus | 'ALL'
              }))
            }}
          >
            <option value="ALL">{t('statuses.ALL')}</option>

            {PRICE_LIST_ITEM_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`statuses.${status}`)}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section
        aria-busy={state.loading || state.refreshing || mutation.saving || parentRefreshing}
        className="mb-panel overflow-hidden rounded-app-lg border border-line bg-surface"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold text-content">{t('sections.items')}</h2>

          <span className="text-xs tabular-nums text-content-secondary">
            {state.total.toLocaleString(i18n.language)}
          </span>
        </div>

        {(state.error || parentError) && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3"
          >
            <p className="text-xs text-danger">
              {t(parentError ?? state.error ?? 'errors.unknown')}
            </p>

            <button
              type="button"
              disabled={busy || state.refreshing || parentRefreshing}
              onClick={refresh}
              className={secondaryButton}
            >
              {t('actions.retry')}
            </button>
          </div>
        )}

        <div className="mb-pro-table-scroll ">
          <table className="mb-pro-table text-start w-full min-w-[680px]" data-density="compact">
            <caption className="sr-only">{t('sections.items')}</caption>

            <thead className="border-b border-line bg-surface-secondary text-xs text-content-secondary">
              <tr>
                {[
                  t('fields.product'),
                  t('fields.unit'),
                  labels.price,
                  t('fields.status'),
                  t('table.actions')
                ].map((label) => (
                  <th
                    key={label}
                    scope="col"
                    className="text-xs whitespace-nowrap px-3 py-2 text-start font-semibold"
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-line">
              {state.items.map((row) => {
                const availableStatuses = nextStatuses(row.status).filter(
                  (status) => status !== 'ACTIVE' || priceList.status === 'ACTIVE'
                )

                const future = Date.parse(row.effectiveFrom) > now

                const expired = row.effectiveUntil !== null && Date.parse(row.effectiveUntil) <= now

                return (
                  <tr key={row.id} className="hover:bg-surface-secondary/50">
                    <td className="min-w-48 px-3 py-1.5 align-middle">
                      <div className="flex items-start gap-3">
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-app-md bg-brand-soft text-brand">
                          <Package size={16} aria-hidden="true" />
                        </div>

                        <div className="min-w-0 space-y-1">
                          {editable(row) ? (
                            <button
                              type="button"
                              disabled={blocked}
                              onClick={() => openEdit(row)}
                              className="break-words text-start font-semibold text-content hover:text-brand focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-default"
                            >
                              {row.productName}
                            </button>
                          ) : (
                            <span className="block break-words font-semibold text-content">
                              {row.productName}
                            </span>
                          )}

                          <bdi className="block text-xs text-content-secondary">
                            {row.productCode}
                          </bdi>

                          {row.variantName && (
                            <p className="break-words text-xs text-content-secondary">
                              {labels.variant}: {row.variantName}
                            </p>
                          )}

                          {BigInt(row.minimumQuantityScaled) > 0n && (
                            <p className="text-xs text-content-secondary">
                              {labels.tier}:{' '}
                              <bdi>
                                {formatDisplayScaled(row.minimumQuantityScaled, row.quantityScale)}
                              </bdi>
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-1.5 align-middle text-sm text-content-secondary">
                      {row.unitName}
                    </td>

                    <td data-numeric="true" className="mb-pro-number px-3 py-1.5 align-middle">
                      <bdi className="whitespace-nowrap text-sm font-semibold mb-pro-number text-content">
                        {formatDisplayScaled(row.unitPriceScaled, row.unitPriceScale)}{' '}
                        <span className="text-xs font-medium text-content-secondary">
                          {row.currencyCode}
                        </span>
                      </bdi>

                      {row.taxIncluded && (
                        <p className="mt-1 text-xs text-content-secondary">{labels.taxIncluded}</p>
                      )}
                    </td>

                    <td className="px-3 py-1.5 align-middle">
                      <span
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${statusColors[row.status]}`}
                      >
                        <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />

                        {t(`statuses.${row.status}`)}
                      </span>

                      {row.status === 'ACTIVE' && future && (
                        <p className="mt-2 max-w-40 text-xs text-content-secondary">
                          {labels.future}
                          {' · '}
                          {date(row.effectiveFrom)}
                        </p>
                      )}

                      {row.status === 'ACTIVE' && expired && (
                        <p className="mt-2 max-w-40 text-xs text-danger">{labels.expired}</p>
                      )}
                    </td>

                    <td className="px-3 py-1.5 align-middle">
                      <div className="flex flex-wrap items-center gap-2">
                        {editable(row) && (
                          <button
                            type="button"
                            disabled={blocked}
                            onClick={() => openEdit(row)}
                            className={iconButton}
                            title={t('actions.edit')}
                            aria-label={`${t('actions.edit')}: ${row.productName}`}
                          >
                            <Pencil size={16} aria-hidden="true" />
                          </button>
                        )}

                        {canWrite && availableStatuses.length > 0 && (
                          <select
                            value=""
                            disabled={blocked}
                            aria-label={`${labels.status}: ${row.productName}`}
                            className="min-h-9 max-w-40 rounded-app-sm border border-line bg-surface px-2 text-xs text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40"
                            onChange={(event) => {
                              const status = event.target.value as PriceListItemStatus

                              if (availableStatuses.includes(status)) {
                                void changeStatus(row, status)
                              }
                            }}
                          >
                            <option value="">{labels.status}</option>

                            {availableStatuses.map((status) => (
                              <option key={status} value={status}>
                                {t(`statuses.${status}`)}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {state.loading && state.items.length === 0 && (
          <div
            role="status"
            className="flex min-h-40 items-center justify-center gap-3 text-sm text-content-secondary"
          >
            <span className="size-5 rounded-full border-2 border-line border-t-brand" />

            {t('table.loading')}
          </div>
        )}

        {!state.loading && !state.error && state.items.length === 0 && (
          <div className="flex min-h-48 flex-col items-center justify-center gap-3 px-4 py-6 text-center">
            <Package size={30} className="text-content-muted" aria-hidden="true" />

            <p className="text-sm text-content-secondary">
              {state.query.status === 'ALL' ? labels.empty : t('table.empty')}
            </p>

            {canAdd && state.query.status === 'ALL' && (
              <button type="button" onClick={openNew} className={secondaryButton}>
                <Plus size={16} aria-hidden="true" />
                {labels.add}
              </button>
            )}
          </div>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
          <span className="text-xs text-content-secondary">
            {t('table.showing', {
              from,
              to,
              total: state.total
            })}
          </span>

          <nav
            aria-label={t('table.pageOf', {
              page: state.query.page,
              pages
            })}
            className="rounded-app-lg border border-line bg-surface p-1.5 flex items-center gap-2"
          >
            <button
              type="button"
              disabled={blocked || state.query.page <= 1}
              onClick={() =>
                state.setQuery((current) => ({
                  ...current,
                  page: Math.max(1, current.page - 1)
                }))
              }
              aria-label={t('table.previous')}
              className={iconButton}
            >
              <Previous size={17} aria-hidden="true" />
            </button>

            <span className="min-w-16 text-center text-xs tabular-nums text-content-secondary">
              {state.query.page} / {pages}
            </span>

            <button
              type="button"
              disabled={blocked || state.query.page >= pages}
              onClick={() =>
                state.setQuery((current) => ({
                  ...current,
                  page: current.page + 1
                }))
              }
              aria-label={t('table.next')}
              className={iconButton}
            >
              <Next size={17} aria-hidden="true" />
            </button>
          </nav>
        </footer>
      </section>

      {editor && canWrite && (
        <ItemEditorDialog
          editor={editor}
          priceList={priceList}
          identityKey={identityKey}
          canManage={canWrite && !parentRefreshing && !parentError && !state.error}
          onSaved={handleSaved}
          onCancel={() => setEditor(null)}
        />
      )}
    </div>
  )
}

function PriceListDetailContent({
  identityKey,
  workspace
}: {
  identityKey: string
  workspace: WorkspaceContextResult
}): React.JSX.Element {
  const { t } = useTranslation('pricing')
  const navigate = useNavigate()

  const { priceListId } = useParams<{ priceListId?: string }>()

  const [snapshot, setSnapshot] = useState<ListSnapshot | null>(null)

  const [revision, setRevision] = useState(0)

  const key = JSON.stringify([identityKey, workspace.tenant.id, priceListId ?? null])

  const keyRef = useRef(key)
  keyRef.current = key

  const generation = useRef(0)
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const refresh = useCallback((): void => {
    generation.current += 1

    setSnapshot((previous) =>
      previous?.key === keyRef.current
        ? {
            ...previous,
            pending: true,
            error: null
          }
        : previous
    )

    if (refreshTimer.current !== null) clearTimeout(refreshTimer.current)
    refreshTimer.current = setTimeout(() => { refreshTimer.current = null; setRevision(value => value + 1) }, 80)
  }, [])

  useEffect(() => {
    const unsubscribe = window.api.businessEvents.subscribe(({ topics }) => {
      if (topics.some(topic => ['*', 'auth', 'permissions', 'license'].includes(topic))) {
        if (refreshTimer.current !== null) clearTimeout(refreshTimer.current)
        refreshTimer.current = null
        generation.current += 1
        setSnapshot(null)
        setRevision(value => value + 1)
      } else if (topics.includes('pricing')) refresh()
    })
    return () => { unsubscribe(); if (refreshTimer.current !== null) clearTimeout(refreshTimer.current); refreshTimer.current = null }
  }, [identityKey, refresh])

  useEffect(() => {
    let cancelled = false

    const requestGeneration = ++generation.current

    const current = (): boolean =>
      !cancelled && generation.current === requestGeneration && keyRef.current === key

    if (!priceListId || !UUID.test(priceListId)) {
      setSnapshot({
        key,
        list: null,
        pending: false,
        error: 'errors.notFound'
      })

      return
    }

    setSnapshot((previous) =>
      previous?.key === key && previous.list
        ? {
            ...previous,
            pending: true,
            error: null
          }
        : {
            key,
            list: null,
            pending: true,
            error: null
          }
    )

    void priceListsApi
      .get({ priceListId })
      .then((result) => {
        if (!current()) return

        if (result === null) {
          setSnapshot({
            key,
            list: null,
            pending: false,
            error: 'errors.notFound'
          })

          return
        }

        if (!isExpectedPriceList(result, workspace.tenant.id) || result.id !== priceListId) {
          throw new Error('INVALID_REQUEST')
        }

        setSnapshot({
          key,
          list: result,
          pending: false,
          error: null
        })
      })
      .catch((caught: unknown) => {
        if (!current()) return

        const error = priceListErrorKey(caught)

        const clear = ['errors.accessDenied', 'errors.notFound', 'errors.invalidRequest'].includes(
          error
        )

        setSnapshot((previous) => ({
          key,
          list: !clear && previous?.key === key ? previous.list : null,
          pending: false,
          error
        }))
      })

    return () => {
      cancelled = true
    }
  }, [key, priceListId, workspace.tenant.id, revision])

  const current = snapshot?.key === key ? snapshot : null

  if (current === null || (current.pending && current.list === null)) {
    return (
      <div
        role="status"
        className="flex min-h-48 items-center justify-center gap-3 rounded-app-md border border-line bg-surface p-4 text-sm text-content-secondary"
      >
        <span className="size-5 rounded-full border-2 border-line border-t-brand" />

        {t('table.loading')}
      </div>
    )
  }

  if (!current.list) {
    return (
      <section className="mb-panel mb-pro-surface space-y-2.5 rounded-app-md border border-line bg-surface p-4">
        <p role="alert" className="text-sm text-danger">
          {t(current.error ?? 'errors.notFound')}
        </p>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={refresh} className={secondaryButton}>
            <RefreshCw size={15} aria-hidden="true" />
            {t('actions.retry')}
          </button>

          <button
            type="button"
            onClick={() => navigate('/products/price-lists')}
            className={secondaryButton}
          >
            {t('actions.back')}
          </button>
        </div>
      </section>
    )
  }

  return (
    <ItemsContent
      key={`${identityKey}:${current.list.id}`}
      identityKey={identityKey}
      workspace={workspace}
      priceList={current.list}
      parentRefreshing={current.pending}
      parentError={current.error}
      reloadList={refresh}
    />
  )
}

export default function PriceListDetailsPage(): React.JSX.Element {
  return (
    <WorkspaceLayout
      requiredPermission={{
        code: PRICING_UI_PERMISSIONS.VIEW,
        scope: 'TENANT'
      }}
    >
      {({ auth, workspace }) => {
        const identityKey = `${auth.identity.tenantId}:${auth.identity.userId}:${workspace.device.id}:${JSON.stringify([workspace.activeBranchId, workspace.permissions, workspace.moduleAccess])}`

        return (
          <div className="space-y-3"><ProductCenterActions workspace={workspace}/><PriceListDetailContent
            key={identityKey}
            identityKey={identityKey}
            workspace={workspace}
          /></div>
        )
      }}
    </WorkspaceLayout>
  )
}
