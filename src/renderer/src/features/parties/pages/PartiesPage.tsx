import { useEffect, useRef, useState } from 'react'
import { ContactRound, Plus, RefreshCw, Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  PARTY_OPERATIONAL_STATUSES,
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
import type { WorkspaceContextResult } from '../../../../../shared/contracts/workspace'
import { hasNavigationPermission } from '../../../app/navigation/registry'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { useSettings } from '../../settings/SettingsProvider'
import PartyForm from '../components/PartyForm'
import PartyContactManager from '../components/PartyContactManager'
import PartyAddressManager from '../components/PartyAddressManager'
import PartyRoleManager from '../components/PartyRoleManager'
import PartyRelationshipManager from '../components/PartyRelationshipManager'
import PartyAccountManager from '../components/PartyAccountManager'
import PartyCreditTermManager from '../components/PartyCreditTermManager'
import PartyLifecycleManager from '../components/PartyLifecycleManager'
import { ensurePartiesTranslations } from '../routes'
import { PARTIES_UI_PERMISSIONS } from '../navigation'
import {
  partiesApi,
  partiesErrorKey,
  useParties,
  usePartyMutation
} from '../hooks/useParties'

const inputClass =
  'min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand'

type Editor =
  | { readonly mode: 'create' }
  | { readonly mode: 'edit'; readonly party: PartyRecord }
  | null

const transitions: Record<PartyStatus, readonly PartyOperationalStatus[]> = {
  DRAFT: ['ACTIVE', 'INACTIVE'],
  ACTIVE: ['ON_HOLD', 'BLOCKED', 'INACTIVE'],
  ON_HOLD: ['ACTIVE', 'BLOCKED', 'INACTIVE'],
  BLOCKED: ['ON_HOLD', 'INACTIVE'],
  INACTIVE: ['ACTIVE'],
  MERGED: [],
  ARCHIVED: []
}

interface ContentProps {
  readonly identityKey: string
  readonly workspace: WorkspaceContextResult
}

function PageContent({ identityKey, workspace }: ContentProps): React.JSX.Element {
  const { t } = useTranslation('parties')
  const { snapshot } = useSettings()
  const configured = snapshot?.preferences.defaultPageSize ?? 25
  const pageSize = Number.isSafeInteger(configured)
    ? Math.max(1, Math.min(100, configured)) : 25

  const canManage = hasNavigationPermission(workspace, {
    code: PARTIES_UI_PERMISSIONS.MANAGE, scope: 'TENANT'
  })
  const canChangeStatus = hasNavigationPermission(workspace, {
    code: PARTIES_UI_PERMISSIONS.STATUS_MANAGE, scope: 'TENANT'
  })
  const canViewSensitive = hasNavigationPermission(workspace, {
    code: PARTIES_UI_PERMISSIONS.SENSITIVE_VIEW, scope: 'TENANT'
  })
  const canManageSensitive = hasNavigationPermission(workspace, {
    code: PARTIES_UI_PERMISSIONS.SENSITIVE_MANAGE, scope: 'TENANT'
  })

  const list = useParties(identityKey, {
    page: 1, pageSize, search: '', type: 'ALL', status: 'ALL'
  })
  const mutation = usePartyMutation(list.refresh)
  const [search, setSearch] = useState('')
  const [editor, setEditor] = useState<Editor>(null)
  const [selected, setSelected] = useState<PartyRecord | null>(null)
  const [inspecting, setInspecting] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [statusTarget, setStatusTarget] = useState<PartyOperationalStatus | ''>('')
  const detailSequence = useRef(0)

  useEffect(() => {
    list.setQuery((current) => current.pageSize === pageSize
      ? current : { ...current, page: 1, pageSize }
    )
  }, [pageSize, list.setQuery])

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      const normalized = search.trim()
      list.setQuery((current) => current.search === normalized
        ? current : { ...current, page: 1, search: normalized }
      )
    }, 300)
    return () => window.clearTimeout(timeout)
  }, [search, list.setQuery])

  async function openDetails(partyId: string): Promise<void> {
    const sequence = ++detailSequence.current
    setDetailError(null)
    setInspecting(true)
    setEditor(null)
    setStatusTarget('')
    try {
      const record = await partiesApi.get({ partyId })
      if (sequence !== detailSequence.current) return
      if (!record) {
        setSelected(null)
        setDetailError('errors.notFound')
        return
      }
      setSelected(record)
    } catch (caught: unknown) {
      if (sequence === detailSequence.current) {
        setSelected(null)
        setDetailError(partiesErrorKey(caught))
      }
    } finally {
      if (sequence === detailSequence.current) setInspecting(false)
    }
  }

  function closeDetails(): void {
    ++detailSequence.current
    setSelected(null)
    setDetailError(null)
    setInspecting(false)
    setStatusTarget('')
  }

  async function save(request: CreatePartyRequest | UpdatePartyRequest): Promise<void> {
    const creating = !('changes' in request)
    const result = await mutation.execute(() =>
      'changes' in request ? partiesApi.update(request) : partiesApi.create(request)
    )
    ++detailSequence.current
    setSelected(result)
    setEditor(null)
    setDetailError(null)
    setNotice(creating ? 'messages.created' : 'messages.saved')
  }

  async function changeStatus(): Promise<void> {
    if (!selected || !canChangeStatus || !statusTarget || mutation.saving) return
    if (!transitions[selected.status].includes(statusTarget)) return
    if ((selected.privacyLevel !== 'TENANT' || selected.isSensitive) &&
      !(canViewSensitive && canManageSensitive)) return
    if (!window.confirm(t('messages.confirmStatus'))) return
    setNotice(null)
    try {
      const updated = await mutation.execute(() => partiesApi.changeStatus({
        partyId: selected.id,
        version: selected.version,
        status: statusTarget
      }))
      setSelected(updated)
      setStatusTarget('')
      setNotice('messages.statusChanged')
    } catch {
      setStatusTarget('')
    }
  }

  function clearFilters(): void {
    setSearch('')
    list.setQuery((current) => ({
      ...current, page: 1, search: '', type: 'ALL', status: 'ALL'
    }))
  }

  const canEditSelected = !!selected && canManage &&
    !selected.isSystemProtected &&
    !['BLOCKED', 'MERGED', 'ARCHIVED'].includes(selected.status) &&
    ((selected.privacyLevel === 'TENANT' && !selected.isSensitive) ||
      (canViewSensitive && canManageSensitive))
  const availableStatuses = selected && !selected.isSystemProtected
    ? transitions[selected.status]
    : []
  const canSetSelectedStatus = !!selected && canChangeStatus &&
    availableStatuses.length > 0 &&
    ((selected.privacyLevel === 'TENANT' && !selected.isSensitive) ||
      (canViewSensitive && canManageSensitive))
  const lastPage = Math.max(1, Math.ceil(list.total / list.query.pageSize))

  const details: ReadonlyArray<{ label: string; value: string | null }> = selected ? [
    { label: 'fields.code', value: selected.code },
    { label: 'fields.type', value: t(`types.${selected.type}`) },
    { label: 'fields.status', value: t(`statuses.${selected.status}`) },
    { label: 'fields.verificationStatus', value: t(`verification.${selected.verificationStatus}`) },
    { label: 'fields.privacyLevel', value: t(`privacy.${selected.privacyLevel}`) },
    { label: 'fields.displayName', value: selected.displayName },
    { label: 'fields.shortName', value: selected.shortName },
    { label: 'fields.legalName', value: selected.legalName },
    ...(selected.type === 'PERSON' ? [
      { label: 'fields.firstName', value: selected.firstName },
      { label: 'fields.middleName', value: selected.middleName },
      { label: 'fields.lastName', value: selected.lastName },
      { label: 'fields.preferredName', value: selected.preferredName }
    ] : [
      { label: 'fields.tradingName', value: selected.tradingName },
      { label: 'fields.organizationType', value: selected.organizationType }
    ]),
    { label: 'fields.countryCode', value: selected.countryCode },
    { label: 'fields.preferredLocale', value: selected.preferredLocale },
    { label: 'fields.preferredCurrencyCode', value: selected.preferredCurrencyCode },
    { label: 'fields.description', value: selected.description },
    ...(selected.sensitiveDetailsVisible ? [
      { label: 'fields.organizationRegistrationNumber', value: selected.organizationRegistrationNumber },
      { label: 'fields.taxIdentificationNumber', value: selected.taxIdentificationNumber },
      { label: 'fields.externalReference', value: selected.externalReference },
      { label: 'fields.internalNotes', value: selected.internalNotes }
    ] : [])
  ] : []

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <ContactRound size={24} aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-content">{t('title')}</h1>
            <p className="mt-2 text-sm leading-7 text-content-secondary">{t('subtitle')}</p>
          </div>
        </div>
        {canManage && (
          <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white"
            onClick={() => { setEditor({ mode: 'create' }); setNotice(null); mutation.clearError() }}>
            <Plus size={18} aria-hidden="true" />{t('actions.new')}
          </button>
        )}
      </header>

      {notice && <p role="status" className="rounded-xl border border-line bg-surface p-4 text-sm text-content">{t(notice)}</p>}
      {mutation.error && <p role="alert" className="rounded-xl border border-line bg-surface p-4 text-sm text-danger">{t(mutation.error)}</p>}
      {detailError && <p role="alert" className="rounded-xl border border-line bg-surface p-4 text-sm text-danger">{t(detailError)}</p>}

      {editor && (
        <section className="rounded-2xl border border-line bg-surface p-4 sm:p-6" aria-label={t('sections.editor')}>
          <h2 className="mb-5 text-lg font-bold text-content">{t(editor.mode === 'create' ? 'actions.new' : 'actions.edit')}</h2>
          <PartyForm
            key={editor.mode === 'create' ? 'create' : `${editor.party.id}:${editor.party.version}`}
            party={editor.mode === 'edit' ? editor.party : null}
            canViewSensitive={canViewSensitive}
            canManageSensitive={canManageSensitive}
            saving={mutation.saving}
            onSave={save}
            onCancel={() => setEditor(null)}
          />
        </section>
      )}

      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5" aria-label={t('sections.filters')}>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <label className="block xl:col-span-2">
            <span className="mb-2 block text-xs font-semibold text-content-secondary">{t('actions.search')}</span>
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-muted" size={17} aria-hidden="true" />
              <input className={`${inputClass} ps-10`} type="search" maxLength={120}
                value={search} onChange={(event) => setSearch(event.target.value)}
                placeholder={t('messages.searchPlaceholder')} />
            </div>
          </label>
          <label className="block">
            <span className="mb-2 block text-xs font-semibold text-content-secondary">{t('fields.type')}</span>
            <select className={inputClass} value={list.query.type ?? 'ALL'}
              onChange={(event) => list.setQuery((current) => ({ ...current, page: 1, type: event.target.value as PartyType | 'ALL' }))}>
              <option value="ALL">{t('types.ALL')}</option>
              {PARTY_TYPES.map((type) => <option key={type} value={type}>{t(`types.${type}`)}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-2 block text-xs font-semibold text-content-secondary">{t('fields.status')}</span>
            <select className={inputClass} value={list.query.status ?? 'ALL'}
              onChange={(event) => list.setQuery((current) => ({ ...current, page: 1, status: event.target.value as PartyStatus | 'ALL' }))}>
              <option value="ALL">{t('statuses.ALL')}</option>
              {PARTY_STATUSES.map((status) => <option key={status} value={status}>{t(`statuses.${status}`)}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={clearFilters} className="min-h-10 rounded-xl border border-line px-4 text-sm text-content">{t('actions.clear')}</button>
          <button type="button" onClick={list.refresh} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line px-4 text-sm text-content">
            <RefreshCw size={16} aria-hidden="true" />{t('actions.refresh')}
          </button>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-line bg-surface" aria-label={t('sections.list')}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-start text-sm">
            <thead className="bg-surface-secondary text-xs text-content-secondary">
              <tr>
                <th scope="col" className="p-4 text-start font-semibold">{t('fields.code')}</th>
                <th scope="col" className="p-4 text-start font-semibold">{t('fields.displayName')}</th>
                <th scope="col" className="p-4 text-start font-semibold">{t('fields.type')}</th>
                <th scope="col" className="p-4 text-start font-semibold">{t('fields.status')}</th>
                <th scope="col" className="p-4 text-start font-semibold">{t('fields.version')}</th>
                <th scope="col" className="p-4 text-start font-semibold">{t('sections.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.items.map((party) => (
                <tr key={party.id} className="align-top">
                  <td className="p-4 font-medium text-content" dir="ltr">{party.code}</td>
                  <td className="p-4 text-content">{party.displayName}</td>
                  <td className="p-4 text-content-secondary">{t(`types.${party.type}`)}</td>
                  <td className="p-4 text-content-secondary">{t(`statuses.${party.status}`)}</td>
                  <td className="p-4 text-content-secondary">{party.version}</td>
                  <td className="p-4">
                    <button type="button" className="min-h-10 rounded-lg border border-line px-3 text-xs font-semibold text-content"
                      onClick={() => void openDetails(party.id)}>
                      {t('actions.view')}
                    </button>
                  </td>
                </tr>
              ))}
              {!list.loading && !list.error && list.items.length === 0 && (
                <tr><td colSpan={6} className="p-8 text-center text-content-secondary">{t('messages.empty')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {list.loading && <p role="status" className="p-4 text-sm text-content-secondary">{t('messages.loading')}</p>}
        {list.error && <p role="alert" className="p-4 text-sm text-danger">{t(list.error)}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-4">
          <span className="text-xs text-content-secondary">{t('pagination.total', { count: list.total })}</span>
          <div className="flex items-center gap-3">
            <button type="button" className="min-h-10 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50"
              disabled={list.loading || list.query.page <= 1}
              onClick={() => list.setQuery((current) => ({ ...current, page: Math.max(1, current.page - 1) }))}>
              {t('actions.previous')}
            </button>
            <span className="text-xs text-content-secondary">{t('pagination.page', { page: list.query.page, total: lastPage })}</span>
            <button type="button" className="min-h-10 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50"
              disabled={list.loading || list.query.page >= lastPage}
              onClick={() => list.setQuery((current) => ({ ...current, page: Math.min(lastPage, current.page + 1) }))}>
              {t('actions.next')}
            </button>
          </div>
        </div>
      </section>

      {(selected || inspecting) && (
        <section className="rounded-2xl border border-line bg-surface p-4 sm:p-6" aria-label={t('sections.details')}>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-content">{t('sections.details')}</h2>
            <div className="flex flex-wrap items-center gap-2">
              {selected && (
                <button type="button" onClick={() => void openDetails(selected.id)} disabled={inspecting}
                  className="flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">
                  <RefreshCw size={16} aria-hidden="true" />{t('actions.refreshDetails')}
                </button>
              )}
              <button type="button" onClick={closeDetails} aria-label={t('actions.close')}
                className="flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 text-xs text-content">
                <X size={16} aria-hidden="true" />{t('actions.close')}
              </button>
            </div>
          </div>
          {inspecting && <p role="status" className="text-sm text-content-secondary">{t('messages.loading')}</p>}
          {selected && !inspecting && (
            <>
              <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {details.filter((item) => item.value !== null && item.value !== '').map((item) => (
                  <div key={item.label} className="min-w-0 rounded-xl bg-surface-secondary p-3">
                    <dt className="text-xs font-semibold text-content-secondary">{t(item.label)}</dt>
                    <dd className="mt-2 break-words whitespace-pre-wrap text-sm text-content">{item.value}</dd>
                  </div>
                ))}
              </dl>
              <PartyContactManager
                key={`${identityKey}:${selected.id}`}
                party={selected}
                identityKey={identityKey}
                canManage={canManage}
                canViewSensitive={canViewSensitive}
                canManageSensitive={canManageSensitive}
              />
              <PartyAddressManager
                key={`${identityKey}:${selected.id}:addresses`}
                party={selected}
                identityKey={identityKey}
                canManage={canManage}
                canViewSensitive={canViewSensitive}
                canManageSensitive={canManageSensitive}
              />
              <PartyRoleManager
                key={`${identityKey}:${selected.id}:roles`}
                party={selected}
                identityKey={identityKey}
                canManage={canManage}
                canViewSensitive={canViewSensitive}
                canManageSensitive={canManageSensitive}
              />
              <PartyRelationshipManager
                key={`${identityKey}:${selected.id}:relationships`}
                party={selected}
                identityKey={identityKey}
                canManage={canManage}
                canViewSensitive={canViewSensitive}
                canManageSensitive={canManageSensitive}
              />
              <PartyAccountManager
                key={`${identityKey}:${selected.id}:accounts`}
                party={selected}
                identityKey={identityKey}
                legalEntityIds={Array.from(new Set([
                  ...workspace.branches.map((branch) => branch.legalEntityId),
                  workspace.device.legalEntityId
                ].filter((id): id is string => typeof id === 'string' && id.length > 0)))}
                canManage={canManage}
                canViewSensitive={canViewSensitive}
                canManageSensitive={canManageSensitive}
              />
              <PartyCreditTermManager
                key={`${identityKey}:${selected.id}:creditTerms`}
                party={selected}
                identityKey={identityKey}
                canManage={canManage}
                canViewSensitive={canViewSensitive}
                canManageSensitive={canManageSensitive}
              />
              <PartyLifecycleManager
                key={`${identityKey}:${selected.id}:lifecycle`}
                party={selected}
                identityKey={identityKey}
                canManage={canManage}
                canChangeStatus={canChangeStatus}
                canViewSensitive={canViewSensitive}
                canManageSensitive={canManageSensitive}
                onUpdated={() => { list.refresh(); void openDetails(selected.id) }}
              />
              {!selected.sensitiveDetailsVisible && (
                <p className="mt-4 text-xs text-content-secondary">{t('messages.restrictedDetails')}</p>
              )}
              <div className="mt-5 flex flex-wrap items-end gap-3">
                {canEditSelected && (
                  <button type="button" className="min-h-11 rounded-xl bg-brand px-5 text-sm font-semibold text-white"
                    onClick={() => { setEditor({ mode: 'edit', party: selected }); setNotice(null); mutation.clearError() }}>
                    {t('actions.edit')}
                  </button>
                )}
                {canSetSelectedStatus && (
                  <>
                    <label className="block min-w-[200px] flex-1 sm:max-w-xs">
                      <span className="mb-2 block text-xs font-semibold text-content-secondary">{t('actions.changeStatus')}</span>
                      <select className={inputClass} value={statusTarget} disabled={mutation.saving}
                        onChange={(event) => setStatusTarget(event.target.value as PartyOperationalStatus | '')}>
                        <option value="">{t('messages.selectStatus')}</option>
                        {availableStatuses.filter((status) => PARTY_OPERATIONAL_STATUSES.includes(status)).map((status) => (
                          <option key={status} value={status}>{t(`statuses.${status}`)}</option>
                        ))}
                      </select>
                    </label>
                    <button type="button" disabled={!statusTarget || mutation.saving}
                      className="min-h-11 rounded-xl border border-line px-5 text-sm font-semibold text-content disabled:opacity-50"
                      onClick={() => void changeStatus()}>
                      {t('actions.apply')}
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  )
}

export default function PartiesPage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    ensurePartiesTranslations()
    setReady(true)
  }, [])
  if (!ready) return null

  return (
    <WorkspaceLayout requiredPermission={{
      code: PARTIES_UI_PERMISSIONS.VIEW, scope: 'TENANT'
    }}>
      {({ auth, workspace }) => (
        <PageContent
          key={`${auth.identity.tenantId}:${auth.identity.userId}`}
          identityKey={`${auth.identity.tenantId}:${auth.identity.userId}`}
          workspace={workspace}
        />
      )}
    </WorkspaceLayout>
  )
}
