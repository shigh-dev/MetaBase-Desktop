import { useCallback, useEffect, useRef, useState } from 'react'
import { Archive, ArrowRightLeft, BadgeCheck, RefreshCw, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  PARTY_LIFECYCLE_METHODS
} from '../../../../../shared/contracts/party-lifecycle'
import type {
  PartyLifecycleSnapshot,
  PartyVerificationAction,
  PartyVerificationRequest,
  PartyMergeRequest
} from '../../../../../shared/contracts/party-lifecycle'
import type { PartyRecord, PartyListResult } from '../../../../../shared/contracts/parties'
import { PARTIES_METHODS } from '../../../../../shared/contracts/parties'
import { partiesErrorKey } from '../hooks/useParties'

interface Props {
  readonly party: PartyRecord
  readonly identityKey: string
  readonly canManage: boolean
  readonly canChangeStatus: boolean
  readonly canViewSensitive: boolean
  readonly canManageSensitive: boolean
  readonly onUpdated: () => void
}

const inputClass =
  'min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand'

const lifecycleApi = {
  get(partyId: string): Promise<PartyLifecycleSnapshot> {
    return window.api.rpc.invoke<PartyLifecycleSnapshot>(PARTY_LIFECYCLE_METHODS.GET, { partyId })
  },
  verification(request: PartyVerificationRequest): Promise<PartyLifecycleSnapshot> {
    return window.api.rpc.invoke<PartyLifecycleSnapshot>(PARTY_LIFECYCLE_METHODS.VERIFICATION, request)
  },
  archive(partyId: string, version: number): Promise<PartyLifecycleSnapshot> {
    return window.api.rpc.invoke<PartyLifecycleSnapshot>(PARTY_LIFECYCLE_METHODS.ARCHIVE, { partyId, version })
  },
  merge(request: PartyMergeRequest): Promise<PartyLifecycleSnapshot> {
    return window.api.rpc.invoke<PartyLifecycleSnapshot>(PARTY_LIFECYCLE_METHODS.MERGE, request)
  },
  targets(search: string, type: PartyRecord['type']): Promise<PartyListResult> {
    return window.api.rpc.invoke<PartyListResult>(PARTIES_METHODS.LIST, {
      page: 1, pageSize: 25, search, type, status: 'ACTIVE'
    })
  }
}

function validSnapshot(value: unknown, partyId: string): value is PartyLifecycleSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const item = value as Partial<PartyLifecycleSnapshot>
  return item.partyId === partyId && typeof item.version === 'number' &&
    Number.isSafeInteger(item.version) && item.version > 0 &&
    typeof item.verificationStatus === 'string' &&
    Array.isArray(item.blockers) &&
    typeof item.canArchive === 'boolean' && typeof item.canMergeSource === 'boolean'
}

