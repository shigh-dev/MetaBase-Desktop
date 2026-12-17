// src/renderer/src/features/parties/components/PartySectionPanel.tsx

import {
  useEffect,
  useRef,
  useState
} from 'react'

import type { ReactNode } from 'react'

import {
  ChevronLeft,
  ChevronRight,
  ContactRound,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Save,
  X
} from 'lucide-react'

import { useTranslation } from 'react-i18next'

import type { PartyRecord } from '../../../../../shared/contracts/parties'
import { partiesErrorKey } from '../hooks/useParties'

export interface PartySectionProps {
  readonly party: PartyRecord
  readonly identityKey: string
  readonly canManage: boolean
  readonly canViewSensitive: boolean
  readonly canManageSensitive: boolean
}

interface SectionRecord {
  readonly id: string
  readonly partyId: string
  readonly tenantId: string
  readonly status: string
  readonly version: number
}

interface Snapshot<T> {
  key: string
  items: readonly T[]
  total: number
  pending: boolean
  loaded: boolean
  error: string | null
}

export const partyInputClass =
  'min-h-10 w-full min-w-0 rounded-app-sm border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

export const partyButtonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-sm border border-line px-3 text-xs font-semibold text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

export const partyPrimaryClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-sm bg-brand px-4 text-sm font-semibold text-on-brand hover:opacity-90 focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

export const partyFormClass =
  'space-y-3 rounded-app-sm border border-line bg-surface-secondary/40 p-3 sm:p-4'

export const partyRowClass =
  'flex flex-wrap items-center justify-between gap-3 rounded-app-sm border border-line bg-surface p-3'

export function canWritePartySection(
  props: PartySectionProps
): boolean {
  return props.canManage &&
    !props.party.isSystemProtected &&
    !['BLOCKED', 'MERGED', 'ARCHIVED'].includes(props.party.status) &&
    (
      (
        props.party.privacyLevel === 'TENANT' &&
        !props.party.isSensitive
      ) ||
      (
        props.canViewSensitive &&
        props.canManageSensitive
      )
    )
}

export function optionalPartyText(value: string): string | null {
  return value.trim() || null
}

export function partyChanges<T extends object>(
  before: T,
  after: T
): Partial<T> {
  const original = before as Record<string, unknown>

  return Object.fromEntries(
    Object.entries(after).filter(
      ([key, value]) => original[key] !== value
    )
  ) as Partial<T>
}

