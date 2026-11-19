import { useCallback, useEffect, useRef, useState } from 'react'
import { GitBranch, Plus, RefreshCw, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  PARTY_RELATIONSHIP_METHODS, PARTY_RELATIONSHIP_TYPES, PARTY_RELATIONSHIP_STATUSES,
  isCreatePartyRelationshipRequest, isUpdatePartyRelationshipRequest
} from '../../../../../shared/contracts/party-relationships'
import type {
  PartyRelationshipType, PartyRelationshipStatus, PartyRelationshipDirection,
  PartyRelationshipRecord, PartyRelationshipListResult, PartyRelationshipValues,
  CreatePartyRelationshipRequest, UpdatePartyRelationshipRequest,
  ChangePartyRelationshipStatusRequest
} from '../../../../../shared/contracts/party-relationships'
import type { PartyRecord } from '../../../../../shared/contracts/parties'
import { partiesApi, partiesErrorKey } from '../hooks/useParties'

interface Props {
  readonly party: PartyRecord
  readonly identityKey: string
  readonly canManage: boolean
  readonly canViewSensitive: boolean
  readonly canManageSensitive: boolean
}
interface Draft {
  relationshipType: PartyRelationshipType
  targetPartyId: string
  relationshipCode: string
  description: string
  internalNotes: string
  sourceReference: string
  supportingDocumentReference: string
  validFrom: string
  validUntil: string
}
const TYPES = PARTY_RELATIONSHIP_TYPES
const STATUSES = PARTY_RELATIONSHIP_STATUSES
const transitions: Record<PartyRelationshipStatus, readonly PartyRelationshipStatus[]> = {
  ACTIVE: ['SUSPENDED', 'ENDED', 'REVOKED'],
  SUSPENDED: ['ACTIVE', 'ENDED', 'REVOKED'],
  ENDED: [], REVOKED: []
}
const fieldClass = 'min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand'
function today(): string { return new Date().toISOString().slice(0, 10) }
function blank(): Draft {
  return {
    relationshipType: 'RELATED_PARTY', targetPartyId: '', relationshipCode: '',
    description: '', internalNotes: '', sourceReference: '', supportingDocumentReference: '',
    validFrom: today(), validUntil: ''
  }
}
function fromRow(row: PartyRelationshipRecord): Draft {
  return {
    relationshipType: row.relationshipType, targetPartyId: row.targetPartyId,
    relationshipCode: row.relationshipCode ?? '', description: row.description ?? '',
    internalNotes: row.internalNotes ?? '', sourceReference: row.sourceReference ?? '',
    supportingDocumentReference: row.supportingDocumentReference ?? '',
    validFrom: row.validFrom.slice(0, 10), validUntil: row.validUntil?.slice(0, 10) ?? ''
  }
}
function nullable(value: string): string | null { return value.trim() || null }
function valuesOf(draft: Draft, allowSensitive: boolean): PartyRelationshipValues {
  return {
    relationshipCode: nullable(draft.relationshipCode), description: nullable(draft.description),
    ...(allowSensitive ? {
      internalNotes: nullable(draft.internalNotes), sourceReference: nullable(draft.sourceReference),
      supportingDocumentReference: nullable(draft.supportingDocumentReference)
    } : {}),
    validFrom: new Date(`${draft.validFrom}T00:00:00.000Z`).toISOString(),
    validUntil: draft.validUntil ? new Date(`${draft.validUntil}T23:59:59.999Z`).toISOString() : null
  }
}
const api = {
  list(partyId: string, page: number, status: PartyRelationshipStatus | 'ALL', direction: PartyRelationshipDirection): Promise<PartyRelationshipListResult> {
    return window.api.rpc.invoke<PartyRelationshipListResult>(PARTY_RELATIONSHIP_METHODS.LIST, {
      partyId, page, pageSize: 10, status, direction
    })
  },
  create(request: CreatePartyRelationshipRequest): Promise<PartyRelationshipRecord> {
    return window.api.rpc.invoke<PartyRelationshipRecord>(PARTY_RELATIONSHIP_METHODS.CREATE, request)
  },
  update(request: UpdatePartyRelationshipRequest): Promise<PartyRelationshipRecord> {
    return window.api.rpc.invoke<PartyRelationshipRecord>(PARTY_RELATIONSHIP_METHODS.UPDATE, request)
  },
  changeStatus(request: ChangePartyRelationshipStatusRequest): Promise<PartyRelationshipRecord> {
    return window.api.rpc.invoke<PartyRelationshipRecord>(PARTY_RELATIONSHIP_METHODS.STATUS, request)
  }
}

