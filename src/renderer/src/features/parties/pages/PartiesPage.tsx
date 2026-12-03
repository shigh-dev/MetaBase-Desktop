// src/renderer/src/features/parties/pages/PartiesPage.tsx

import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

import {
  ArrowLeft,
  Building2,
  CalendarClock,
  ContactRound,
  Landmark,
  MapPin,
  Network,
  Phone,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  UserRound,
  Users,
  X
} from 'lucide-react'

import { useTranslation } from 'react-i18next'

import {
  PARTY_OPERATIONAL_STATUSES,
  PARTY_PRIVACY_LEVELS,
  PARTY_STATUSES,
  PARTY_TYPES
} from '../../../../../shared/contracts/parties'

import type {
  CreatePartyRequest,
  PartyOperationalStatus,
  PartyRecord,
  PartyStatus,
  PartyType,
  UpdatePartyRequest
} from '../../../../../shared/contracts/parties'

import { PARTY_ROLE_TYPES } from '../../../../../shared/contracts/party-roles'

import type { PartyRoleType } from '../../../../../shared/contracts/party-roles'

import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'

import { hasNavigationPermission } from '../../../app/navigation/registry'

import WorkspaceLayout from '../../workspace/WorkspaceLayout'

import { useSettings } from '../../settings/SettingsProvider'

import PartyForm from '../components/PartyForm'

import { ensurePartiesTranslations } from '../routes'

import { PARTIES_UI_PERMISSIONS } from '../navigation'

import { partiesApi, partiesErrorKey, useParties, usePartyMutation } from '../hooks/useParties'

ensurePartiesTranslations()

const PartyContactManager = lazy(() => import('../components/PartyContactManager'))
const PartyAddressManager = lazy(() => import('../components/PartyAddressManager'))
const PartyRoleManager = lazy(() => import('../components/PartyRoleManager'))
const PartyRelationshipManager = lazy(() => import('../components/PartyRelationshipManager'))
const PartyAccountManager = lazy(() => import('../components/PartyAccountManager'))
const PartyCreditTermManager = lazy(() => import('../components/PartyCreditTermManager'))
const PartyLifecycleManager = lazy(() => import('../components/PartyLifecycleManager'))

const inputClass =
  'min-h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const buttonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line px-3 text-xs font-semibold text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const primaryButton =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-on-brand hover:opacity-90 focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

const iconButton =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-line text-content-secondary hover:bg-surface-secondary hover:text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

type Editor =
  { readonly mode: 'create' } | { readonly mode: 'edit'; readonly party: PartyRecord } | null

type DetailSection =
  | 'details'
  | 'contacts'
  | 'addresses'
  | 'roles'
  | 'accounts'
  | 'creditTerms'
  | 'relationships'
  | 'lifecycle'

const mainSections: readonly DetailSection[] = [
  'details',
  'contacts',
  'addresses',
  'roles',
  'accounts'
]

const advancedSections: readonly DetailSection[] = ['creditTerms', 'relationships', 'lifecycle']

const sectionIcons = { details: UserRound, contacts: Phone, addresses: MapPin, roles: ContactRound, accounts: Landmark, creditTerms: CalendarClock, relationships: Network, lifecycle: ShieldCheck } as const

const transitions: Record<PartyStatus, readonly PartyOperationalStatus[]> = {
  DRAFT: ['ACTIVE', 'INACTIVE'],
  ACTIVE: ['ON_HOLD', 'BLOCKED', 'INACTIVE'],
  ON_HOLD: ['ACTIVE', 'BLOCKED', 'INACTIVE'],
  BLOCKED: ['ON_HOLD', 'INACTIVE'],
  INACTIVE: ['ACTIVE'],
  MERGED: [],
  ARCHIVED: []
}

const statusStyles: Record<PartyStatus, string> = {
  ACTIVE: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',

  DRAFT: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',

  ON_HOLD: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',

  BLOCKED: 'bg-red-500/10 text-red-700 dark:text-red-300',

  INACTIVE: 'bg-surface-secondary text-content-secondary',

  MERGED: 'bg-surface-secondary text-content-secondary',

  ARCHIVED: 'bg-surface-secondary text-content-muted'
}

class PartyPanelBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function validPartyRecord(record: PartyRecord, tenantId: string, expectedId?: string): boolean {
  return Boolean(record && typeof record.id === 'string' && (!expectedId || record.id === expectedId) &&
    record.tenantId === tenantId && typeof record.displayName === 'string' && typeof record.code === 'string' &&
    PARTY_TYPES.includes(record.type) && PARTY_STATUSES.includes(record.status) && PARTY_PRIVACY_LEVELS.includes(record.privacyLevel) &&
    typeof record.isSystemProtected === 'boolean' && typeof record.isSensitive === 'boolean' &&
    typeof record.sensitiveDetailsVisible === 'boolean' &&
    (record.description === null || typeof record.description === 'string') &&
    (record.primaryPhone === undefined || record.primaryPhone === null || typeof record.primaryPhone === 'string') &&
    (record.activeRoles === undefined || (Array.isArray(record.activeRoles) && record.activeRoles.every((role) => PARTY_ROLE_TYPES.includes(role)))) &&
    Number.isSafeInteger(record.version) && record.version > 0)
}