export default function PartyLifecycleManager({
  party, identityKey, canManage, canChangeStatus,
  canViewSensitive, canManageSensitive, onUpdated
}: Props): React.JSX.Element {
  const { t } = useTranslation('parties')
  const [snapshot, setSnapshot] = useState<PartyLifecycleSnapshot | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  const [reference, setReference] = useState('')
  const [expiresAt, setExpiresAt] = useState('')
  const [targetSearch, setTargetSearch] = useState('')
  const [targets, setTargets] = useState<readonly PartyRecord[]>([])
  const [targetId, setTargetId] = useState('')
  const [reasonCode, setReasonCode] = useState('DUPLICATE')
  const [searching, setSearching] = useState(false)
  const busy = useRef(false)
  const refresh = useCallback(() => setRevision((value) => value + 1), [])
  const canWrite = canManage && canChangeStatus && canViewSensitive && canManageSensitive &&
    !party.isSystemProtected

  useEffect(() => {
    if (!canViewSensitive) {
      setSnapshot(null)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    void lifecycleApi.get(party.id).then((result) => {
      if (cancelled) return
      if (!validSnapshot(result, party.id)) throw new Error('INVALID_LIFECYCLE_RESPONSE')
      setSnapshot(result)
    }).catch((caught: unknown) => {
      if (!cancelled) {
        setSnapshot(null)
        setError(partiesErrorKey(caught))
      }
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [party.id, party.version, identityKey, revision, canViewSensitive])

  useEffect(() => {
    if (!canWrite || !snapshot?.canMergeSource) {
      setTargets([])
      setTargetId('')
      return
    }
    let cancelled = false
    const timer = window.setTimeout(() => {
      setSearching(true)
      void lifecycleApi.targets(targetSearch.trim(), party.type).then((result) => {
        if (cancelled) return
        if (!result || !Array.isArray(result.items) || result.page !== 1 ||
          result.pageSize !== 25 || !Number.isSafeInteger(result.total) ||
          !result.items.every((item) => item && item.type === party.type && item.status === 'ACTIVE')) {
          throw new Error('INVALID_PARTY_TARGET_RESPONSE')
        }
        const available = result.items.filter((item) =>
          item.id !== party.id && !item.isSystemProtected
        )
        setTargets(available)
        setTargetId((current) => available.some((item) => item.id === current) ? current : '')
      }).catch((caught: unknown) => {
        if (!cancelled) {
          setTargets([])
          setTargetId('')
          setError(partiesErrorKey(caught))
        }
      }).finally(() => { if (!cancelled) setSearching(false) })
    }, 300)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [party.id, party.type, identityKey, canWrite, snapshot?.canMergeSource, targetSearch])

  async function perform(action: () => Promise<PartyLifecycleSnapshot>, confirmation: string): Promise<void> {
    if (busy.current || !canWrite || !window.confirm(confirmation)) return
    busy.current = true
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const result = await action()
      if (!validSnapshot(result, party.id)) throw new Error('INVALID_LIFECYCLE_RESPONSE')
      setSnapshot(result)
      setReference('')
      setExpiresAt('')
      setTargetId('')
      setNotice('lifecycle.messages.saved')
      onUpdated()
    } catch (caught: unknown) {
      setError(partiesErrorKey(caught))
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  function changeVerification(action: PartyVerificationAction): void {
    if (!snapshot || !canWrite) return
    let request: PartyVerificationRequest
    if (action === 'VERIFY') {
      request = {
        partyId: party.id, version: snapshot.version, action,
        reference: reference.trim(),
        expiresAt: expiresAt ? `${expiresAt}T00:00:00.000Z` : null
      }
    } else if (action === 'REJECT') {
      request = { partyId: party.id, version: snapshot.version, action, reference: reference.trim() }
    } else {
      request = { partyId: party.id, version: snapshot.version, action }
    }
    if ((action === 'VERIFY' || action === 'REJECT') && !/^[A-Za-z0-9][A-Za-z0-9._:/-]{3,119}$/.test(reference.trim())) {
      setError('lifecycle.messages.referenceRequired')
      return
    }
    void perform(() => lifecycleApi.verification(request), t('lifecycle.messages.confirmVerification'))
  }

  function archive(): void {
    if (!snapshot?.canArchive) return
    void perform(
      () => lifecycleApi.archive(party.id, snapshot.version),
      t('lifecycle.messages.confirmArchive')
    )
  }

  function merge(): void {
    if (!snapshot?.canMergeSource) return
    const target = targets.find((item) => item.id === targetId)
    if (!target || !/^[A-Z][A-Z0-9_-]{2,39}$/.test(reasonCode)) {
      setError('lifecycle.messages.targetRequired')
      return
    }
    void perform(
      () => lifecycleApi.merge({
        sourcePartyId: party.id,
        targetPartyId: target.id,
        sourceVersion: snapshot.version,
        targetVersion: target.version,
        reasonCode
      }),
      t('lifecycle.messages.confirmMerge', { target: target.displayName })
    )
  }

  if (!canViewSensitive) {
    return (
      <section className="mt-6 rounded-2xl border border-line p-4">
        <h3 className="font-semibold text-content">{t('sections.lifecycle')}</h3>
        <p className="mt-2 text-sm text-content-secondary">{t('lifecycle.messages.restricted')}</p>
      </section>
    )
  }

  return (
    <section className="mt-6 space-y-5 rounded-2xl border border-line p-4 sm:p-5" aria-label={t('sections.lifecycle')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-lg font-semibold text-content">
          <BadgeCheck size={20} aria-hidden="true" />{t('sections.lifecycle')}
        </h3>
        <button type="button" disabled={loading || saving} onClick={refresh}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line px-3 text-xs font-semibold text-content disabled:opacity-50">
          <RefreshCw size={15} aria-hidden="true" />{t('actions.refresh')}
        </button>
      </div>
      {loading && <p role="status" className="text-sm text-content-secondary">{t('lifecycle.messages.loading')}</p>}
      {error && <p role="alert" className="text-sm text-danger">{t(error)}</p>}
      {notice && <p role="status" className="text-sm text-content">{t(notice)}</p>}
      {snapshot && (
        <>
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <div className="rounded-xl bg-surface-secondary p-3">
              <dt className="text-xs text-content-secondary">{t('fields.verificationStatus')}</dt>
              <dd className="mt-1 text-sm font-semibold text-content">{t(`verification.${snapshot.verificationStatus}`)}</dd>
            </div>
            <div className="rounded-xl bg-surface-secondary p-3">
              <dt className="text-xs text-content-secondary">{t('lifecycle.fields.reference')}</dt>
              <dd dir="ltr" className="mt-1 break-all text-sm text-content">{snapshot.verificationReference ?? '—'}</dd>
            </div>
            <div className="rounded-xl bg-surface-secondary p-3">
              <dt className="text-xs text-content-secondary">{t('lifecycle.fields.expiresAt')}</dt>
              <dd dir="ltr" className="mt-1 text-sm text-content">{snapshot.verificationExpiresAt ?? '—'}</dd>
            </div>
            {snapshot.mergedIntoPartyId && (
              <div className="rounded-xl bg-surface-secondary p-3 sm:col-span-2">
                <dt className="text-xs text-content-secondary">{t('lifecycle.fields.mergedInto')}</dt>
                <dd dir="ltr" className="mt-1 break-all text-sm text-content">{snapshot.mergedIntoPartyId}</dd>
              </div>
            )}
          </dl>
          <p className="text-xs leading-6 text-content-secondary">{t('lifecycle.messages.manualReview')}</p>
          {canWrite && !['BLOCKED', 'MERGED', 'ARCHIVED'].includes(snapshot.status) && (
            <div className="space-y-3 rounded-xl bg-surface-secondary p-4">
              <h4 className="font-semibold text-content">{t('lifecycle.sections.verification')}</h4>
              {['PENDING'].includes(snapshot.verificationStatus) && (
                <div className="grid gap-3 md:grid-cols-2">
                  <label className="text-xs text-content-secondary">
                    {t('lifecycle.fields.reference')}
                    <input className={inputClass} dir="ltr" maxLength={120} value={reference}
                      onChange={(event) => setReference(event.target.value)}
                      placeholder={t('lifecycle.fields.referencePlaceholder')} />
                  </label>
                  <label className="text-xs text-content-secondary">
                    {t('lifecycle.fields.expiresAt')}
                    <input className={inputClass} type="date" value={expiresAt}
                      onChange={(event) => setExpiresAt(event.target.value)} />
                  </label>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {['UNVERIFIED', 'REJECTED', 'EXPIRED'].includes(snapshot.verificationStatus) && (
                  <button type="button" disabled={saving} onClick={() => changeVerification('REQUEST')}
                    className="min-h-10 rounded-xl border border-line px-4 text-sm font-semibold text-content disabled:opacity-50">
                    {t('lifecycle.actions.request')}
                  </button>
                )}
                {snapshot.verificationStatus === 'PENDING' && (
                  <>
                    <button type="button" disabled={saving} onClick={() => changeVerification('VERIFY')}
                      className="min-h-10 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">
                      {t('lifecycle.actions.verify')}
                    </button>
                    <button type="button" disabled={saving} onClick={() => changeVerification('REJECT')}
                      className="min-h-10 rounded-xl border border-line px-4 text-sm font-semibold text-content disabled:opacity-50">
                      {t('lifecycle.actions.reject')}
                    </button>
                  </>
                )}
                {snapshot.verificationStatus === 'VERIFIED' && snapshot.verificationExpiresAt &&
                  Date.parse(snapshot.verificationExpiresAt) <= Date.now() && (
                    <button type="button" disabled={saving} onClick={() => changeVerification('EXPIRE')}
                      className="min-h-10 rounded-xl border border-line px-4 text-sm font-semibold text-content disabled:opacity-50">
                      {t('lifecycle.actions.expire')}
                    </button>
                  )}
              </div>
            </div>
          )}
          <div className="space-y-3 rounded-xl bg-surface-secondary p-4">
            <h4 className="flex items-center gap-2 font-semibold text-content">
              <Archive size={17} aria-hidden="true" />{t('lifecycle.sections.retirement')}
            </h4>
            <p className="text-xs leading-6 text-content-secondary">{t('lifecycle.messages.guardExplanation')}</p>
            {snapshot.blockers.length > 0 && (
              <div>
                <p className="text-sm font-semibold text-content">{t('lifecycle.messages.blockedBy')}</p>
                <ul className="mt-2 list-inside list-disc text-xs text-content-secondary">
                  {snapshot.blockers.map((key) => <li key={key}>{t(`lifecycle.dependencies.${key}`)}</li>)}
                </ul>
              </div>
            )}
            {canWrite && snapshot.canArchive && (
              <button type="button" disabled={saving} onClick={archive}
                className="min-h-10 rounded-xl border border-line px-4 text-sm font-semibold text-danger disabled:opacity-50">
                {t('lifecycle.actions.archive')}
              </button>
            )}
            {canWrite && snapshot.canMergeSource && (
              <div className="space-y-3 border-t border-line pt-4">
                <h5 className="flex items-center gap-2 font-semibold text-content">
                  <ArrowRightLeft size={17} aria-hidden="true" />{t('lifecycle.sections.merge')}
                </h5>
                <p className="text-xs leading-6 text-content-secondary">{t('lifecycle.messages.mergeGuidance')}</p>
                <label className="block text-xs text-content-secondary">
                  {t('lifecycle.fields.targetSearch')}
                  <span className="relative mt-1 block">
                    <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2" />
                    <input type="search" maxLength={120} className={`${inputClass} ps-10`}
                      value={targetSearch} onChange={(event) => setTargetSearch(event.target.value)} />
                  </span>
                </label>
                <label className="block text-xs text-content-secondary">
                  {t('lifecycle.fields.target')}
                  <select className={`${inputClass} mt-1`} value={targetId}
                    disabled={searching} onChange={(event) => setTargetId(event.target.value)}>
                    <option value="">{t('lifecycle.messages.selectTarget')}</option>
                    {targets.map((target) => (
                      <option key={target.id} value={target.id}>{target.code} — {target.displayName}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs text-content-secondary">
                  {t('lifecycle.fields.reasonCode')}
                  <input dir="ltr" className={`${inputClass} mt-1`} maxLength={40}
                    value={reasonCode} onChange={(event) => setReasonCode(event.target.value.toUpperCase())} />
                </label>
                <button type="button" disabled={saving || !targetId} onClick={merge}
                  className="min-h-10 rounded-xl border border-line px-4 text-sm font-semibold text-danger disabled:opacity-50">
                  {t('lifecycle.actions.merge')}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}