export default function PartyRelationshipManager({
  party, identityKey, canManage, canViewSensitive, canManageSensitive
}: Props): React.JSX.Element {
  const { t } = useTranslation('parties')
  const [items, setItems] = useState<readonly PartyRelationshipRecord[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [status, setStatus] = useState<PartyRelationshipStatus | 'ALL'>('ALL')
  const [direction, setDirection] = useState<PartyRelationshipDirection>('ALL')
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editor, setEditor] = useState<'new' | PartyRelationshipRecord | null>(null)
  const [draft, setDraft] = useState<Draft>(blank)
  const [targetSearch, setTargetSearch] = useState('')
  const [targets, setTargets] = useState<readonly PartyRecord[]>([])
  const [targetLoading, setTargetLoading] = useState(false)
  const [targetError, setTargetError] = useState<string | null>(null)
  const busyRef = useRef(false)
  const refresh = useCallback(() => setRevision((prev) => prev + 1), [])
  const privateParent = party.privacyLevel !== 'TENANT' || party.isSensitive
  const canWrite = canManage && !party.isSystemProtected &&
    !['BLOCKED', 'MERGED', 'ARCHIVED'].includes(party.status) &&
    (!privateParent || (canViewSensitive && canManageSensitive))
  const canCreate = canWrite && party.status === 'ACTIVE'
  const canUseSensitive = canViewSensitive && canManageSensitive

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    void api.list(party.id, page, status, direction).then((result) => {
      if (cancelled) return
      if (!result || !Array.isArray(result.items) || !Number.isSafeInteger(result.total) ||
        result.total < 0 || result.page !== page || result.pageSize !== 10 ||
        result.items.length > 10 || !result.items.every((entry) =>
          entry && (entry.sourcePartyId === party.id || entry.targetPartyId === party.id) &&
          TYPES.includes(entry.relationshipType) && STATUSES.includes(entry.status) &&
          Number.isSafeInteger(entry.version) && entry.version > 0)) {
        throw new Error('INVALID_PARTY_RELATIONSHIP_RESPONSE')
      }
      setItems(result.items)
      setTotal(result.total)
    }).catch((caught: unknown) => {
      if (!cancelled) { setItems([]); setTotal(0); setError(partiesErrorKey(caught)) }
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [party.id, identityKey, page, status, direction, revision])

  useEffect(() => {
    if (editor !== 'new' || !canCreate) return
    let cancelled = false
    const search = targetSearch.trim()
    setTargetLoading(true)
    setTargetError(null)
    const timer = window.setTimeout(() => {
      void partiesApi.list({ page: 1, pageSize: 30, search, status: 'ACTIVE', type: 'ALL' })
        .then((result) => {
          if (cancelled) return
          if (!result || !Array.isArray(result.items)) throw new Error('INVALID_PARTY_TARGET_RESPONSE')
          setTargets(result.items.filter((item) => item.id !== party.id && item.status === 'ACTIVE'))
        }).catch((caught: unknown) => {
          if (!cancelled) { setTargets([]); setTargetError(partiesErrorKey(caught)) }
        }).finally(() => { if (!cancelled) setTargetLoading(false) })
    }, 300)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [party.id, identityKey, targetSearch, editor, canCreate])

  function openEditor(row: PartyRelationshipRecord | null): void {
    if (!canWrite || (row === null && !canCreate)) return
    if (row !== null && (row.status === 'ENDED' || row.status === 'REVOKED')) return
    setEditor(row ?? 'new')
    setDraft(row ? fromRow(row) : blank())
    setTargetSearch('')
    setTargets([])
    setError(null)
    setNotice(null)
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!editor || !canWrite || busyRef.current) return
    if (!draft.validFrom || !Number.isFinite(Date.parse(`${draft.validFrom}T00:00:00Z`)) ||
      (draft.validUntil && (!Number.isFinite(Date.parse(`${draft.validUntil}T23:59:59Z`)) || draft.validUntil < draft.validFrom))) {
      setError('errors.INVALID_PAYLOAD'); return
    }
    const values = valuesOf(draft, canUseSensitive)
    let execute: () => Promise<PartyRelationshipRecord>
    if (editor === 'new') {
      if (!canCreate || !targets.some((target) => target.id === draft.targetPartyId)) {
        setError('relationships.messages.selectTarget'); return
      }
      const request: CreatePartyRelationshipRequest = {
        ...values, sourcePartyId: party.id, targetPartyId: draft.targetPartyId,
        relationshipType: draft.relationshipType
      }
      if (!isCreatePartyRelationshipRequest(request)) { setError('errors.INVALID_PAYLOAD'); return }
      execute = () => api.create(request)
    } else {
      const before = valuesOf(fromRow(editor), canUseSensitive)
      const changes: Record<string, unknown> = {}
      for (const key of ['relationshipCode', 'description', 'internalNotes',
        'sourceReference', 'supportingDocumentReference', 'validFrom', 'validUntil'] as const) {
        if (Object.hasOwn(values, key) && values[key] !== before[key]) changes[key] = values[key]
      }
      if (Object.keys(changes).length === 0) { setNotice('relationships.messages.noChanges'); return }
      const request: UpdatePartyRelationshipRequest = {
        partyId: party.id, relationshipId: editor.id, version: editor.version, changes
      }
      if (!isUpdatePartyRelationshipRequest(request)) { setError('errors.INVALID_PAYLOAD'); return }
      execute = () => api.update(request)
    }
    busyRef.current = true
    setSaving(true); setError(null); setNotice(null)
    try {
      await execute()
      setEditor(null)
      setNotice(editor === 'new' ? 'relationships.messages.created' : 'relationships.messages.updated')
      refresh()
    } catch (caught: unknown) {
      setError(partiesErrorKey(caught))
    } finally { busyRef.current = false; setSaving(false) }
  }

  async function changeStatus(row: PartyRelationshipRecord, next: PartyRelationshipStatus): Promise<void> {
    if (!canWrite || !transitions[row.status].includes(next) || busyRef.current) return
    if (!window.confirm(t('relationships.messages.confirmStatus', { status: t(`relationships.statuses.${next}`) }))) return
    busyRef.current = true; setSaving(true); setError(null); setNotice(null)
    try {
      await api.changeStatus({ partyId: party.id, relationshipId: row.id, version: row.version, status: next })
      setEditor(null)
      setNotice('relationships.messages.statusChanged')
      refresh()
    } catch (caught: unknown) { setError(partiesErrorKey(caught)) }
    finally { busyRef.current = false; setSaving(false) }
  }

  const pages = Math.max(1, Math.ceil(total / 10))
  return (
    <section className="mt-6 rounded-2xl border border-line bg-surface-secondary p-4 sm:p-5" aria-label={t('sections.relationships')}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <GitBranch size={19} className="text-brand" aria-hidden="true" />
          <h3 className="font-semibold text-content">{t('sections.relationships')}</h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={saving} onClick={refresh}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">
            <RefreshCw size={15} aria-hidden="true" />{t('actions.refresh')}
          </button>
          {canCreate && (
            <button type="button" disabled={saving} onClick={() => openEditor(null)}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand px-3 text-xs font-semibold text-white disabled:opacity-50">
              <Plus size={15} aria-hidden="true" />{t('relationships.actions.add')}
            </button>
          )}
        </div>
      </div>
      <p className="mb-4 text-xs text-content-secondary">{t('relationships.messages.guidance')}</p>
      {error && <p role="alert" className="mb-3 text-sm text-danger">{t(error)}</p>}
      {notice && <p role="status" className="mb-3 text-sm text-content">{t(notice)}</p>}
      {editor && (
        <form onSubmit={(event) => void save(event)} className="mb-5 space-y-4 rounded-xl border border-line bg-surface p-4">
          <h4 className="font-semibold text-content">{t(editor === 'new' ? 'relationships.actions.add' : 'relationships.actions.edit')}</h4>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-content-secondary">{t('relationships.fields.relationshipType')}</span>
              <select className={fieldClass} disabled={editor !== 'new' || saving} value={draft.relationshipType}
                onChange={(event) => setDraft((current) => ({ ...current, relationshipType: event.target.value as PartyRelationshipType }))}>
                {(editor === 'new' ? TYPES : [editor.relationshipType]).map((type) =>
                  <option key={type} value={type}>{t(`relationships.types.${type}`)}</option>)}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-content-secondary">{t('relationships.fields.relationshipCode')}</span>
              <input className={fieldClass} dir="ltr" maxLength={40} value={draft.relationshipCode}
                onChange={(event) => setDraft((current) => ({ ...current, relationshipCode: event.target.value.toUpperCase() }))} />
            </label>
            {editor === 'new' ? (
              <div className="space-y-2 sm:col-span-2">
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-content-secondary">{t('relationships.fields.targetParty')}</span>
                  <span className="relative block">
                    <Search size={16} className="pointer-events-none absolute start-3 top-3 text-content-muted" aria-hidden="true" />
                    <input className={`${fieldClass} ps-10`} maxLength={120} value={targetSearch}
                      onChange={(event) => { setTargetSearch(event.target.value); setTargets([]); setDraft((current) => ({ ...current, targetPartyId: '' })) }}
                      placeholder={t('relationships.messages.searchTargets')} />
                  </span>
                </label>
                {targetLoading && <p role="status" className="text-xs text-content-secondary">{t('relationships.messages.searching')}</p>}
                {targetError && <p role="alert" className="text-xs text-danger">{t(targetError)}</p>}
                <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-line bg-surface-secondary p-2">
                  {targets.map((target) => (
                    <button key={target.id} type="button" disabled={saving}
                      onClick={() => setDraft((current) => ({ ...current, targetPartyId: target.id }))}
                      aria-pressed={draft.targetPartyId === target.id}
                      className={`block w-full rounded-lg px-3 py-2 text-start text-xs text-content ${draft.targetPartyId === target.id ? 'bg-brand-soft font-semibold text-brand' : 'hover:bg-surface'}`}>
                      {target.displayName} ({target.code})
                    </button>
                  ))}
                  {!targetLoading && targets.length === 0 && <p className="p-2 text-xs text-content-secondary">{t('relationships.messages.noTargets')}</p>}
                </div>
              </div>
            ) : (
              <div className="self-end rounded-lg bg-surface-secondary p-3 text-xs text-content-secondary">
                {t('relationships.fields.targetParty')}: {editor.targetPartyName} ({editor.targetPartyCode})
              </div>
            )}
            <label className="block space-y-1.5 sm:col-span-2">
              <span className="text-xs font-semibold text-content-secondary">{t('relationships.fields.description')}</span>
              <textarea className={fieldClass} rows={2} maxLength={1000} value={draft.description}
                onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-content-secondary">{t('relationships.fields.validFrom')}</span>
              <input type="date" required className={fieldClass} value={draft.validFrom}
                onChange={(event) => setDraft((current) => ({ ...current, validFrom: event.target.value }))} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-content-secondary">{t('relationships.fields.validUntil')}</span>
              <input type="date" className={fieldClass} value={draft.validUntil}
                onChange={(event) => setDraft((current) => ({ ...current, validUntil: event.target.value }))} />
            </label>
            {canUseSensitive && (
              <>
                {(['internalNotes', 'sourceReference', 'supportingDocumentReference'] as const).map((key) => (
                  <label key={key} className="block space-y-1.5 sm:col-span-2">
                    <span className="text-xs font-semibold text-content-secondary">{t(`relationships.fields.${key}`)}</span>
                    <textarea className={fieldClass} rows={2} maxLength={key === 'internalNotes' ? 2000 : 200}
                      value={draft[key]}
                      onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} />
                  </label>
                ))}
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={saving || (editor === 'new' && !draft.targetPartyId)}
              className="min-h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">
              {t(saving ? 'relationships.actions.saving' : 'relationships.actions.save')}
            </button>
            <button type="button" disabled={saving} onClick={() => setEditor(null)}
              className="min-h-10 rounded-lg border border-line px-4 text-sm text-content disabled:opacity-50">
              {t('actions.cancel')}
            </button>
          </div>
        </form>
      )}
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-content-secondary">{t('relationships.fields.direction')}</span>
          <select className={fieldClass} value={direction}
            onChange={(event) => { setDirection(event.target.value as PartyRelationshipDirection); setPage(1) }}>
            {(['ALL', 'OUTGOING', 'INCOMING'] as const).map((value) => (
              <option key={value} value={value}>{t(`relationships.directions.${value}`)}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-content-secondary">{t('relationships.fields.status')}</span>
          <select className={fieldClass} value={status}
            onChange={(event) => { setStatus(event.target.value as PartyRelationshipStatus | 'ALL'); setPage(1) }}>
            <option value="ALL">{t('relationships.statuses.ALL')}</option>
            {STATUSES.map((item) => <option key={item} value={item}>{t(`relationships.statuses.${item}`)}</option>)}
          </select>
        </label>
      </div>
      {loading && <p role="status" className="text-sm text-content-secondary">{t('relationships.messages.loading')}</p>}
      {!loading && !error && items.length === 0 && <p className="rounded-lg bg-surface p-4 text-sm text-content-secondary">{t('relationships.messages.empty')}</p>}
      {!loading && items.length > 0 && (
        <div className="grid gap-3 xl:grid-cols-2">
          {items.map((row) => (
            <article key={row.id} className="rounded-xl border border-line bg-surface p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold text-content">{t(`relationships.types.${row.relationshipType}`)}</h4>
                <span className="rounded-lg bg-surface-secondary px-2 py-1 text-xs text-content-secondary">{t(`relationships.statuses.${row.status}`)}</span>
              </div>
              <p className="break-words text-sm text-content">{row.sourcePartyName} ({row.sourcePartyCode})</p>
              <p className="text-xs text-content-secondary">{t('relationships.messages.connects')}</p>
              <p className="mb-2 break-words text-sm text-content">{row.targetPartyName} ({row.targetPartyCode})</p>
              {row.relationshipCode && <p className="text-xs text-content-secondary" dir="ltr">{row.relationshipCode}</p>}
              {row.description && <p className="mt-2 whitespace-pre-wrap text-sm text-content-secondary">{row.description}</p>}
              <p className="mt-2 text-xs text-content-muted">{t('relationships.fields.validFrom')}: {row.validFrom.slice(0, 10)}</p>
              {row.validUntil && <p className="text-xs text-content-muted">{t('relationships.fields.validUntil')}: {row.validUntil.slice(0, 10)}</p>}
              {row.isVerified && <p className="text-xs text-brand">{t('relationships.messages.verified')}</p>}
              {canViewSensitive && row.internalNotes && <p className="mt-2 whitespace-pre-wrap text-xs text-content-secondary">{row.internalNotes}</p>}
              {canViewSensitive && row.sourceReference && <p className="mt-2 break-words text-xs text-content-secondary">{t('relationships.fields.sourceReference')}: {row.sourceReference}</p>}
              {canViewSensitive && row.supportingDocumentReference && <p className="mt-2 break-words text-xs text-content-secondary">{t('relationships.fields.supportingDocumentReference')}: {row.supportingDocumentReference}</p>}
              <p className="mt-2 text-xs text-content-muted">{t('fields.version')}: {row.version}</p>
              {canWrite && transitions[row.status].length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                  <button type="button" disabled={saving} onClick={() => openEditor(row)}
                    className="min-h-9 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">
                    {t('relationships.actions.edit')}
                  </button>
                  {transitions[row.status].map((next) => (
                    <button key={next} type="button" disabled={saving}
                      onClick={() => void changeStatus(row, next)}
                      className="min-h-9 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">
                      {t(`relationships.actions.to.${next}`)}
                    </button>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-content-secondary">
        <span>{t('relationships.messages.total', { count: total })}</span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={loading || page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}
            className="min-h-9 rounded-lg border border-line px-3 disabled:opacity-50">{t('actions.previous')}</button>
          <span>{t('pagination.page', { page, total: pages })}</span>
          <button type="button" disabled={loading || page >= pages} onClick={() => setPage((value) => value + 1)}
            className="min-h-9 rounded-lg border border-line px-3 disabled:opacity-50">{t('actions.next')}</button>
        </div>
      </div>
    </section>
  )
}
