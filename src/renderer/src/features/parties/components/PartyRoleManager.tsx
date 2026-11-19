import { useCallback, useEffect, useRef, useState } from 'react'
import { ShieldCheck, Plus, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  PARTY_ROLE_METHODS, PARTY_ROLE_TYPES, PARTY_ROLE_STATUSES,
  isCreatePartyRoleRequest, isUpdatePartyRoleRequest
} from '../../../../../shared/contracts/party-roles'
import type {
  PartyRoleType, PartyRoleStatus, PartyRoleRecord,
  PartyRoleListResult, CreatePartyRoleRequest,
  UpdatePartyRoleRequest, ChangePartyRoleStatusRequest,
  PartyRoleValues
} from '../../../../../shared/contracts/party-roles'
import type { PartyRecord } from '../../../../../shared/contracts/parties'
import { partiesErrorKey } from '../hooks/useParties'

interface Props {
  readonly party: PartyRecord
  readonly identityKey: string
  readonly canManage: boolean
  readonly canViewSensitive: boolean
  readonly canManageSensitive: boolean
}

interface Draft {
  roleType: PartyRoleType
  roleCode: string
  description: string
  internalNotes: string
  isPreferred: boolean
}

const initialDraft: Draft = {
  roleType: 'CUSTOMER', roleCode: '', description: '', internalNotes: '', isPreferred: false
}

const transitions: Record<PartyRoleStatus, readonly PartyRoleStatus[]> = {
  ACTIVE: ['SUSPENDED', 'INACTIVE'],
  SUSPENDED: ['ACTIVE', 'INACTIVE'],
  INACTIVE: ['ACTIVE', 'ARCHIVED'],
  ARCHIVED: []
}

const inputClass =
  'min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand'

const api = {
  list(partyId: string, status: PartyRoleStatus | 'ALL'): Promise<PartyRoleListResult> {
    return window.api.rpc.invoke<PartyRoleListResult>(PARTY_ROLE_METHODS.LIST, { partyId, status })
  },
  create(request: CreatePartyRoleRequest): Promise<PartyRoleRecord> {
    return window.api.rpc.invoke<PartyRoleRecord>(PARTY_ROLE_METHODS.CREATE, request)
  },
  update(request: UpdatePartyRoleRequest): Promise<PartyRoleRecord> {
    return window.api.rpc.invoke<PartyRoleRecord>(PARTY_ROLE_METHODS.UPDATE, request)
  },
  changeStatus(request: ChangePartyRoleStatusRequest): Promise<PartyRoleRecord> {
    return window.api.rpc.invoke<PartyRoleRecord>(PARTY_ROLE_METHODS.STATUS, request)
  }
}

function draftOf(row: PartyRoleRecord | null): Draft {
  return row ? {
    roleType: row.roleType,
    roleCode: row.roleCode ?? '',
    description: row.description ?? '',
    internalNotes: row.internalNotes ?? '',
    isPreferred: row.isPreferred
  } : { ...initialDraft }
}

function nullable(value: string): string | null { return value.trim() || null }

function valuesOf(draft: Draft, allowNotes: boolean): PartyRoleValues {
  return {
    roleCode: nullable(draft.roleCode),
    description: nullable(draft.description),
    ...(allowNotes ? { internalNotes: nullable(draft.internalNotes) } : {}),
    isPreferred: draft.isPreferred
  }
}

