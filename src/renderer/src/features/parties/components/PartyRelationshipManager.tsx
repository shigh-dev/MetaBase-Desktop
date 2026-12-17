// src/renderer/src/features/parties/components/PartyRelationshipManager.tsx

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'

import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  RefreshCw,
  Search
} from 'lucide-react'

import { useTranslation } from 'react-i18next'

import {
  PARTY_RELATIONSHIP_METHODS,
  PARTY_RELATIONSHIP_TYPES,
  PARTY_RELATIONSHIP_STATUSES,
  PARTY_RELATIONSHIP_DIRECTIONS,
  isCreatePartyRelationshipRequest,
  isUpdatePartyRelationshipRequest
} from '../../../../../shared/contracts/party-relationships'

import type {
  PartyRelationshipType,
  PartyRelationshipStatus,
  PartyRelationshipDirection,
  PartyRelationshipRecord,
  PartyRelationshipListResult,
  PartyRelationshipValues
} from '../../../../../shared/contracts/party-relationships'

import { PARTIES_METHODS } from '../../../../../shared/contracts/parties'

import type { PartyRecord, PartyListResult } from '../../../../../shared/contracts/parties'

import {
  PartyField,
  PartyFormActions,
  partyInputClass,
  partyButtonClass,
  partyPrimaryClass,
  partyFormClass,
  partyRowClass,
  partyChanges,
  optionalPartyText,
  canWritePartySection
} from './PartySectionPanel'

import type { PartySectionProps } from './PartySectionPanel'

import {
  usePartyScopedRead,
  usePartyScopedAction,
  isPartyAccessFailure
} from '../hooks/usePartyScopedRead'

interface Draft {
  relationshipType: PartyRelationshipType
  description: string
  internalNotes: string
  sourceReference: string
  supportingDocumentReference: string
  validFrom: string
  validUntil: string
}

type Editor = 'new' | PartyRelationshipRecord | null

const pageSize = 10
const targetPageSize = 25

const transitions: Record<PartyRelationshipStatus, readonly PartyRelationshipStatus[]> = {
  ACTIVE: ['SUSPENDED', 'ENDED', 'REVOKED'],
  SUSPENDED: ['ACTIVE', 'ENDED', 'REVOKED'],
  ENDED: [],
  REVOKED: []
}

function blank(): Draft {
  return {
    relationshipType: 'RELATED_PARTY',
    description: '',
    internalNotes: '',
    sourceReference: '',
    supportingDocumentReference: '',
    validFrom: '',
    validUntil: ''
  }
}

function draftOf(row: PartyRelationshipRecord): Draft {
  return {
    relationshipType: row.relationshipType,
    description: row.description ?? '',
    internalNotes: row.internalNotes ?? '',
    sourceReference: row.sourceReference ?? '',
    supportingDocumentReference: row.supportingDocumentReference ?? '',
    validFrom: row.validFrom.slice(0, 10),
    validUntil: row.validUntil?.slice(0, 10) ?? ''
  }
}

function valuesOf(
  draft: Draft,
  allowPrivate: boolean,
  original: PartyRelationshipRecord | null
): PartyRelationshipValues {
  return {
    description: optionalPartyText(draft.description),

    ...(allowPrivate
      ? {
          internalNotes: optionalPartyText(draft.internalNotes),

          sourceReference: optionalPartyText(draft.sourceReference),

          supportingDocumentReference: optionalPartyText(draft.supportingDocumentReference)
        }
      : {}),

    ...(draft.validFrom
      ? {
          validFrom:
            original?.validFrom.slice(0, 10) === draft.validFrom
              ? original.validFrom
              : `${draft.validFrom}T00:00:00.000Z`
        }
      : {}),

    validUntil: draft.validUntil
      ? original?.validUntil?.slice(0, 10) === draft.validUntil
        ? original.validUntil
        : `${draft.validUntil}T23:59:59.999Z`
      : null
  }
}