export function usePartySection<T extends SectionRecord>(
  props: PartySectionProps,
  method: string,
  paginated = true
) {
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('ALL')
  const [revision, setRevision] = useState(0)
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null)

  const [saving, setSaving] = useState(false)
  const [mutationError, setMutationError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const lock = useRef(false)
  const alive = useRef(false)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  const pageSize = 20

  const request = {
    partyId: props.party.id,
    status: paginated ? status : 'ALL',
    ...(paginated ? { page, pageSize } : {})
  }

  const requestKey = JSON.stringify(request)

  const key = JSON.stringify([
    props.identityKey,
    props.party.tenantId,
    props.party.id,
    props.canViewSensitive,
    props.party.privacyLevel,
    props.party.isSensitive,
    method,
    requestKey
  ])

  const currentKey = useRef(key)
  currentKey.current = key

  const scope = JSON.stringify([
    props.identityKey,
    props.party.tenantId,
    props.party.id,
    props.canViewSensitive,
    props.party.privacyLevel,
    props.party.isSensitive,
    method
  ])

  const scopeRef = useRef(scope)
  scopeRef.current = scope

  useEffect(() => {
    let cancelled = false

    setSnapshot((previous) => {
      if (previous?.key === key && previous.loaded) {
        return {
          ...previous,
          pending: true,
          error: null
        }
      }

      return {
        key,
        items: [],
        total: 0,
        pending: true,
        loaded: false,
        error: null
      }
    })

    const payload: unknown = JSON.parse(requestKey)

    void window.api.rpc.invoke<{
      items: readonly T[]
      total?: number
      page?: number
      pageSize?: number
    }>(method, payload)
      .then((result) => {
        if (cancelled || currentKey.current !== key) return

        if (
          !result ||
          !Array.isArray(result.items) ||
          result.items.length > (paginated ? pageSize : 2) ||
          !result.items.every((item) =>
            item &&
            item.partyId === props.party.id &&
            item.tenantId === props.party.tenantId &&
            typeof item.id === 'string' &&
            typeof item.status === 'string' &&
            Number.isSafeInteger(item.version) &&
            item.version > 0
          )
        ) {
          throw new Error('INVALID_REQUEST')
        }

        if (
          paginated &&
          (
            !Number.isSafeInteger(result.total) ||
            (result.total ?? -1) < 0 ||
            result.page !== page ||
            result.pageSize !== pageSize
          )
        ) {
          throw new Error('INVALID_REQUEST')
        }

        const total = paginated
          ? result.total as number
          : result.items.length

        setSnapshot({
          key,
          items: result.items,
          total,
          pending: false,
          loaded: true,
          error: null
        })

        if (paginated) {
          const lastPage = Math.max(1, Math.ceil(total / pageSize))

          if (page > lastPage) {
            setPage(lastPage)
          }
        }
      })
      .catch((error: unknown) => {
        if (cancelled || currentKey.current !== key) return

        const errorKey = partiesErrorKey(error)

        const clear = [
          'errors.ACCESS_DENIED',
          'errors.AUTH_REQUIRED',
          'errors.SETUP_REQUIRED',
          'errors.INVALID_REQUEST'
        ].includes(errorKey)

        setSnapshot((previous) => {
          const keep =
            !clear &&
            previous?.key === key &&
            previous.loaded

          return {
            key,
            items: keep ? previous.items : [],
            total: keep ? previous.total : 0,
            loaded: Boolean(keep),
            pending: false,
            error: errorKey
          }
        })
      })

    return () => {
      cancelled = true
    }
  }, [
    key,
    requestKey,
    revision,
    method,
    paginated,
    page,
    props.party.id,
    props.party.tenantId
  ])

  const current = snapshot?.key === key ? snapshot : null

  const allItems = current?.items ?? []

  const items = paginated || status === 'ALL'
    ? allItems
    : allItems.filter((row) => row.status === status)

  const loading =
    current === null ||
    (current.pending && !current.loaded)

  const refreshing =
    current?.pending === true && current.loaded

  const blocked =
    loading ||
    refreshing ||
    saving ||
    Boolean(current?.error)

  function refresh(): void {
    setSnapshot((previous) =>
      previous?.key === key
        ? { ...previous, pending: true, error: null }
        : previous
    )

    setRevision((previous) => previous + 1)
  }

  function resetFeedback(): void {
    setNotice(null)
    setMutationError(null)
  }

  function changePage(next: number): void {
    if (saving || lock.current) return
    setPage(Math.max(1, next))
    resetFeedback()
  }

  function changeFilter(next: string): void {
    if (saving || lock.current) return
    setStatus(next)
    setPage(1)
    resetFeedback()
  }

  async function execute(
    operation: () => Promise<T>,
    successKey: string
  ): Promise<boolean> {
    if (!alive.current || blocked || lock.current) return false

    const operationScope = scope

    lock.current = true

    setSaving(true)
    resetFeedback()

    try {
      const result = await operation()

      if (!alive.current || scopeRef.current !== operationScope) {
        return false
      }

      if (
        !result ||
        result.partyId !== props.party.id ||
        result.tenantId !== props.party.tenantId ||
        typeof result.id !== 'string' ||
        !Number.isSafeInteger(result.version)
      ) {
        throw new Error('INVALID_REQUEST')
      }

      setNotice(successKey)
      refresh()

      return true
    } catch (error: unknown) {
      if (alive.current && scopeRef.current === operationScope) {
        setMutationError(partiesErrorKey(error))
        refresh()
      }

      return false
    } finally {
      lock.current = false
      if (alive.current) setSaving(false)
    }
  }

  return {
    items,
    allItems,
    total: paginated
      ? current?.total ?? 0
      : items.length,

    page,
    pageSize,
    status,
    paginated,
    loading,
    refreshing,
    saving,
    blocked,
    notice,
    loadError: current?.error ?? null,
    mutationError,
    setMutationError,
    setNotice,
    resetFeedback,
    changePage,
    changeFilter,
    refresh,
    execute
  }
}

export interface PartySectionPanelProps {
  readonly name: 'contacts' | 'addresses' | 'roles'
  readonly statuses: readonly string[]
  readonly status: string
  readonly onStatusChange: (status: string) => void
  readonly total: number
  readonly page: number
  readonly pageSize: number
  readonly paginated: boolean
  readonly loading: boolean
  readonly refreshing: boolean
  readonly saving: boolean
  readonly notice: string | null
  readonly loadError: string | null
  readonly mutationError: string | null
  readonly onRefresh: () => void
  readonly onPageChange: (page: number) => void
  readonly addLabel?: string
  readonly onAdd?: () => void
  readonly editor?: ReactNode
  readonly empty: boolean
  readonly children: ReactNode
}