export default function PartyRoleManager({
  party, identityKey, canManage, canViewSensitive, canManageSensitive
}: Props): React.JSX.Element {
  const { t } = useTranslation('parties')
  const [roles, setRoles] = useState<readonly PartyRoleRecord[]>([])
  const [status, setStatus] = useState<PartyRoleStatus | 'ALL'>('ALL')
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editor, setEditor] = useState<'new' | PartyRoleRecord | null>(null)
  const [draft, setDraft] = useState<Draft>({ ...initialDraft })
  const busyRef = useRef(false)
  const refresh = useCallback(() => setRevision((previous) => previous + 1), [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    void api.list(party.id, 'ALL').then((result) => {
      if (cancelled) return
      if (!result || !Array.isArray(result.items) || result.items.length > 2 ||
        !result.items.every((role) => role && role.partyId === party.id &&
          PARTY_ROLE_TYPES.includes(role.roleType) && PARTY_ROLE_STATUSES.includes(role.status) &&
          Number.isSafeInteger(role.version) && role.version > 0)) {
        throw new Error('INVALID_PARTY_ROLE_RESPONSE')
      }
      setRoles(result.items)
    }).catch((caught: unknown) => {
      if (!cancelled) {
        setRoles([])
        setError(partiesErrorKey(caught))
      }
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [party.id, identityKey, revision])

  const privateParent = party.privacyLevel !== 'TENANT' || party.isSensitive
  const canWrite = canManage && !party.isSystemProtected &&
    !['BLOCKED', 'MERGED', 'ARCHIVED'].includes(party.status) &&
    (!privateParent || (canViewSensitive && canManageSensitive))
  const canUseNotes = canViewSensitive && canManageSensitive
  const canEdit = (role: PartyRoleRecord): boolean =>
    canWrite && !role.isSystemProtected && role.status !== 'ARCHIVED'
  const visibleRoles = roles.filter((role) => status === 'ALL' || role.status === status)
  const availableTypes = PARTY_ROLE_TYPES.filter((type) => !roles.some((role) => role.roleType === type))

  function openEditor(row: PartyRoleRecord | null): void {
    if (!canWrite || (row !== null && !canEdit(row))) return
    setEditor(row ?? 'new')
    setDraft(row ? draftOf(row) : { ...initialDraft, roleType: availableTypes[0] ?? 'CUSTOMER' })
    setError(null)
    setNotice(null)
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (editor === null || !canWrite || busyRef.current) return
    const values = valuesOf(draft, canUseNotes)
    let execute: () => Promise<PartyRoleRecord>
    if (editor === 'new') {
      if (!availableTypes.includes(draft.roleType)) { setError('errors.CONFLICT'); return }
      const request: CreatePartyRoleRequest = { partyId: party.id, roleType: draft.roleType, ...values }
      if (!isCreatePartyRoleRequest(request)) { setError('errors.INVALID_PAYLOAD'); return }
      execute = () => api.create(request)
    } else {
      const before = valuesOf(draftOf(editor), canUseNotes)
      const changes: Record<string, unknown> = {}
      for (const key of ['roleCode', 'description', 'internalNotes', 'isPreferred'] as const) {
        if (Object.hasOwn(values, key) && values[key] !== before[key]) changes[key] = values[key]
      }
      if (Object.keys(changes).length === 0) { setNotice('roles.messages.noChanges'); return }
      const request: UpdatePartyRoleRequest = {
        partyId: party.id, roleId: editor.id, version: editor.version,
        changes
      }
      if (!isUpdatePartyRoleRequest(request)) { setError('errors.INVALID_PAYLOAD'); return }
      execute = () => api.update(request)
    }
    busyRef.current = true
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      await execute()
      setEditor(null)
      setNotice(editor === 'new' ? 'roles.messages.created' : 'roles.messages.updated')
      refresh()
    } catch (caught: unknown) {
      setError(partiesErrorKey(caught))
    } finally {
      busyRef.current = false
      setSaving(false)
    }
  }

  async function changeStatus(role: PartyRoleRecord, next: PartyRoleStatus): Promise<void> {
    if (!canEdit(role) || !transitions[role.status].includes(next) || busyRef.current) return
    if (!window.confirm(t('roles.messages.confirmStatus', { status: t(`roles.statuses.${next}`) }))) return
    busyRef.current = true
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      await api.changeStatus({ partyId: party.id, roleId: role.id, version: role.version, status: next })
      setNotice('roles.messages.statusChanged')
      setEditor(null)
      refresh()
    } catch (caught: unknown) {
      setError(partiesErrorKey(caught))
    } finally {
      busyRef.current = false
      setSaving(false)
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-line bg-surface-secondary p-4 sm:p-5" aria-label={t('sections.roles')}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck size={19} className="text-brand" aria-hidden="true" />
          <h3 className="font-semibold text-content">{t('sections.roles')}</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={saving} onClick={refresh}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">
            <RefreshCw size={15} aria-hidden="true" />{t('actions.refresh')}
          </button>
          {canWrite && availableTypes.length > 0 && !loading && !error && (
            <button type="button" disabled={saving} onClick={() => openEditor(null)}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand px-3 text-xs font-semibold text-white disabled:opacity-50">
              <Plus size={15} aria-hidden="true" />{t('roles.actions.add')}
            </button>
          )}
        </div>
      </div>

      {error && <p role="alert" className="mb-3 text-sm text-danger">{t(error)}</p>}
      {notice && <p role="status" className="mb-3 text-sm text-content">{t(notice)}</p>}
      <p className="mb-4 text-xs text-content-secondary">{t('roles.messages.uniqueness')}</p>

      {editor && (
        <form onSubmit={(event) => void save(event)} className="mb-5 space-y-4 rounded-xl border border-line bg-surface p-4">
          <h4 className="font-semibold text-content">{t(editor === 'new' ? 'roles.actions.add' : 'roles.actions.edit')}</h4>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-content-secondary">{t('roles.fields.roleType')}</span>
              <select className={inputClass} disabled={editor !== 'new' || saving} value={draft.roleType}
                onChange={(event) => setDraft((current) => ({ ...current, roleType: event.target.value as PartyRoleType }))}>
                {(editor === 'new' ? availableTypes : [editor.roleType]).map((type) => (
                  <option key={type} value={type}>{t(`roles.types.${type}`)}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-content-secondary">{t('roles.fields.roleCode')}</span>
              <input className={inputClass} dir="ltr" maxLength={40} value={draft.roleCode}
                onChange={(event) => setDraft((current) => ({ ...current, roleCode: event.target.value.toUpperCase() }))} />
            </label>
            <label className="block space-y-1.5 sm:col-span-2">
              <span className="text-xs font-semibold text-content-secondary">{t('roles.fields.description')}</span>
              <textarea rows={2} maxLength={500} className={inputClass} value={draft.description}
                onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} />
            </label>
            {canUseNotes && (
              <label className="block space-y-1.5 sm:col-span-2">
                <span className="text-xs font-semibold text-content-secondary">{t('roles.fields.internalNotes')}</span>
                <textarea rows={2} maxLength={2000} className={inputClass} value={draft.internalNotes}
                  onChange={(event) => setDraft((current) => ({ ...current, internalNotes: event.target.value }))} />
              </label>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm text-content">
            <input type="checkbox" checked={draft.isPreferred} disabled={saving}
              onChange={(event) => setDraft((current) => ({ ...current, isPreferred: event.target.checked }))} />
            {t('roles.fields.isPreferred')}
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={saving || (editor === 'new' && availableTypes.length === 0)}
              className="min-h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">
              {t(saving ? 'roles.actions.saving' : 'roles.actions.save')}
            </button>
            <button type="button" disabled={saving} onClick={() => setEditor(null)}
              className="min-h-10 rounded-lg border border-line px-4 text-sm text-content disabled:opacity-50">
              {t('actions.cancel')}
            </button>
          </div>
        </form>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-xs text-content-secondary">
          {t('roles.fields.status')}
          <select className="min-h-9 rounded-lg border border-line bg-surface px-2 text-sm text-content" value={status}
            onChange={(event) => setStatus(event.target.value as PartyRoleStatus | 'ALL')}>
            <option value="ALL">{t('roles.statuses.ALL')}</option>
            {PARTY_ROLE_STATUSES.map((item) => <option key={item} value={item}>{t(`roles.statuses.${item}`)}</option>)}
          </select>
        </label>
        <span className="text-xs text-content-secondary">{t('roles.messages.total', { count: visibleRoles.length })}</span>
      </div>
      {loading && <p role="status" className="text-sm text-content-secondary">{t('roles.messages.loading')}</p>}
      {!loading && !error && visibleRoles.length === 0 && <p className="rounded-lg bg-surface p-4 text-sm text-content-secondary">{t('roles.messages.empty')}</p>}
      {!loading && visibleRoles.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {visibleRoles.map((role) => (
            <article key={role.id} className="rounded-xl border border-line bg-surface p-4">
              <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                <h4 className="font-semibold text-content">{t(`roles.types.${role.roleType}`)}</h4>
                <span className="rounded-md bg-surface-secondary px-2 py-1 text-xs text-content-secondary">
                  {t(`roles.statuses.${role.status}`)}
                </span>
              </div>
              {role.roleCode && <p className="mb-2 text-xs text-content-secondary" dir="ltr">{role.roleCode}</p>}
              {role.description && <p className="mb-2 whitespace-pre-wrap text-sm text-content-secondary">{role.description}</p>}
              {role.isPreferred && <p className="mb-2 text-xs text-brand">{t('roles.fields.isPreferred')}</p>}
              {canViewSensitive && role.internalNotes && <p className="mb-2 whitespace-pre-wrap text-xs text-content-secondary">{role.internalNotes}</p>}
              {role.isSystemProtected && <p className="mb-2 text-xs text-content-secondary">{t('roles.messages.protected')}</p>}
              <p className="mb-3 text-xs text-content-muted">{t('roles.fields.version')}: {role.version}</p>
              {canEdit(role) && (
                <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                  <button type="button" disabled={saving} onClick={() => openEditor(role)}
                    className="min-h-9 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">
                    {t('roles.actions.edit')}
                  </button>
                  {transitions[role.status].map((next) => (
                    <button key={next} type="button" disabled={saving}
                      onClick={() => void changeStatus(role, next)}
                      className="min-h-9 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">
                      {t(`roles.actions.to.${next}`)}
                    </button>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