function validRelationship(value: unknown, party: PartyRecord): value is PartyRelationshipRecord {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false

  const row = value as Partial<PartyRelationshipRecord>

  return (
    row.tenantId === party.tenantId &&
    (row.sourcePartyId === party.id || row.targetPartyId === party.id) &&
    row.sourcePartyId !== row.targetPartyId &&
    typeof row.id === 'string' &&
    typeof row.sourcePartyName === 'string' &&
    typeof row.targetPartyName === 'string' &&
    typeof row.sourcePartyCode === 'string' &&
    typeof row.targetPartyCode === 'string' &&
    typeof row.validFrom === 'string' &&
    Number.isFinite(Date.parse(row.validFrom)) &&
    (row.validUntil === null ||
      (typeof row.validUntil === 'string' && Number.isFinite(Date.parse(row.validUntil)))) &&
    PARTY_RELATIONSHIP_TYPES.some((type) => type === row.relationshipType) &&
    PARTY_RELATIONSHIP_STATUSES.some((status) => status === row.status) &&
    typeof row.version === 'number' &&
    Number.isSafeInteger(row.version) &&
    row.version > 0
  )
}

function RelationshipContent(props: PartySectionProps): React.JSX.Element {
  const { party } = props
  const { t, i18n } = useTranslation('parties')

  const scope = JSON.stringify([
    props.identityKey,
    party.tenantId,
    party.id,
    props.canViewSensitive,
    props.canManageSensitive,
    party.privacyLevel,
    party.isSensitive
  ])

  const canWrite = canWritePartySection(props)

  const canCreate = canWrite && party.status === 'ACTIVE'

  const allowPrivate = props.canViewSensitive && props.canManageSensitive

  const [page, setPage] = useState(1)

  const [status, setStatus] = useState<PartyRelationshipStatus | 'ALL'>('ALL')

  const [direction, setDirection] = useState<PartyRelationshipDirection>('ALL')

  const [editor, setEditor] = useState<Editor>(null)

  const [draft, setDraft] = useState<Draft>(blank)

  const [search, setSearch] = useState('')

  const [targetId, setTargetId] = useState('')

  const [targetPage, setTargetPage] = useState(1)

  const action = usePartyScopedAction(scope)

  const list = usePartyScopedRead<PartyRelationshipListResult>(
    scope,
    PARTY_RELATIONSHIP_METHODS.LIST,
    {
      partyId: party.id,
      page,
      pageSize,
      direction,
      status
    },
    (value): value is PartyRelationshipListResult => {
      if (!value || typeof value !== 'object') {
        return false
      }

      const result = value as Partial<PartyRelationshipListResult>

      return (
        Array.isArray(result.items) &&
        result.page === page &&
        result.pageSize === pageSize &&
        typeof result.total === 'number' &&
        Number.isSafeInteger(result.total) &&
        result.total >= 0 &&
        result.items.length <= pageSize &&
        result.items.every(
          (row) =>
            validRelationship(row, party) &&
            (status === 'ALL' || row.status === status) &&
            (direction === 'ALL' ||
              (direction === 'OUTGOING'
                ? row.sourcePartyId === party.id
                : row.targetPartyId === party.id))
        )
      )
    }
  )

  const targets = usePartyScopedRead<PartyListResult>(
    scope,
    PARTIES_METHODS.LIST,

    editor === 'new' && canCreate
      ? {
          page: targetPage,
          pageSize: targetPageSize,
          search: search.trim(),
          status: 'ACTIVE',
          type: 'ALL'
        }
      : null,

    (value): value is PartyListResult => {
      if (!value || typeof value !== 'object') {
        return false
      }

      const result = value as Partial<PartyListResult>

      return (
        Array.isArray(result.items) &&
        result.page === targetPage &&
        result.pageSize === targetPageSize &&
        typeof result.total === 'number' &&
        Number.isSafeInteger(result.total) &&
        result.total >= 0 &&
        result.items.length <= targetPageSize &&
        result.items.every(
          (row) =>
            row &&
            row.tenantId === party.tenantId &&
            row.status === 'ACTIVE' &&
            typeof row.id === 'string' &&
            typeof row.displayName === 'string' &&
            typeof row.code === 'string' &&
            Number.isSafeInteger(row.version)
        )
      )
    },
    250
  )

  const rows = list.value?.items ?? []

  const total = list.value?.total ?? 0

  const pages = Math.max(1, Math.ceil(total / pageSize))

  const targetRows = (targets.value?.items ?? []).filter(
    (row) =>
      row.id !== party.id &&
      !row.isSystemProtected &&
      ((row.privacyLevel === 'TENANT' && !row.isSensitive) || allowPrivate)
  )

  const selectedTarget = targetRows.find((row) => row.id === targetId) ?? null

  const targetPages = Math.max(1, Math.ceil((targets.value?.total ?? 0) / targetPageSize))

  const blocked = list.loading || list.refreshing || action.saving || Boolean(list.error)

  useEffect(() => {
    if (list.value && !list.loading && !list.refreshing && !list.error && page > pages) {
      setPage(pages)
    }
  }, [page, pages, list.value, list.loading, list.refreshing, list.error])

  useEffect(() => {
    if (list.error && isPartyAccessFailure(list.error)) {
      setEditor(null)
      setDraft(blank())
      setTargetId('')
    }
  }, [list.error])

  const language = i18n.language.startsWith('en')
    ? 'en'
    : i18n.language.startsWith('ps')
      ? 'ps'
      : 'fa'

  const labels = {
    fa: {
      advanced: 'اطلاعات تکمیلی (اختیاری)',
      today: 'در صورت خالی بودن، زمان ثبت در نظر گرفته می‌شود.',
      optional: 'اختیاری'
    },
    ps: {
      advanced: 'اضافي معلومات (اختیاري)',
      today: 'که تش وي، د ثبت وخت کارول کېږي.',
      optional: 'اختیاري'
    },
    en: {
      advanced: 'Additional information (optional)',
      today: 'If left blank, the creation time is used.',
      optional: 'Optional'
    }
  }[language]

  const Previous = language === 'en' ? ChevronLeft : ChevronRight

  const Next = language === 'en' ? ChevronRight : ChevronLeft

  function change<K extends keyof Draft>(key: K, value: Draft[K]): void {
    setDraft((previous) => ({
      ...previous,
      [key]: value
    }))

    action.clearFeedback()
  }

  function editable(row: PartyRelationshipRecord): boolean {
    return canWrite && (row.status === 'ACTIVE' || row.status === 'SUSPENDED')
  }

  function open(row: PartyRelationshipRecord | null): void {
    if (blocked || (row ? !editable(row) : !canCreate)) return

    setEditor(row ?? 'new')
    setDraft(row ? draftOf(row) : blank())
    setSearch('')
    setTargetId('')
    setTargetPage(1)

    action.clearFeedback()
  }

  function close(): void {
    if (action.saving) return

    setEditor(null)
    setDraft(blank())
    setTargetId('')

    action.clearFeedback()
  }

  function failed(key: string): void {
    if (isPartyAccessFailure(key)) {
      list.clear()
      targets.clear()
      setEditor(null)
      setDraft(blank())
      setTargetId('')
    }

    list.refresh()
  }

  function completed(): void {
    setEditor(null)
    setDraft(blank())
    setTargetId('')

    list.refresh()
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (!editor || !canWrite || blocked) {
      return
    }

    const original = editor === 'new' ? null : editor

    const values = valuesOf(draft, allowPrivate, original)

    if (editor === 'new') {
      if (!canCreate || !selectedTarget || targets.loading || targets.refreshing || targets.error) {
        action.setError('relationships.messages.selectTarget')
        return
      }

      const request = {
        sourcePartyId: party.id,
        targetPartyId: selectedTarget.id,
        relationshipType: draft.relationshipType,
        ...values
      }

      if (!isCreatePartyRelationshipRequest(request)) {
        action.setError('errors.INVALID_PAYLOAD')
        return
      }

      await action.execute(
        () =>
          window.api.rpc.invoke<PartyRelationshipRecord>(
            PARTY_RELATIONSHIP_METHODS.CREATE,
            request
          ),

        (value): value is PartyRelationshipRecord =>
          validRelationship(value, party) &&
          value.sourcePartyId === party.id &&
          value.targetPartyId === request.targetPartyId &&
          value.relationshipType === request.relationshipType,

        completed,
        'relationships.messages.created',
        failed
      )

      return
    }

    if (!editable(editor)) return

    if (editor.validFrom && !draft.validFrom) {
      action.setError('errors.INVALID_PAYLOAD')
      return
    }

    const before = valuesOf(draftOf(editor), allowPrivate, editor)

    const changes = partyChanges(before, values)

    if (Object.keys(changes).length === 0) {
      action.setNotice('relationships.messages.noChanges')
      return
    }

    const request = {
      partyId: party.id,
      relationshipId: editor.id,
      version: editor.version,
      changes
    }

    if (!isUpdatePartyRelationshipRequest(request)) {
      action.setError('errors.INVALID_PAYLOAD')
      return
    }

    await action.execute(
      () =>
        window.api.rpc.invoke<PartyRelationshipRecord>(PARTY_RELATIONSHIP_METHODS.UPDATE, request),

      (value): value is PartyRelationshipRecord =>
        validRelationship(value, party) &&
        value.id === request.relationshipId &&
        value.version === request.version + 1,

      completed,
      'relationships.messages.updated',
      failed
    )
  }

  async function changeStatus(
    row: PartyRelationshipRecord,
    next: PartyRelationshipStatus
  ): Promise<void> {
    if (
      !editable(row) ||
      blocked ||
      editor !== null ||
      !transitions[row.status].includes(next) ||
      (next === 'ACTIVE' && !canCreate)
    )
      return

    if (
      !window.confirm(
        t('relationships.messages.confirmStatus', {
          status: t(`relationships.statuses.${next}`)
        })
      )
    )
      return

    await action.execute(
      () =>
        window.api.rpc.invoke<PartyRelationshipRecord>(PARTY_RELATIONSHIP_METHODS.STATUS, {
          partyId: party.id,
          relationshipId: row.id,
          version: row.version,
          status: next
        }),

      (value): value is PartyRelationshipRecord =>
        validRelationship(value, party) &&
        value.id === row.id &&
        value.status === next &&
        value.version === row.version + 1,

      completed,
      'relationships.messages.statusChanged',
      failed
    )
  }

  const editorVisible = editor !== null && (editor === 'new' ? canCreate : editable(editor))

  const visibleError = action.error ?? list.error

  return (
    <section
      aria-label={t('sections.relationships')}
      aria-busy={list.loading || list.refreshing || action.saving}
      className="mb-panel space-y-3 rounded-app-md border border-line bg-surface p-3 sm:p-4"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-app-sm bg-surface-secondary text-content-secondary">
            <ArrowLeftRight size={19} aria-hidden="true" />
          </div>

          <div>
            <h2 className="text-base font-semibold text-content">{t('sections.relationships')}</h2>

            <p className="mt-1 text-xs text-content-secondary">
              {t('relationships.messages.total', {
                count: total
              })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className={partyButtonClass}
            disabled={list.loading || list.refreshing || action.saving}
            onClick={list.refresh}
            title={t('actions.refresh')}
            aria-label={t('actions.refresh')}
          >
            <RefreshCw
              size={16}
              className={list.refreshing ? 'opacity-50' : ''}
              aria-hidden="true"
            />
          </button>

          {canCreate && !editorVisible && (
            <button
              type="button"
              disabled={blocked}
              className={partyPrimaryClass}
              onClick={() => open(null)}
            >
              <Plus size={17} aria-hidden="true" />

              {t('relationships.actions.add')}
            </button>
          )}
        </div>
      </header>

      <div className="empty:hidden text-xs" aria-live="polite">
        {visibleError ? (
          <p role="alert" className="text-danger">
            {t(visibleError)}
          </p>
        ) : action.notice ? (
          <p className="font-medium text-success dark:text-emerald-300">{t(action.notice)}</p>
        ) : null}
      </div>

      {editorVisible && (
        <form className={partyFormClass} onSubmit={(event) => void save(event)}>
          <h3 className="text-sm font-semibold text-content">
            {t(editor === 'new' ? 'relationships.actions.add' : 'relationships.actions.edit')}
          </h3>

          <fieldset disabled={action.saving} className="space-y-3 disabled:opacity-60">
            <PartyField label={t('relationships.fields.relationshipType')}>
              <select
                value={draft.relationshipType}
                disabled={editor !== 'new'}
                className={partyInputClass}
                onChange={(event) =>
                  change('relationshipType', event.target.value as PartyRelationshipType)
                }
              >
                {PARTY_RELATIONSHIP_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`relationships.types.${type}`)}
                  </option>
                ))}
              </select>
            </PartyField>

            {editor === 'new' ? (
              <div className="space-y-2">
                <PartyField label={`${t('relationships.fields.targetParty')} *`}>
                  <div className="relative">
                    <Search
                      size={16}
                      className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-muted"
                      aria-hidden="true"
                    />

                    <input
                      type="search"
                      maxLength={120}
                      value={search}
                      placeholder={t('relationships.messages.searchTargets')}
                      className={`${partyInputClass} ps-10`}
                      onChange={(event) => {
                        setSearch(event.target.value)
                        setTargetId('')
                        setTargetPage(1)
                      }}
                    />
                  </div>
                </PartyField>

                <div className="max-h-56 space-y-1 overflow-y-auto rounded-app-md border border-line bg-surface p-2">
                  {targets.loading ? (
                    <p role="status" className="p-3 text-xs text-content-secondary">
                      {t('relationships.messages.searching')}
                    </p>
                  ) : targets.error ? (
                    <div role="alert" className="space-y-2 p-3 text-xs text-danger">
                      <p>{t(targets.error)}</p>

                      <button type="button" className={partyButtonClass} onClick={targets.refresh}>
                        {t('actions.refresh')}
                      </button>
                    </div>
                  ) : targetRows.length === 0 ? (
                    <p className="p-3 text-xs text-content-secondary">
                      {t('relationships.messages.noTargets')}
                    </p>
                  ) : (
                    targetRows.map((row) => (
                      <button
                        key={row.id}
                        type="button"
                        aria-pressed={targetId === row.id}
                        onClick={() => {
                          setTargetId(row.id)
                          action.clearFeedback()
                        }}
                        className={`block w-full rounded-app-sm px-3 py-2.5 text-start text-sm focus-visible:outline-2 focus-visible:outline-brand ${
                          targetId === row.id
                            ? 'bg-brand-soft font-semibold text-brand'
                            : 'text-content hover:bg-surface-secondary'
                        }`}
                      >
                        <span className="block break-words">{row.displayName}</span>

                        <bdi className="mt-1 block text-xs text-content-secondary">{row.code}</bdi>
                      </button>
                    ))
                  )}
                </div>

                {targetPages > 1 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-content-secondary">
                      {targetPage} / {targetPages}
                    </span>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={targetPage <= 1 || targets.loading || targets.refreshing}
                        className={partyButtonClass}
                        aria-label={t('actions.previous')}
                        onClick={() => {
                          setTargetId('')
                          setTargetPage((value) => value - 1)
                        }}
                      >
                        <Previous size={16} aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        disabled={
                          targetPage >= targetPages || targets.loading || targets.refreshing
                        }
                        className={partyButtonClass}
                        aria-label={t('actions.next')}
                        onClick={() => {
                          setTargetId('')
                          setTargetPage((value) => value + 1)
                        }}
                      >
                        <Next size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              editor && (
                <div className="rounded-app-md border border-line bg-surface p-3">
                  <p className="text-xs text-content-secondary">
                    {t('relationships.fields.targetParty')}
                  </p>

                  <p className="mt-1 text-sm font-medium text-content">
                    {editor.sourcePartyId === party.id
                      ? editor.targetPartyName
                      : editor.sourcePartyName}
                  </p>
                </div>
              )
            )}

            <PartyField label={t('relationships.fields.description')}>
              <textarea
                rows={3}
                maxLength={1000}
                value={draft.description}
                placeholder={labels.optional}
                className={`${partyInputClass} py-2.5`}
                onChange={(event) => change('description', event.target.value)}
              />
            </PartyField>

            <details className="rounded-app-md border border-line p-3">
              <summary className="cursor-pointer text-sm font-semibold text-content">
                {labels.advanced}
              </summary>

              <div className="mt-3 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <PartyField label={t('relationships.fields.validFrom')}>
                    <input
                      type="date"
                      required={editor !== 'new'}
                      value={draft.validFrom}
                      className={partyInputClass}
                      onChange={(event) => change('validFrom', event.target.value)}
                    />
                  </PartyField>

                  <PartyField label={t('relationships.fields.validUntil')}>
                    <input
                      type="date"
                      min={draft.validFrom || undefined}
                      value={draft.validUntil}
                      className={partyInputClass}
                      onChange={(event) => change('validUntil', event.target.value)}
                    />
                  </PartyField>
                </div>

                {editor === 'new' && (
                  <p className="text-xs text-content-secondary">{labels.today}</p>
                )}

                {allowPrivate && (
                  <>
                    {(['sourceReference', 'supportingDocumentReference'] as const).map((key) => (
                      <PartyField key={key} label={t(`relationships.fields.${key}`)}>
                        <input
                          maxLength={200}
                          value={draft[key]}
                          className={partyInputClass}
                          placeholder={labels.optional}
                          onChange={(event) => change(key, event.target.value)}
                        />
                      </PartyField>
                    ))}

                    <PartyField label={t('relationships.fields.internalNotes')}>
                      <textarea
                        rows={3}
                        maxLength={2000}
                        value={draft.internalNotes}
                        className={`${partyInputClass} py-2.5`}
                        onChange={(event) => change('internalNotes', event.target.value)}
                      />
                    </PartyField>
                  </>
                )}
              </div>
            </details>
          </fieldset>

          <PartyFormActions
            saving={action.saving}
            disabled={
              blocked ||
              (editor === 'new' &&
                (!selectedTarget ||
                  targets.loading ||
                  targets.refreshing ||
                  Boolean(targets.error)))
            }
            onCancel={close}
          />
        </form>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <PartyField label={t('relationships.fields.direction')}>
          <select
            className={partyInputClass}
            value={direction}
            disabled={action.saving || editorVisible}
            onChange={(event) => {
              setDirection(event.target.value as PartyRelationshipDirection)

              setPage(1)
              action.clearFeedback()
            }}
          >
            {PARTY_RELATIONSHIP_DIRECTIONS.map((item) => (
              <option key={item} value={item}>
                {t(`relationships.directions.${item}`)}
              </option>
            ))}
          </select>
        </PartyField>

        <PartyField label={t('fields.status')}>
          <select
            className={partyInputClass}
            value={status}
            disabled={action.saving || editorVisible}
            onChange={(event) => {
              setStatus(event.target.value as PartyRelationshipStatus | 'ALL')

              setPage(1)
              action.clearFeedback()
            }}
          >
            <option value="ALL">{t('relationships.statuses.ALL')}</option>

            {PARTY_RELATIONSHIP_STATUSES.map((item) => (
              <option key={item} value={item}>
                {t(`relationships.statuses.${item}`)}
              </option>
            ))}
          </select>
        </PartyField>
      </div>

      <div className="min-h-24 space-y-2">
        {list.loading ? (
          <div
            role="status"
            className="flex min-h-36 items-center justify-center gap-3 text-sm text-content-secondary"
          >
            <span className="size-2 rounded-full bg-brand" aria-hidden="true" />

            {t('relationships.messages.loading')}
          </div>
        ) : rows.length === 0 && !list.error ? (
          <p className="py-8 text-center text-sm text-content-secondary">
            {t('relationships.messages.empty')}
          </p>
        ) : (
          rows.map((row) => {
            const outgoing = row.sourcePartyId === party.id

            const otherName = outgoing ? row.targetPartyName : row.sourcePartyName

            const otherCode = outgoing ? row.targetPartyCode : row.sourcePartyCode

            return (
              <article key={row.id} className={`${partyRowClass} items-start`}>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="break-words text-sm font-semibold text-content">{otherName}</h3>

                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                        row.status === 'ACTIVE'
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'bg-surface-secondary text-content-secondary'
                      }`}
                    >
                      {t(`relationships.statuses.${row.status}`)}
                    </span>
                  </div>

                  <p className="text-xs text-content-secondary">
                    <bdi>{otherCode}</bdi>
                    {' · '}
                    {t(`relationships.types.${row.relationshipType}`)}
                    {' · '}
                    {t(`relationships.directions.${outgoing ? 'OUTGOING' : 'INCOMING'}`)}
                  </p>

                  {row.description && (
                    <p className="whitespace-pre-wrap break-words text-sm text-content-secondary">
                      {row.description}
                    </p>
                  )}

                  <details className="rounded-app-sm bg-surface-secondary/40 p-3">
                    <summary className="cursor-pointer text-xs font-medium text-content">
                      {labels.advanced}
                    </summary>

                    <div className="mt-3 space-y-2 text-xs text-content-secondary">
                      <p>
                        {row.sourcePartyName}
                        {' → '}
                        {row.targetPartyName}
                      </p>

                      <p>
                        {t('relationships.fields.validFrom')}
                        {': '}
                        <bdi>{row.validFrom.slice(0, 10)}</bdi>
                      </p>

                      {row.validUntil && (
                        <p>
                          {t('relationships.fields.validUntil')}
                          {': '}
                          <bdi>{row.validUntil.slice(0, 10)}</bdi>
                        </p>
                      )}

                      {row.relationshipCode && <bdi>{row.relationshipCode}</bdi>}

                      {row.isVerified && <p>{t('relationships.messages.verified')}</p>}

                      {props.canViewSensitive && (
                        <>
                          {row.internalNotes && (
                            <p className="whitespace-pre-wrap break-words">{row.internalNotes}</p>
                          )}

                          {row.sourceReference && (
                            <p className="break-words">
                              {t('relationships.fields.sourceReference')}
                              {': '}
                              {row.sourceReference}
                            </p>
                          )}

                          {row.supportingDocumentReference && (
                            <p className="break-words">
                              {t('relationships.fields.supportingDocumentReference')}
                              {': '}
                              {row.supportingDocumentReference}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  </details>
                </div>

                {editable(row) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      className={`${partyButtonClass} min-w-10 px-2`}
                      disabled={blocked || editorVisible}
                      onClick={() => open(row)}
                      title={t('actions.edit')}
                      aria-label={t('actions.edit')}
                    >
                      <Pencil size={14} aria-hidden="true" />
                    </button>

                    {transitions[row.status]
                      .filter((next) => next !== 'ACTIVE' || canCreate)
                      .map((next) => (
                        <button
                          key={next}
                          type="button"
                          className={partyButtonClass}
                          disabled={blocked || editorVisible}
                          onClick={() => void changeStatus(row, next)}
                        >
                          {t(`relationships.actions.to.${next}`)}
                        </button>
                      ))}
                  </div>
                )}
              </article>
            )
          })
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <span className="text-xs text-content-secondary">
          {t('pagination.page', {
            page,
            total: pages
          })}
        </span>

        <div className="flex gap-2">
          <button
            type="button"
            className={partyButtonClass}
            disabled={blocked || editorVisible || page <= 1}
            aria-label={t('actions.previous')}
            onClick={() => setPage((value) => value - 1)}
          >
            <Previous size={16} aria-hidden="true" />
          </button>

          <button
            type="button"
            className={partyButtonClass}
            disabled={blocked || editorVisible || page >= pages}
            aria-label={t('actions.next')}
            onClick={() => setPage((value) => value + 1)}
          >
            <Next size={16} aria-hidden="true" />
          </button>
        </div>
      </footer>

      <p className="text-xs leading-6 text-content-secondary">
        {t('relationships.messages.guidance')}
      </p>
    </section>
  )
}

export default function PartyRelationshipManager(props: PartySectionProps): React.JSX.Element {
  return (
    <RelationshipContent
      key={JSON.stringify([
        props.identityKey,
        props.party.tenantId,
        props.party.id,
        props.canViewSensitive,
        props.canManageSensitive,
        props.party.privacyLevel,
        props.party.isSensitive
      ])}
      {...props}
    />
  )
}