export function PartySectionPanel({
  name,
  statuses,
  status,
  onStatusChange,
  total,
  page,
  pageSize,
  paginated,
  loading,
  refreshing,
  saving,
  notice,
  loadError,
  mutationError,
  onRefresh,
  onPageChange,
  addLabel,
  onAdd,
  editor,
  empty,
  children
}: PartySectionPanelProps): React.JSX.Element {
  const { t, i18n } = useTranslation('parties')

  const rtl = !i18n.language.startsWith('en')
  const Previous = rtl ? ChevronRight : ChevronLeft
  const Next = rtl ? ChevronLeft : ChevronRight
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const SectionIcon = { contacts: Phone, addresses: MapPin, roles: ContactRound }[name]

  return (
    <section
      aria-label={t(`sections.${name}`)}
      aria-busy={loading || refreshing || saving}
      className="mb-panel space-y-3 rounded-app-md border border-line bg-surface p-3 sm:p-4"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="flex items-center gap-3">
          <div className="grid size-9 shrink-0 place-items-center rounded-app-sm bg-surface-secondary text-content-secondary"><SectionIcon size={18} aria-hidden="true" /></div>
          <div>
          <h2 className="text-base font-semibold text-content">
            {t(`sections.${name}`)}
          </h2>

          <p className="mt-1 text-xs text-content-secondary">
            {t(`${name}.messages.total`, { count: total })}
          </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading || refreshing || saving}
            onClick={onRefresh}
            className={partyButtonClass}
            title={t('actions.refresh')}
            aria-label={t('actions.refresh')}
          >
            <RefreshCw
              size={16}
              className={refreshing ? 'opacity-50' : ''}
              aria-hidden="true"
            />
          </button>

          {onAdd && addLabel && (
            <button
              type="button"
              disabled={loading || refreshing || saving || Boolean(loadError)}
              onClick={onAdd}
              className={partyPrimaryClass}
            >
              <Plus size={17} aria-hidden="true" />
              {t(addLabel)}
            </button>
          )}
        </div>
      </header>

      <div className="empty:hidden text-xs" aria-live="polite">
        {mutationError || loadError ? (
          <p role="alert" className="text-danger">
            {t(mutationError ?? loadError ?? 'errors.INTERNAL_ERROR')}
          </p>
        ) : notice ? (
          <p className="font-medium text-success dark:text-emerald-300">
            {t(notice)}
          </p>
        ) : null}
      </div>

      {editor}

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <select
          value={status}
          disabled={saving || Boolean(editor)}
          aria-label={t('fields.status')}
          className={`${partyInputClass} max-w-56`}
          onChange={(event) => onStatusChange(event.target.value)}
        >
          <option value="ALL">
            {t(`${name}.statuses.ALL`)}
          </option>

          {statuses.map((value) => (
            <option key={value} value={value}>
              {t(`${name}.statuses.${value}`)}
            </option>
          ))}
        </select>
      </div>

      <div className="min-h-36 space-y-2">
        {loading ? (
          <div
            role="status"
            className="flex min-h-36 items-center justify-center gap-3 text-sm text-content-secondary"
          >
            <span className="size-2 rounded-full bg-brand" aria-hidden="true" />
            {t(`${name}.messages.loading`)}
          </div>
        ) : empty ? (
          !loadError && (
            <p className="py-8 text-center text-sm text-content-secondary">
              {t(`${name}.messages.empty`)}
            </p>
          )
        ) : children}
      </div>

      {paginated && (
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
          <span className="text-xs text-content-secondary">
            {t('pagination.page', { page, total: pages })}
          </span>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={loading || refreshing || saving || Boolean(editor) || page <= 1}
              className={partyButtonClass}
              onClick={() => onPageChange(page - 1)}
              aria-label={t('actions.previous')}
            >
              <Previous size={16} aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={loading || refreshing || saving || Boolean(editor) || page >= pages}
              className={partyButtonClass}
              onClick={() => onPageChange(page + 1)}
              aria-label={t('actions.next')}
            >
              <Next size={16} aria-hidden="true" />
            </button>
          </div>
        </footer>
      )}
    </section>
  )
}

export function PartyField({
  label,
  children
}: {
  label: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <label className="block min-w-0 space-y-1.5">
      <span className="block text-xs font-semibold text-content-secondary">
        {label}
      </span>
      {children}
    </label>
  )
}

export function PartyRowStatus({
  name,
  status
}: {
  name: 'contacts' | 'addresses' | 'roles'
  status: string
}): React.JSX.Element {
  const { t } = useTranslation('parties')

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
      status === 'ACTIVE'
        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
        : 'bg-surface-secondary text-content-secondary'
    }`}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {t(`${name}.statuses.${status}`)}
    </span>
  )
}

export function PartyFormActions({
  saving,
  disabled,
  onCancel
}: {
  saving: boolean
  disabled: boolean
  onCancel: () => void
}): React.JSX.Element {
  const { t } = useTranslation('parties')

  return (
    <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
      <button
        type="submit"
        disabled={disabled || saving}
        className={partyPrimaryClass}
      >
        <Save size={15} aria-hidden="true" />
        {t(saving ? 'actions.saving' : 'actions.save')}
      </button>

      <button
        type="button"
        disabled={saving}
        onClick={onCancel}
        className={partyButtonClass}
      >
        <X size={15} aria-hidden="true" />
        {t('actions.cancel')}
      </button>
    </div>
  )
}
