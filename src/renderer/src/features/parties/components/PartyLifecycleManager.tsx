// src/renderer/src/features/parties/components/PartyLifecycleManager.tsx

import { useEffect, useRef, useState } from 'react'

import {
  Archive,
  ArrowRightLeft,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  ShieldCheck
} from 'lucide-react'

import { useTranslation } from 'react-i18next'

import {
  PARTY_LIFECYCLE_METHODS,
  PARTY_DEPENDENCY_KEYS,
  isPartyVerificationRequest,
  isPartyArchiveRequest,
  isPartyMergeRequest
} from '../../../../../shared/contracts/party-lifecycle'

import type {
  PartyLifecycleSnapshot,
  PartyVerificationAction,
  PartyVerificationRequest,
  PartyDependencyKey
} from '../../../../../shared/contracts/party-lifecycle'

import { PARTIES_METHODS, PARTY_STATUSES } from '../../../../../shared/contracts/parties'

import type { PartyRecord, PartyListResult } from '../../../../../shared/contracts/parties'

import {
  PartyField,
  partyInputClass,
  partyButtonClass,
  partyPrimaryClass,
  canWritePartySection
} from './PartySectionPanel'

import type { PartySectionProps } from './PartySectionPanel'

import {
  usePartyScopedRead,
  usePartyScopedAction,
  isPartyAccessFailure
} from '../hooks/usePartyScopedRead'

interface Props extends PartySectionProps {
  readonly canChangeStatus: boolean
  readonly onUpdated: () => void
}

const targetPageSize = 25

const verificationStatuses = ['UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED'] as const

const terminalStatuses = ['BLOCKED', 'MERGED', 'ARCHIVED'] as const

function validDependencies(value: unknown): value is readonly PartyDependencyKey[] {
  return (
    Array.isArray(value) &&
    value.every((key) => PARTY_DEPENDENCY_KEYS.some((item) => item === key)) &&
    new Set(value).size === value.length
  )
}

function validSnapshot(value: unknown, party: PartyRecord): value is PartyLifecycleSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false

  const row = value as Partial<PartyLifecycleSnapshot>

  return (
    row.partyId === party.id &&
    row.tenantId === party.tenantId &&
    typeof row.version === 'number' &&
    Number.isSafeInteger(row.version) &&
    row.version >= party.version &&
    PARTY_STATUSES.some((status) => status === row.status) &&
    verificationStatuses.some((status) => status === row.verificationStatus) &&
    validDependencies(row.blockers) &&
    validDependencies(row.archiveBlockers) &&
    row.archiveBlockers.every((key) => row.blockers?.includes(key)) &&
    typeof row.isSystemProtected === 'boolean' &&
    typeof row.canArchive === 'boolean' &&
    typeof row.canMergeSource === 'boolean' &&
    (!row.canArchive || row.archiveBlockers.length === 0) &&
    (!row.canMergeSource || row.blockers.length === 0)
  )
}

function formattedDate(value: string | null, language: string): string {
  if (!value) return '—'

  const date = new Date(value)

  if (!Number.isFinite(date.getTime())) {
    return '—'
  }

  try {
    return new Intl.DateTimeFormat(language, {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    }).format(date)
  } catch {
    return date.toISOString().slice(0, 10)
  }
}