interface ContentProps {
  readonly identityKey: string
  readonly workspace: WorkspaceContextResult
}

function PartyStatusLabel({ party }: { party: PartyRecord }): React.JSX.Element {
  const { t } = useTranslation('parties')

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${statusStyles[party.status]}`}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />

      {t(`statuses.${party.status}`)}
    </span>
  )
}

function PartyRoleLabels({ party }: { party: PartyRecord }): React.JSX.Element {
  const { t } = useTranslation('parties')

  const roles = party.activeRoles ?? []

  return (
    <div className="flex flex-wrap gap-1.5">
      {roles.map((role) => (
        <span
          key={role}
          className="rounded-md bg-surface-secondary px-2 py-1 text-xs font-medium text-content"
        >
          {t(`roles.types.${role}`)}
        </span>
      ))}

      {roles.length === 0 && <span className="text-content-muted">—</span>}
    </div>
  )
}

function PartyOverview({ party, canViewSensitive }: { party: PartyRecord; canViewSensitive: boolean }): React.JSX.Element {
  const { t } = useTranslation('parties')

  const fields: ReadonlyArray<{
    key: string
    value: string | null
  }> = [
    {
      key: 'fields.legalName',
      value: party.legalName
    },
    {
      key: 'fields.tradingName',
      value: party.tradingName
    },
    {
      key: 'fields.shortName',
      value: party.shortName
    },
    {
      key: 'fields.firstName',
      value: party.firstName
    },
    {
      key: 'fields.middleName',
      value: party.middleName
    },
    {
      key: 'fields.lastName',
      value: party.lastName
    },
    {
      key: 'fields.preferredName',
      value: party.preferredName
    },
    {
      key: 'fields.organizationType',
      value: party.organizationType
    },
    {
      key: 'fields.countryCode',
      value: party.countryCode
    },
    {
      key: 'fields.preferredLocale',
      value: party.preferredLocale
    },
    {
      key: 'fields.preferredCurrencyCode',
      value: party.preferredCurrencyCode
    },

    ...(canViewSensitive && party.sensitiveDetailsVisible
      ? [
          {
            key: 'fields.organizationRegistrationNumber',
            value: party.organizationRegistrationNumber
          },
          {
            key: 'fields.taxIdentificationNumber',
            value: party.taxIdentificationNumber
          },
          {
            key: 'fields.externalReference',
            value: party.externalReference
          },
          {
            key: 'fields.internalNotes',
            value: party.internalNotes
          }
        ]
      : [])
  ].filter((field) => typeof field.value === 'string' && Boolean(field.value.trim()))

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-line bg-surface p-5">
        <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
          <div>
            <dt className="mb-2 text-xs text-content-secondary">{t('fields.displayName')}</dt>

            <dd className="break-words text-sm font-semibold text-content">{party.displayName}</dd>
          </div>

          <div>
            <dt className="mb-2 text-xs text-content-secondary">{t('fields.code')}</dt>

            <dd className="text-sm font-medium text-content">
              <bdi>{party.code}</bdi>
            </dd>
          </div>

          <div>
            <dt className="mb-2 text-xs text-content-secondary">{t('fields.type')}</dt>

            <dd className="text-sm font-medium text-content">{t(`types.${party.type}`)}</dd>
          </div>

          <div>
            <dt className="mb-2 text-xs text-content-secondary">{t('contacts.types.MOBILE')}</dt>

            <dd className="text-sm font-medium text-content">
              <bdi>{party.primaryPhone ?? '—'}</bdi>
            </dd>
          </div>

          <div>
            <dt className="mb-2 text-xs text-content-secondary">{t('roles.fields.roleType')}</dt>

            <dd>
              <PartyRoleLabels party={party} />
            </dd>
          </div>

          <div>
            <dt className="mb-2 text-xs text-content-secondary">{t('fields.status')}</dt>

            <dd>
              <PartyStatusLabel party={party} />
            </dd>
          </div>
        </dl>

        {party.description && (
          <div className="mt-5 border-t border-line pt-4">
            <h3 className="mb-2 text-xs font-semibold text-content-secondary">
              {t('fields.description')}
            </h3>

            <p className="whitespace-pre-wrap break-words text-sm leading-7 text-content">
              {party.description}
            </p>
          </div>
        )}
      </section>

      {fields.length > 0 && (
        <details className="rounded-xl border border-line bg-surface">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-content">
            {t('sections.details')}
          </summary>

          <dl className="grid gap-5 border-t border-line p-4 sm:grid-cols-2">
            {fields.map((field) => (
              <div key={field.key} className="min-w-0">
                <dt className="mb-2 text-xs text-content-secondary">{t(field.key)}</dt>

                <dd className="whitespace-pre-wrap break-words text-sm text-content">
                  {field.value}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}

      {(!canViewSensitive || !party.sensitiveDetailsVisible) && (
        <p className="text-xs leading-6 text-content-secondary">
          {t('messages.restrictedDetails')}
        </p>
      )}
    </div>
  )
}

function PageContent({ identityKey, workspace }: ContentProps): React.JSX.Element {
  const { t, i18n } = useTranslation('parties')

  const { snapshot } = useSettings()

  const configured = snapshot?.preferences.defaultPageSize ?? 25

  const pageSize = Number.isSafeInteger(configured) ? Math.max(1, Math.min(100, configured)) : 25

  const canManage = hasNavigationPermission(workspace, {
    code: PARTIES_UI_PERMISSIONS.MANAGE,
    scope: 'TENANT'
  })

  const canChangeStatus = hasNavigationPermission(workspace, {
    code: PARTIES_UI_PERMISSIONS.STATUS_MANAGE,
    scope: 'TENANT'
  })

  const canViewSensitive = hasNavigationPermission(workspace, {
    code: PARTIES_UI_PERMISSIONS.SENSITIVE_VIEW,
    scope: 'TENANT'
  })

  const canManageSensitive = hasNavigationPermission(workspace, {
    code: PARTIES_UI_PERMISSIONS.SENSITIVE_MANAGE,
    scope: 'TENANT'
  })

  const list = useParties(identityKey, {
    page: 1,
    pageSize,
    search: '',
    type: 'ALL',
    status: 'ALL',
    role: 'ALL'
  })

  const invalidList = list.items.some((party) => !validPartyRecord(party, workspace.tenant.id))
  const visibleItems = invalidList ? [] : list.items
  const listError = invalidList ? 'errors.INVALID_REQUEST' : list.error
  const mutation = usePartyMutation(list.refresh)

  const [search, setSearch] = useState('')
  const [showFilters, setShowFilters] = useState(false)

  const [editor, setEditor] = useState<Editor>(null)

  const [selectedId, setSelectedId] = useState<string | null>(null)

  const [selected, setSelected] = useState<PartyRecord | null>(null)

  const [inspecting, setInspecting] = useState(false)

  const [detailError, setDetailError] = useState<string | null>(null)

  const [notice, setNotice] = useState<string | null>(null)

  const [statusTarget, setStatusTarget] = useState<PartyOperationalStatus | ''>('')

  const [section, setSection] = useState<DetailSection>('details')

  const [advanced, setAdvanced] = useState(false)

  const detailSequence = useRef(0)

  const rtl = !i18n.language.startsWith('en')

  const Previous = rtl ? ChevronRight : ChevronLeft

  const Next = rtl ? ChevronLeft : ChevronRight

  const language = i18n.language.startsWith('en')
    ? 'en'
    : i18n.language.startsWith('ps')
      ? 'ps'
      : 'fa'

  const advancedLabel = {
    fa: 'تنظیمات تکمیلی',
    ps: 'اضافي تنظیمات',
    en: 'Advanced settings'
  }[language]

  const searchPlaceholder = {
    fa: 'جستجوی نام، کد یا شماره تماس...',
    ps: 'د نوم، کوډ یا اړیکې شمېرې لټون...',
    en: 'Search name, code or phone number...'
  }[language]

  useEffect(() => {
    list.setQuery((current) =>
      current.pageSize === pageSize
        ? current
        : {
            ...current,
            page: 1,
            pageSize
          }
    )
  }, [pageSize, list.setQuery])

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      const normalized = search.trim()

      list.setQuery((current) =>
        current.search === normalized
          ? current
          : {
              ...current,
              page: 1,
              search: normalized
            }
      )
    }, 250)

    return () => {
      window.clearTimeout(timeout)
    }
  }, [search, list.setQuery])

  useEffect(() => {
    if (list.loading || list.refreshing || listError) {
      return
    }

    const last = Math.max(1, Math.ceil(list.total / list.query.pageSize))

    if (list.query.page > last) {
      list.setQuery((current) => ({
        ...current,
        page: last
      }))
    }
  }, [
    list.loading,
    list.refreshing,
    listError,
    list.total,
    list.query.page,
    list.query.pageSize,
    list.setQuery
  ])

  useEffect(() => {
    return () => {
      detailSequence.current += 1
    }
  }, [])

  function isEditable(party: PartyRecord): boolean {
    return (
      canManage &&
      !party.isSystemProtected &&
      !['BLOCKED', 'MERGED', 'ARCHIVED'].includes(party.status) &&
      ((party.privacyLevel === 'TENANT' && !party.isSensitive) ||
        (canViewSensitive && canManageSensitive))
    )
  }

  async function openDetails(partyId: string, edit = false): Promise<void> {
    if (mutation.saving) return

    const sequence = ++detailSequence.current

    const sameParty = selectedId === partyId && selected?.id === partyId

    if (!sameParty) {
      setSelected(null)
      setSection('details')
      setAdvanced(false)
      setNotice(null)
    }

    setSelectedId(partyId)
    setDetailError(null)
    setInspecting(true)
    setStatusTarget('')

    try {
      const record = await partiesApi.get({
        partyId
      })

      if (sequence !== detailSequence.current) {
        return
      }

      if (!record) {
        setSelected(null)
        setEditor(null)
        setDetailError('errors.notFound')
        return
      }

      if (!validPartyRecord(record, workspace.tenant.id, partyId)) {
        throw new Error('INVALID_REQUEST')
      }

      setSelected((previous) =>
        previous?.id === record.id && previous.version > record.version ? previous : record
      )

      if (edit && isEditable(record)) {
        setEditor({
          mode: 'edit',
          party: record
        })

        setSection('details')
      }
    } catch (caught: unknown) {
      if (sequence !== detailSequence.current) {
        return
      }

      const errorKey = partiesErrorKey(caught)

      if (
        !sameParty ||
        errorKey === 'errors.ACCESS_DENIED' ||
        errorKey === 'errors.AUTH_REQUIRED' ||
        errorKey === 'errors.INVALID_REQUEST' ||
        errorKey === 'errors.SETUP_REQUIRED'
      ) {
        setSelected(null)
        setEditor(null)
      }

      setDetailError(errorKey)
    } finally {
      if (sequence === detailSequence.current) {
        setInspecting(false)
      }
    }
  }

  function backToList(): void {
    if (mutation.saving) return

    detailSequence.current += 1

    setSelectedId(null)
    setSelected(null)
    setEditor(null)
    setDetailError(null)
    setInspecting(false)
    setStatusTarget('')
    setSection('details')
    setAdvanced(false)

    mutation.clearError()

    list.refresh()
  }

  function startCreate(): void {
    if (!canManage || mutation.saving) return

    detailSequence.current += 1

    setSelectedId(null)
    setSelected(null)
    setInspecting(false)
    setDetailError(null)
    setNotice(null)

    mutation.clearError()

    setEditor({
      mode: 'create'
    })
  }

  function startEdit(): void {
    if (!selected || !isEditable(selected) || inspecting || mutation.saving || detailError) {
      return
    }

    mutation.clearError()
    setNotice(null)

    setEditor({
      mode: 'edit',
      party: selected
    })
  }

  async function save(request: CreatePartyRequest | UpdatePartyRequest): Promise<void> {
    const creating = !('changes' in request)

    const result = await mutation.execute(async () => {
      const saved = await ('changes' in request ? partiesApi.update(request) : partiesApi.create(request))
      if (!validPartyRecord(saved, workspace.tenant.id, 'changes' in request ? request.partyId : undefined)) {
        throw new Error('INVALID_REQUEST')
      }
      return saved
    })

    detailSequence.current += 1

    setSelectedId(result.id)
    setSelected(result)

    setInspecting(false)
    setEditor(null)
    setDetailError(null)
    setStatusTarget('')
    setSection('details')

    setNotice(creating ? 'messages.created' : 'messages.saved')
  }

  function cancelEditor(): void {
    if (mutation.saving) return

    mutation.clearError()

    if (editor?.mode === 'create') {
      backToList()
      return
    }

    setEditor(null)
  }

  async function changeStatus(): Promise<void> {
    if (
      !selected ||
      !canChangeStatus ||
      !statusTarget ||
      mutation.saving ||
      inspecting ||
      detailError
    ) {
      return
    }

    if (selected.isSystemProtected || !transitions[selected.status].includes(statusTarget)) {
      return
    }

    if (
      (selected.privacyLevel !== 'TENANT' || selected.isSensitive) &&
      !(canViewSensitive && canManageSensitive)
    ) {
      return
    }

    if (!window.confirm(t('messages.confirmStatus'))) {
      return
    }

    setNotice(null)

    try {
      const updated = await mutation.execute(async () => {
        const saved = await partiesApi.changeStatus({
          partyId: selected.id,
          version: selected.version,
          status: statusTarget
        })
        if (!validPartyRecord(saved, workspace.tenant.id, selected.id) || saved.status !== statusTarget) {
          throw new Error('INVALID_REQUEST')
        }
        return saved
      })

      detailSequence.current += 1

      setSelected(updated)
      setStatusTarget('')
      setInspecting(false)
      setNotice('messages.statusChanged')
    } catch {
      setStatusTarget('')
    }
  }

  function clearFilters(): void {
    setSearch('')

    list.setQuery((current) => ({
      ...current,
      page: 1,
      search: '',
      type: 'ALL',
      status: 'ALL',
      role: 'ALL'
    }))
  }

  function selectSection(next: DetailSection): void {
    if (mutation.saving) return

    if (next === 'details' && selectedId && next !== section) {
      void openDetails(selectedId)
    }

    setSection(next)
    setNotice(null)
    mutation.clearError()
  }

  const lastPage = Math.max(1, Math.ceil(list.total / list.query.pageSize))

  const filtered = Boolean(
    search ||
    (list.query.type && list.query.type !== 'ALL') ||
    (list.query.status && list.query.status !== 'ALL') ||
    (list.query.role && list.query.role !== 'ALL')
  )

  const canEditSelected = selected !== null && isEditable(selected)

  const availableStatuses =
    selected && !selected.isSystemProtected ? transitions[selected.status] : []

  const canSetSelectedStatus =
    selected !== null &&
    canChangeStatus &&
    availableStatuses.length > 0 &&
    ((selected.privacyLevel === 'TENANT' && !selected.isSensitive) ||
      (canViewSensitive && canManageSensitive))

  const detailMode = editor !== null || selectedId !== null

  const legalEntityIds = Array.from(
    new Set(
      [
        ...workspace.branches.map((branch) => branch.legalEntityId),

        workspace.device.legalEntityId
      ].filter((id): id is string => typeof id === 'string' && id.length > 0)
    )
  )

  function renderSection(party: PartyRecord): React.JSX.Element {
    const common = {
      party,
      identityKey,
      canManage: canEditSelected && !inspecting && !detailError,
      canViewSensitive,
      canManageSensitive
    }

    const key = `${identityKey}:${party.id}`

    switch (section) {
      case 'details':
        return <PartyOverview party={party} canViewSensitive={canViewSensitive} />

      case 'contacts':
        return <PartyContactManager key={`${key}:contacts`} {...common} />

      case 'addresses':
        return <PartyAddressManager key={`${key}:addresses`} {...common} />

      case 'roles':
        return <PartyRoleManager key={`${key}:roles`} {...common} />

      case 'accounts':
        return (
          <PartyAccountManager
            key={`${key}:accounts`}
            {...common}
            legalEntityIds={legalEntityIds}
          />
        )

      case 'creditTerms':
        return <PartyCreditTermManager key={`${key}:credit-terms`} {...common} />

      case 'relationships':
        return <PartyRelationshipManager key={`${key}:relationships`} {...common} />

      case 'lifecycle':
        return (
          <PartyLifecycleManager
            key={`${key}:lifecycle`}
            {...common}
            canChangeStatus={canChangeStatus && !inspecting && !detailError}
            onUpdated={() => {
              list.refresh()
              void openDetails(party.id)
            }}
          />
        )
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-content-secondary">
            {detailMode ? (
              selected?.type === 'ORGANIZATION' ? (
                <Building2 size={22} />
              ) : (
                <UserRound size={22} />
              )
            ) : (
              <Users size={22} />
            )}
          </div>

          <div className="min-w-0">
            {detailMode && (
              <button
                type="button"
                disabled={mutation.saving}
                onClick={backToList}
                className="mb-1 inline-flex items-center gap-1.5 text-xs text-content-secondary hover:text-brand disabled:opacity-50"
              >
                <ArrowLeft size={14} className={rtl ? 'rotate-180' : ''} />

                {t('sections.list')}
              </button>
            )}

            <h1 className="break-words text-xl font-semibold tracking-tight text-content">
              {editor?.mode === 'create' ? t('actions.new') : (selected?.displayName ?? t('title'))}
            </h1>

            {detailMode ? (
              selected && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <bdi className="text-xs text-content-secondary">{selected.code}</bdi>

                  <PartyStatusLabel party={selected} />
                </div>
              )
            ) : (
              <p className="mt-1 text-xs text-content-secondary">{t('pagination.total', { count: list.total })}</p>
            )}
          </div>
        </div>

        {!detailMode && canManage && (
          <button type="button" className={primaryButton} onClick={startCreate}>
            <Plus size={18} aria-hidden="true" />

            {t('actions.new')}
          </button>
        )}

        {detailMode && selected && !editor && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={buttonClass}
              disabled={inspecting || mutation.saving}
              onClick={() => void openDetails(selected.id)}
              title={t('actions.refreshDetails')}
              aria-label={t('actions.refreshDetails')}
            >
              <RefreshCw size={16} className={inspecting ? 'opacity-50' : ''} />
            </button>

            {canEditSelected && (
              <button
                type="button"
                disabled={inspecting || mutation.saving || detailError !== null}
                onClick={startEdit}
                className={primaryButton}
              >
                <Pencil size={16} aria-hidden="true" />

                {t('actions.edit')}
              </button>
            )}
          </div>
        )}
      </header>

      <div
        role="status"
        aria-live="polite"
        className="empty:hidden text-xs font-medium text-emerald-600 dark:text-emerald-300"
      >
        {notice ? t(notice) : ''}
      </div>

      {mutation.error && (
        <p
          role="alert"
          className="rounded-xl border border-line bg-surface p-3 text-sm text-danger"
        >
          {t(mutation.error)}
        </p>
      )}

      {detailMode ? (
        <div className="space-y-4">
          {detailError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3 text-sm text-danger"
            >
              <span>{t(detailError)}</span>

              {selectedId && (
                <button
                  type="button"
                  className={buttonClass}
                  disabled={inspecting || mutation.saving}
                  onClick={() => void openDetails(selectedId)}
                >
                  {t('actions.refresh')}
                </button>
              )}
            </div>
          )}

          {editor ? (
            <section
              className="rounded-2xl border border-line bg-surface p-5 sm:p-6"
              aria-label={t('sections.editor')}
            >
              <PartyForm
                key={
                  editor.mode === 'create'
                    ? `${identityKey}:new`
                    : `${identityKey}:${editor.party.id}:${editor.party.version}`
                }

                party={editor.mode === 'edit' ? editor.party : null}

                canManageSensitive={canManageSensitive}
                canViewSensitive={canViewSensitive}
                saving={mutation.saving}
                onSave={save}
                onCancel={cancelEditor}
              />
            </section>
          ) : selected && selected.id === selectedId ? (
            <>
              <nav
                aria-label={t('sections.details')}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface p-2"
              >
                <div className="flex flex-wrap gap-1">
                  {[...mainSections, ...(advanced ? advancedSections : [])].map((item) => {
                    const Icon = sectionIcons[item]
                    return (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={section === item}
                      onClick={() => selectSection(item)}
                      className={`inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-brand ${
                        section === item
                          ? 'bg-brand-soft text-brand'
                          : 'text-content-secondary hover:bg-surface-secondary'
                      }`}
                    >
                      <Icon size={15} aria-hidden="true" />
                      {t(`sections.${item}`)}
                    </button>
                  )})}
                </div>

                <button
                  type="button"
                  className={buttonClass}
                  aria-expanded={advanced}
                  onClick={() => {
                    if (advanced && advancedSections.includes(section)) {
                      selectSection('details')
                    }

                    setAdvanced((current) => !current)
                  }}
                >
                  <SlidersHorizontal size={15} />

                  {advancedLabel}
                </button>
              </nav>

              <div className="min-w-0" aria-busy={inspecting}>
                <PartyPanelBoundary key={`${selected.id}:${section}`} fallback={<div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4 text-sm text-danger"><span>{t('errors.INTERNAL_ERROR')}</span><button type="button" className={buttonClass} onClick={backToList}>{t('sections.list')}</button></div>}>
                  <Suspense fallback={<div role="status" className="rounded-xl border border-line bg-surface p-4 text-sm text-content-secondary">{t('messages.loading')}</div>}>
                    {renderSection(selected)}
                  </Suspense>
                </PartyPanelBoundary>
              </div>

              {section === 'details' && canSetSelectedStatus && (
                <section className="rounded-xl border border-line bg-surface p-4">
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="block min-w-48 flex-1 sm:max-w-xs">
                      <span className="mb-2 block text-xs font-semibold text-content-secondary">
                        {t('actions.changeStatus')}
                      </span>

                      <select
                        className={inputClass}
                        value={statusTarget}
                        disabled={mutation.saving || inspecting || detailError !== null}
                        onChange={(event) =>
                          setStatusTarget(event.target.value as PartyOperationalStatus | '')
                        }
                      >
                        <option value="">{t('messages.selectStatus')}</option>

                        {availableStatuses
                          .filter((status) => PARTY_OPERATIONAL_STATUSES.includes(status))
                          .map((status) => (
                            <option key={status} value={status}>
                              {t(`statuses.${status}`)}
                            </option>
                          ))}
                      </select>
                    </label>

                    <button
                      type="button"
                      className={primaryButton}
                      disabled={
                        !statusTarget || mutation.saving || inspecting || detailError !== null
                      }
                      onClick={() => void changeStatus()}
                    >
                      {t('actions.apply')}
                    </button>
                  </div>
                </section>
              )}
            </>
          ) : inspecting ? (
            <div
              role="status"
              className="flex min-h-48 items-center justify-center gap-3 rounded-xl border border-line bg-surface text-sm text-content-secondary"
            >
              <span className="size-2 rounded-full bg-brand" aria-hidden="true" />

              {t('messages.loading')}
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <section
            className="space-y-3 rounded-xl border border-line bg-surface p-3 sm:p-4"
            aria-label={t('sections.filters')}
          >
            <div
              role="group"
              aria-label={t('roles.fields.roleType')}
              className="flex flex-wrap gap-1.5"
            >
              {(['ALL', ...PARTY_ROLE_TYPES] as const).map((role) => (
                <button
                  key={role}
                  type="button"
                  aria-pressed={(list.query.role ?? 'ALL') === role}
                  onClick={() =>
                    list.setQuery((current) => ({
                      ...current,
                      page: 1,
                      role: role as PartyRoleType | 'ALL'
                    }))
                  }
                  className={`min-h-10 rounded-lg px-4 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-brand ${
                    (list.query.role ?? 'ALL') === role
                      ? 'bg-brand-soft text-brand'
                      : 'text-content-secondary hover:bg-surface-secondary'
                  }`}
                >
                  {role === 'ALL' ? t('types.ALL') : t(`roles.types.${role}`)}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-48 flex-1">
                <Search
                  size={17}
                  className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-muted"
                  aria-hidden="true"
                />

                <input
                  type="search"
                  maxLength={120}
                  aria-label={t('actions.search')}
                  value={search}
                  placeholder={searchPlaceholder}
                  onChange={(event) => setSearch(event.target.value)}
                  className={`${inputClass} ps-10`}
                />
              </div>

              <button type="button" className={buttonClass} aria-expanded={showFilters} onClick={() => setShowFilters((value) => !value)}>
                <SlidersHorizontal size={15} aria-hidden="true" />
                {t('sections.filters')}
                {!showFilters && ((list.query.type && list.query.type !== 'ALL') || (list.query.status && list.query.status !== 'ALL')) && <span className="size-2 rounded-full bg-brand" aria-hidden="true" />}
              </button>

              {filtered && (
                <button type="button" className={buttonClass} onClick={clearFilters}>
                  <X size={15} />
                  {t('actions.clear')}
                </button>
              )}

              <button
                type="button"
                className={buttonClass}
                disabled={list.refreshing}
                onClick={list.refresh}
                title={t('actions.refresh')}
                aria-label={t('actions.refresh')}
              >
                <RefreshCw size={16} className={list.refreshing ? 'opacity-50' : ''} />
              </button>
            </div>

            {showFilters && <div className="grid gap-2 sm:grid-cols-2">
              <select
                className={inputClass}
                aria-label={t('fields.type')}
                value={list.query.type ?? 'ALL'}
                onChange={(event) =>
                  list.setQuery((current) => ({
                    ...current,
                    page: 1,
                    type: event.target.value as PartyType | 'ALL'
                  }))
                }
              >
                <option value="ALL">{t('types.ALL')}</option>

                {PARTY_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`types.${type}`)}
                  </option>
                ))}
              </select>

              <select
                className={inputClass}
                aria-label={t('fields.status')}
                value={list.query.status ?? 'ALL'}
                onChange={(event) =>
                  list.setQuery((current) => ({
                    ...current,
                    page: 1,
                    status: event.target.value as PartyStatus | 'ALL'
                  }))
                }
              >
                <option value="ALL">{t('statuses.ALL')}</option>

                {PARTY_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {t(`statuses.${status}`)}
                  </option>
                ))}
              </select>
            </div>}
          </section>

          <section
            aria-label={t('sections.list')}
            aria-busy={list.loading || list.refreshing}
            className="overflow-hidden rounded-2xl border border-line bg-surface"
          >
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
              <h2 className="text-sm font-semibold text-content">{t('sections.list')}</h2>

              <span className="text-xs text-content-secondary">
                {t('pagination.total', {
                  count: list.total
                })}
              </span>
            </div>

            {listError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 text-sm text-danger"
              >
                <span>{t(listError)}</span>

                <button type="button" onClick={list.refresh} className={buttonClass}>
                  {t('actions.refresh')}
                </button>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-sm">
                <thead className="border-b border-line bg-surface-secondary">
                  <tr>
                    {[
                      'fields.displayName',
                      'roles.fields.roleType',
                      'fields.contact',
                      'fields.status',
                      'sections.actions'
                    ].map((key) => (
                      <th
                        key={key}
                        scope="col"
                        className="whitespace-nowrap px-4 py-3 text-start text-xs font-semibold text-content-secondary"
                      >
                        {t(key)}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody className="divide-y divide-line">
                  {visibleItems.map((party) => {
                    const Icon = party.type === 'ORGANIZATION' ? Building2 : UserRound

                    return (
                      <tr key={party.id} className="cursor-pointer hover:bg-surface-secondary/60" onClick={(event) => {
                        if (!(event.target instanceof Element) || event.target.closest('button,a,input,select,textarea')) return
                        void openDetails(party.id)
                      }}>
                        <td className="min-w-48 px-3 py-2.5">
                          <div className="flex items-center gap-3">
                            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-content-secondary">
                              <Icon size={17} aria-hidden="true" />
                            </div>

                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => void openDetails(party.id)}
                                className="break-words text-start font-semibold text-content hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
                              >
                                {party.displayName}
                              </button>

                              <div className="mt-1 text-xs text-content-secondary">
                                <bdi>{party.code}</bdi>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-3 py-2.5">
                          <PartyRoleLabels party={party} />
                        </td>

                        <td className="whitespace-nowrap px-3 py-2.5 text-xs text-content-secondary">
                          <bdi>{party.primaryPhone ?? '—'}</bdi>
                        </td>

                        <td className="px-3 py-2.5">
                          <PartyStatusLabel party={party} />
                        </td>

                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              className={iconButton}
                              title={t('actions.view')}
                              aria-label={`${t('actions.view')}: ${party.displayName}`}
                              onClick={() => void openDetails(party.id)}
                            >
                              <Eye size={16} />
                            </button>

                            {isEditable(party) && (
                              <button
                                type="button"
                                className={iconButton}
                                title={t('actions.edit')}
                                aria-label={`${t('actions.edit')}: ${party.displayName}`}
                                onClick={() => void openDetails(party.id, true)}
                              >
                                <Pencil size={16} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {list.loading && visibleItems.length === 0 && (
              <div
                role="status"
                className="flex min-h-40 items-center justify-center gap-3 p-6 text-sm text-content-secondary"
              >
                <span className="size-2 rounded-full bg-brand" aria-hidden="true" />

                {t('messages.loading')}
              </div>
            )}

            {!list.loading && !listError && visibleItems.length === 0 && (
              <div className="flex min-h-40 flex-col items-center justify-center gap-3 p-6 text-center">
                <Users size={28} className="text-content-muted" aria-hidden="true" />

                <p className="text-sm text-content-secondary">{t('messages.empty')}</p>

                {canManage && !filtered && (
                  <button type="button" onClick={startCreate} className={buttonClass}>
                    <Plus size={15} />
                    {t('actions.new')}
                  </button>
                )}
              </div>
            )}

            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
              <span className="text-xs text-content-secondary">
                {t('pagination.page', {
                  page: list.query.page,
                  total: lastPage
                })}
              </span>

              <nav className="flex items-center gap-2">
                <button
                  type="button"
                  className={iconButton}
                  disabled={list.loading || list.refreshing || list.query.page <= 1}
                  aria-label={t('actions.previous')}
                  onClick={() =>
                    list.setQuery((current) => ({
                      ...current,
                      page: Math.max(1, current.page - 1)
                    }))
                  }
                >
                  <Previous size={16} />
                </button>

                <button
                  type="button"
                  className={iconButton}
                  disabled={list.loading || list.refreshing || list.query.page >= lastPage}
                  aria-label={t('actions.next')}
                  onClick={() =>
                    list.setQuery((current) => ({
                      ...current,
                      page: Math.min(lastPage, current.page + 1)
                    }))
                  }
                >
                  <Next size={16} />
                </button>
              </nav>
            </footer>
          </section>
        </>
      )}
    </div>
  )
}

export default function PartiesPage(): React.JSX.Element {
  return (
    <WorkspaceLayout
      requiredPermission={{
        code: PARTIES_UI_PERMISSIONS.VIEW,
        scope: 'TENANT'
      }}
    >
      {({ auth, workspace }) => {
        const identityKey = JSON.stringify([
          auth.identity.tenantId,
          auth.identity.userId,
          ...Object.values(PARTIES_UI_PERMISSIONS).map((code) =>
            hasNavigationPermission(workspace, { code, scope: 'TENANT' })
          ),
          workspace.activeBranchId,
          workspace.device.legalEntityId,
          workspace.branches.map((branch) => branch.legalEntityId).sort()
        ])
        return <PageContent key={identityKey} identityKey={identityKey} workspace={workspace} />
      }}
    </WorkspaceLayout>
  )
}