function LifecycleContent(props: Props): React.JSX.Element {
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

  const canWrite =
    canWritePartySection(props) &&
    props.canChangeStatus &&
    props.canViewSensitive &&
    props.canManageSensitive

  const [reference, setReference] = useState('')

  const [expiresAt, setExpiresAt] = useState('')

  const [mergeOpen, setMergeOpen] = useState(false)

  const [targetSearch, setTargetSearch] = useState('')

  const [targetId, setTargetId] = useState('')

  const [targetPage, setTargetPage] = useState(1)

  const [reasonCode, setReasonCode] = useState('DUPLICATE')

  const action = usePartyScopedAction(scope)

  const lifecycle = usePartyScopedRead<PartyLifecycleSnapshot>(
    scope,
    PARTY_LIFECYCLE_METHODS.GET,

    {
      partyId: party.id
    },

    (value): value is PartyLifecycleSnapshot => validSnapshot(value, party)
  )

  const snapshot = lifecycle.value

  const previousVersion = useRef(party.version)

  useEffect(() => {
    if (previousVersion.current !== party.version) {
      previousVersion.current = party.version
      lifecycle.refresh()
    }
  }, [party.version, lifecycle.refresh])

  const targets = usePartyScopedRead<PartyListResult>(
    scope,
    PARTIES_METHODS.LIST,

    mergeOpen && canWrite && snapshot?.canMergeSource
      ? {
          page: targetPage,
          pageSize: targetPageSize,
          search: targetSearch.trim(),
          status: 'ACTIVE',
          type: party.type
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
            row.type === party.type &&
            row.status === 'ACTIVE' &&
            typeof row.id === 'string' &&
            typeof row.code === 'string' &&
            typeof row.displayName === 'string' &&
            Number.isSafeInteger(row.version) &&
            row.version > 0
        )
      )
    },

    250
  )

  const targetRows = (targets.value?.items ?? []).filter(
    (row) => row.id !== party.id && !row.isSystemProtected
  )

  const selectedTarget = targetRows.find((row) => row.id === targetId) ?? null

  const targetPages = Math.max(1, Math.ceil((targets.value?.total ?? 0) / targetPageSize))

  const blocked =
    lifecycle.loading ||
    lifecycle.refreshing ||
    action.saving ||
    Boolean(lifecycle.error) ||
    snapshot === null ||
    snapshot.version < party.version

  const language = i18n.language.startsWith('en')
    ? 'en'
    : i18n.language.startsWith('ps')
      ? 'ps'
      : 'fa'

  const labels = {
    fa: {
      archive: 'آرشیو شخص',
      archiveHelp:
        'آرشیو، شخص را از عملیات عادی خارج می‌کند. تماس‌ها، آدرس‌ها و سوابق حفظ می‌شوند.',
      archiveConfirm:
        'این شخص آرشیو شود؟ نقش‌های فعال تجاری او غیرفعال می‌شوند و اطلاعات قبلی حفظ خواهند شد.',
      archiveBlocked: 'وابستگی‌های زیر مانع آرشیو هستند:',
      protected: 'این رکورد یا نقش مرتبط با آن توسط سیستم محافظت می‌شود.',
      deactivate: 'ابتدا وضعیت شخص را از بخش اطلاعات عمومی به غیرفعال تغییر دهید.',
      pending: 'ابتدا بررسی هویت در حال انتظار را تعیین تکلیف کنید.',
      archived: 'این شخص آرشیو شده و اطلاعات او فقط برای مشاهده حفظ شده است.',
      merged: 'این رکورد به شخص دیگری مرتبط شده و قابل ویرایش نیست.',
      eligible: 'این شخص برای آرشیو واجد شرایط است.',
      mergeBlocked: 'ادغام فقط برای رکورد تکراری بدون هیچ اطلاعات وابسته مجاز است.',
      duplicate: 'ثبت تکراری',
      otherReason: 'دلیل دیگر (کد)',
      details: 'اطلاعات ثبت‌شده',
      merge: 'ادغام رکورد تکراری'
    },

    ps: {
      archive: 'د شخص آرشیف',
      archiveHelp: 'آرشیف شوی شخص له عادي عملیاتو وځي. اړیکې، پتې او پخواني معلومات ساتل کېږي.',
      archiveConfirm:
        'دا شخص آرشیف شي؟ فعال سوداګریز رولونه به غیرفعال او پخواني معلومات به وساتل شي.',
      archiveBlocked: 'لاندې تړاوونه د آرشیف مخه نیسي:',
      protected: 'دا ریکارډ یا اړوند رول د سیسټم له خوا خوندي شوی دی.',
      deactivate: 'لومړی د عمومي معلوماتو په برخه کې شخص غیرفعال کړئ.',
      pending: 'لومړی د هویت روانه ارزونه بشپړه کړئ.',
      archived: 'دا شخص آرشیف شوی او معلومات یې یوازې د کتلو لپاره ساتل شوي دي.',
      merged: 'دا ریکارډ له بل شخص سره یوځای شوی او سمون نه شي موندلی.',
      eligible: 'دا شخص د آرشیف شرایط پوره کوي.',
      mergeBlocked: 'یوازې بې تړاوه تکراري ریکارډونه یوځای کېدای شي.',
      duplicate: 'تکراري ثبت',
      otherReason: 'بل دلیل (کوډ)',
      details: 'ثبت شوي معلومات',
      merge: 'د تکراري ریکارډ یوځای کول'
    },

    en: {
      archive: 'Archive party',
      archiveHelp:
        'Archiving removes the party from ordinary operations while preserving contacts, addresses and history.',
      archiveConfirm:
        'Archive this party? Active business roles will be deactivated and existing information will be retained.',
      archiveBlocked: 'The following dependencies prevent archival:',
      protected: 'This record or a related role is system protected.',
      deactivate: 'First change the party status to inactive in the general information section.',
      pending: 'Resolve the pending identity review first.',
      archived: 'This party is archived and its information is retained for viewing.',
      merged: 'This record is linked to another party and is read-only.',
      eligible: 'This party is eligible for archival.',
      mergeBlocked: 'Only a duplicate with no associated records can be merged.',
      duplicate: 'Duplicate registration',
      otherReason: 'Other reason (code)',
      details: 'Recorded information',
      merge: 'Merge duplicate record'
    }
  }[language]

  const Previous = language === 'en' ? ChevronLeft : ChevronRight

  const Next = language === 'en' ? ChevronRight : ChevronLeft

  const canVerify =
    canWrite && snapshot !== null && !terminalStatuses.some((status) => status === snapshot.status)

  const canArchive = canWrite && !blocked && snapshot?.canArchive === true

  const canMerge = canWrite && !blocked && snapshot?.canMergeSource === true

  useEffect(() => {
    if (snapshot && !snapshot.canMergeSource) {
      setMergeOpen(false)
      setTargetId('')
    }
  }, [snapshot?.canMergeSource])

  useEffect(() => {
    if (lifecycle.error && isPartyAccessFailure(lifecycle.error)) {
      setReference('')
      setExpiresAt('')
      setMergeOpen(false)
      setTargetId('')
    }
  }, [lifecycle.error])

  function failed(key: string): void {
    if (isPartyAccessFailure(key)) {
      lifecycle.clear()
      targets.clear()
      setReference('')
      setExpiresAt('')
      setMergeOpen(false)
      setTargetId('')
    }

    lifecycle.refresh()
  }

  function completed(result: PartyLifecycleSnapshot): void {
    lifecycle.acceptValue(result)

    setReference('')
    setExpiresAt('')
    setTargetId('')

    if (!result.canMergeSource) {
      setMergeOpen(false)
    }

    props.onUpdated()
  }

  async function perform(
    method: string,
    payload: object,
    confirmation: string,
    previous: PartyLifecycleSnapshot
  ): Promise<void> {
    if (blocked || !canWrite || previous.partyId !== party.id || previous.version < party.version)
      return

    if (!window.confirm(confirmation)) {
      return
    }

    await action.execute(
      () => window.api.rpc.invoke<PartyLifecycleSnapshot>(method, payload),

      (value): value is PartyLifecycleSnapshot =>
        validSnapshot(value, party) && value.version === previous.version + 1,

      completed,
      'lifecycle.messages.saved',
      failed
    )
  }

  function changeVerification(next: PartyVerificationAction): void {
    if (!snapshot || !canVerify || blocked) return

    const allowed =
      next === 'REQUEST'
        ? ['UNVERIFIED', 'REJECTED', 'EXPIRED'].includes(snapshot.verificationStatus)
        : next === 'VERIFY' || next === 'REJECT'
          ? snapshot.verificationStatus === 'PENDING'
          : snapshot.verificationStatus === 'VERIFIED' &&
            snapshot.verificationExpiresAt !== null &&
            Date.parse(snapshot.verificationExpiresAt) <= Date.now()

    if (!allowed) return

    let request: PartyVerificationRequest

    if (next === 'VERIFY') {
      request = {
        partyId: party.id,
        version: snapshot.version,
        action: next,

        reference: reference.trim(),

        expiresAt: expiresAt ? `${expiresAt}T00:00:00.000Z` : null
      }
    } else if (next === 'REJECT') {
      request = {
        partyId: party.id,
        version: snapshot.version,
        action: next,
        reference: reference.trim()
      }
    } else {
      request = {
        partyId: party.id,
        version: snapshot.version,
        action: next
      }
    }

    if (!isPartyVerificationRequest(request)) {
      action.setError(
        next === 'VERIFY' || next === 'REJECT'
          ? 'lifecycle.messages.referenceRequired'
          : 'errors.INVALID_PAYLOAD'
      )

      return
    }

    if (next === 'VERIFY' && request.expiresAt && Date.parse(request.expiresAt) <= Date.now()) {
      action.setError('errors.INVALID_PAYLOAD')

      return
    }

    void perform(
      PARTY_LIFECYCLE_METHODS.VERIFICATION,
      request,
      t('lifecycle.messages.confirmVerification'),
      snapshot
    )
  }

  function archive(): void {
    if (!snapshot || !canArchive) return

    const request = {
      partyId: party.id,
      version: snapshot.version
    }

    if (!isPartyArchiveRequest(request)) {
      action.setError('errors.INVALID_PAYLOAD')

      return
    }

    void perform(PARTY_LIFECYCLE_METHODS.ARCHIVE, request, labels.archiveConfirm, snapshot)
  }

  function merge(): void {
    if (
      !snapshot ||
      !canMerge ||
      !selectedTarget ||
      targets.loading ||
      targets.refreshing ||
      targets.error
    )
      return

    const request = {
      sourcePartyId: party.id,
      targetPartyId: selectedTarget.id,
      sourceVersion: snapshot.version,
      targetVersion: selectedTarget.version,
      reasonCode: reasonCode.trim().toUpperCase()
    }

    if (!isPartyMergeRequest(request)) {
      action.setError('lifecycle.messages.targetRequired')

      return
    }

    void perform(
      PARTY_LIFECYCLE_METHODS.MERGE,
      request,

      t('lifecycle.messages.confirmMerge', {
        target: selectedTarget.displayName
      }),

      snapshot
    )
  }

  function refresh(): void {
    if (action.saving) return

    action.clearFeedback()

    lifecycle.refresh()

    if (mergeOpen) {
      targets.refresh()
    }
  }

  const error = action.error ?? lifecycle.error

  return (
    <section
      aria-label={t('sections.lifecycle')}
      aria-busy={lifecycle.loading || lifecycle.refreshing || action.saving}
      className="mb-panel space-y-3 rounded-app-md border border-line bg-surface p-3 sm:p-4"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-app-sm bg-surface-secondary text-content-secondary">
            <ShieldCheck size={21} aria-hidden="true" />
          </div>

          <h2 className="text-base font-semibold text-content">{t('sections.lifecycle')}</h2>
        </div>

        <button
          type="button"
          disabled={lifecycle.loading || lifecycle.refreshing || action.saving}
          className={partyButtonClass}
          title={t('actions.refresh')}
          aria-label={t('actions.refresh')}
          onClick={refresh}
        >
          <RefreshCw
            size={16}
            className={lifecycle.refreshing ? 'opacity-50' : ''}
            aria-hidden="true"
          />
        </button>
      </header>

      <div className="empty:hidden text-xs" aria-live="polite">
        {error ? (
          <p role="alert" className="text-danger">
            {t(error)}
          </p>
        ) : action.notice ? (
          <p className="font-medium text-success dark:text-emerald-300">{t(action.notice)}</p>
        ) : null}
      </div>

      {lifecycle.loading && !snapshot && (
        <div
          role="status"
          className="flex min-h-36 items-center justify-center gap-3 text-sm text-content-secondary"
        >
          <span className="size-2 rounded-full bg-brand" aria-hidden="true" />

          {t('lifecycle.messages.loading')}
        </div>
      )}

      {snapshot && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-app-md border border-line p-4">
              <p className="text-xs text-content-secondary">{t('fields.status')}</p>

              <p className="mt-2 text-sm font-semibold text-content">
                {t(`statuses.${snapshot.status}`)}
              </p>
            </div>

            <div className="rounded-app-md border border-line p-4">
              <p className="text-xs text-content-secondary">{t('fields.verificationStatus')}</p>

              <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-content">
                {snapshot.verificationStatus === 'VERIFIED' && (
                  <BadgeCheck size={17} className="text-success" aria-hidden="true" />
                )}

                {t(`verification.${snapshot.verificationStatus}`)}
              </p>
            </div>
          </div>

          {(snapshot.verificationReference ||
            snapshot.verificationExpiresAt ||
            snapshot.mergedIntoPartyId ||
            snapshot.archivedAt) && (
            <details className="rounded-app-md border border-line p-3">
              <summary className="cursor-pointer text-xs font-semibold text-content">
                {labels.details}
              </summary>

              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                {snapshot.verificationReference && (
                  <div className="min-w-0">
                    <dt className="text-xs text-content-secondary">
                      {t('lifecycle.fields.reference')}
                    </dt>

                    <dd className="mt-1 break-words text-sm text-content">
                      <bdi>{snapshot.verificationReference}</bdi>
                    </dd>
                  </div>
                )}

                {snapshot.verificationExpiresAt && (
                  <div>
                    <dt className="text-xs text-content-secondary">
                      {t('lifecycle.fields.expiresAt')}
                    </dt>

                    <dd className="mt-1 text-sm text-content">
                      {formattedDate(snapshot.verificationExpiresAt, i18n.language)}
                    </dd>
                  </div>
                )}

                {snapshot.mergedIntoPartyId && (
                  <div className="min-w-0">
                    <dt className="text-xs text-content-secondary">
                      {t('lifecycle.fields.mergedInto')}
                    </dt>

                    <dd className="mt-1 break-all text-xs text-content">
                      <bdi>{snapshot.mergedIntoPartyId}</bdi>
                    </dd>
                  </div>
                )}

                {snapshot.archivedAt && (
                  <div>
                    <dt className="text-xs text-content-secondary">{t('statuses.ARCHIVED')}</dt>

                    <dd className="mt-1 text-sm text-content">
                      {formattedDate(snapshot.archivedAt, i18n.language)}
                    </dd>
                  </div>
                )}
              </dl>
            </details>
          )}

          <div className="space-y-3 rounded-app-sm border border-line bg-surface-secondary/30 p-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-content">
              <Archive size={18} aria-hidden="true" />

              {labels.archive}
            </h3>

            <p className="text-xs leading-6 text-content-secondary">{labels.archiveHelp}</p>

            {snapshot.status === 'ARCHIVED' ? (
              <p className="text-sm text-content-secondary">{labels.archived}</p>
            ) : snapshot.status === 'MERGED' ? (
              <p className="text-sm text-content-secondary">{labels.merged}</p>
            ) : (
              <>
                {snapshot.isSystemProtected && (
                  <p className="text-xs text-danger">{labels.protected}</p>
                )}

                {snapshot.verificationStatus === 'PENDING' && (
                  <p className="text-xs text-content-secondary">{labels.pending}</p>
                )}

                {!['DRAFT', 'INACTIVE'].includes(snapshot.status) && (
                  <p className="text-xs text-content-secondary">{labels.deactivate}</p>
                )}

                {snapshot.archiveBlockers.length > 0 && (
                  <div className="rounded-app-sm bg-surface-secondary p-3">
                    <p className="text-xs font-semibold text-content">{labels.archiveBlocked}</p>

                    <ul className="mt-2 space-y-1.5 text-xs text-content-secondary">
                      {snapshot.archiveBlockers.map((key) => (
                        <li key={key} className="flex items-start gap-2">
                          <span
                            className="mt-1.5 size-1.5 shrink-0 rounded-full bg-current"
                            aria-hidden="true"
                          />

                          <span>
                            {key === 'roles'
                              ? labels.protected
                              : t(`lifecycle.dependencies.${key}`)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {snapshot.canArchive && (
                  <p className="text-xs text-success dark:text-emerald-300">
                    {labels.eligible}
                  </p>
                )}

                {canWrite && (
                  <button
                    type="button"
                    disabled={!canArchive}
                    onClick={archive}
                    className={`${partyButtonClass} text-danger`}
                  >
                    <Archive size={15} aria-hidden="true" />

                    {labels.archive}
                  </button>
                )}
              </>
            )}
          </div>

          {canVerify && (
            <details className="rounded-app-md border border-line p-4">
              <summary className="cursor-pointer text-sm font-semibold text-content">
                {t('lifecycle.sections.verification')}
              </summary>

              <div className="mt-3 space-y-3">
                <p className="text-xs leading-6 text-content-secondary">
                  {t('lifecycle.messages.manualReview')}
                </p>

                {snapshot.verificationStatus === 'PENDING' && (
                  <fieldset disabled={blocked} className="grid gap-3 sm:grid-cols-2">
                    <PartyField label={t('lifecycle.fields.reference')}>
                      <input
                        type="text"
                        dir="ltr"
                        maxLength={120}
                        value={reference}
                        className={partyInputClass}
                        placeholder={t('lifecycle.fields.referencePlaceholder')}
                        onChange={(event) => {
                          setReference(event.target.value)
                          action.clearFeedback()
                        }}
                      />
                    </PartyField>

                    <PartyField label={t('lifecycle.fields.expiresAt')}>
                      <input
                        type="date"
                        value={expiresAt}
                        className={partyInputClass}
                        onChange={(event) => {
                          setExpiresAt(event.target.value)
                          action.clearFeedback()
                        }}
                      />
                    </PartyField>
                  </fieldset>
                )}

                <div className="flex flex-wrap items-center gap-1.5">
                  {['UNVERIFIED', 'REJECTED', 'EXPIRED'].includes(snapshot.verificationStatus) && (
                    <button
                      type="button"
                      disabled={blocked}
                      className={partyButtonClass}
                      onClick={() => changeVerification('REQUEST')}
                    >
                      {t('lifecycle.actions.request')}
                    </button>
                  )}

                  {snapshot.verificationStatus === 'PENDING' && (
                    <>
                      <button
                        type="button"
                        disabled={blocked || !reference.trim()}
                        className={partyPrimaryClass}
                        onClick={() => changeVerification('VERIFY')}
                      >
                        {t('lifecycle.actions.verify')}
                      </button>

                      <button
                        type="button"
                        disabled={blocked || !reference.trim()}
                        className={partyButtonClass}
                        onClick={() => changeVerification('REJECT')}
                      >
                        {t('lifecycle.actions.reject')}
                      </button>
                    </>
                  )}

                  {snapshot.verificationStatus === 'VERIFIED' &&
                    snapshot.verificationExpiresAt &&
                    Date.parse(snapshot.verificationExpiresAt) <= Date.now() && (
                      <button
                        type="button"
                        disabled={blocked}
                        className={partyButtonClass}
                        onClick={() => changeVerification('EXPIRE')}
                      >
                        {t('lifecycle.actions.expire')}
                      </button>
                    )}
                </div>
              </div>
            </details>
          )}

          {canWrite && snapshot.status !== 'ARCHIVED' && snapshot.status !== 'MERGED' && (
            <div className="space-y-3 rounded-app-sm border border-line bg-surface-secondary/30 p-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-content">
                <ArrowRightLeft size={17} aria-hidden="true" />

                {labels.merge}
              </h3>

              {!snapshot.canMergeSource ? (
                <p className="text-xs leading-6 text-content-secondary">{labels.mergeBlocked}</p>
              ) : (
                <>
                  <p className="text-xs leading-6 text-content-secondary">
                    {t('lifecycle.messages.mergeGuidance')}
                  </p>

                  <button
                    type="button"
                    disabled={blocked}
                    aria-expanded={mergeOpen}
                    className={partyButtonClass}
                    onClick={() => {
                      setMergeOpen((value) => !value)
                      setTargetId('')
                      setTargetSearch('')
                      setTargetPage(1)
                      setReasonCode('DUPLICATE')

                      action.clearFeedback()
                    }}
                  >
                    {mergeOpen ? t('actions.cancel') : labels.merge}
                  </button>

                  {mergeOpen && (
                    <fieldset
                      disabled={action.saving}
                      className="space-y-3 border-t border-line pt-3"
                    >
                      <PartyField label={t('lifecycle.fields.targetSearch')}>
                        <div className="relative">
                          <Search
                            size={16}
                            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-content-muted"
                            aria-hidden="true"
                          />

                          <input
                            type="search"
                            maxLength={120}
                            className={`${partyInputClass} ps-10`}
                            value={targetSearch}
                            placeholder={t('lifecycle.fields.targetSearch')}
                            onChange={(event) => {
                              setTargetSearch(event.target.value)
                              setTargetId('')
                              setTargetPage(1)
                            }}
                          />
                        </div>
                      </PartyField>

                      {targets.error && (
                        <div
                          role="alert"
                          className="flex flex-wrap items-center justify-between gap-2 text-xs text-danger"
                        >
                          <span>{t(targets.error)}</span>

                          <button
                            type="button"
                            className={partyButtonClass}
                            onClick={targets.refresh}
                          >
                            {t('actions.refresh')}
                          </button>
                        </div>
                      )}

                      <PartyField label={t('lifecycle.fields.target')}>
                        <select
                          className={partyInputClass}
                          value={targetId}
                          disabled={targets.loading || targets.refreshing || Boolean(targets.error)}
                          onChange={(event) => setTargetId(event.target.value)}
                        >
                          <option value="">
                            {targets.loading
                              ? t('messages.loading')
                              : t('lifecycle.messages.selectTarget')}
                          </option>

                          {targetRows.map((target) => (
                            <option key={target.id} value={target.id}>
                              {target.displayName}
                              {' — '}
                              {target.code}
                            </option>
                          ))}
                        </select>
                      </PartyField>

                      {targetPages > 1 && (
                        <div className="flex items-center justify-between gap-3">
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

                      <div className="rounded-app-sm bg-surface-secondary px-3 py-2.5 text-xs text-content">
                        {labels.duplicate}
                      </div>

                      <details className="rounded-app-sm border border-line p-3">
                        <summary className="cursor-pointer text-xs text-content-secondary">
                          {labels.otherReason}
                        </summary>

                        <div className="mt-3">
                          <PartyField label={t('lifecycle.fields.reasonCode')}>
                            <input
                              type="text"
                              dir="ltr"
                              maxLength={40}
                              className={partyInputClass}
                              value={reasonCode}
                              onChange={(event) => setReasonCode(event.target.value.toUpperCase())}
                            />
                          </PartyField>
                        </div>
                      </details>

                      <button
                        type="button"
                        disabled={
                          !canMerge ||
                          !selectedTarget ||
                          targets.loading ||
                          targets.refreshing ||
                          Boolean(targets.error)
                        }
                        className={`${partyButtonClass} text-danger`}
                        onClick={merge}
                      >
                        {labels.merge}
                      </button>
                    </fieldset>
                  )}
                </>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}

export default function PartyLifecycleManager(props: Props): React.JSX.Element {
  const { t } = useTranslation('parties')

  if (!props.canViewSensitive) {
    return (
      <p className="rounded-app-md border border-line bg-surface p-4 text-sm text-content-secondary">
        {t('lifecycle.messages.restricted')}
      </p>
    )
  }

  return (
    <LifecycleContent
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
