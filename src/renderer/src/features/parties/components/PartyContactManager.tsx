import { useCallback, useEffect, useRef, useState } from 'react'
import { Mail, Plus, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  PARTY_CONTACT_METHODS,
  PARTY_CONTACT_TYPES,
  PARTY_CONTACT_STATUSES,
  isCreatePartyContactRequest,
  isUpdatePartyContactRequest
} from '../../../../../shared/contracts/party-contacts'
import type {
  PartyContactType,
  PartyContactStatus,
  PartyContactRecord,
  PartyContactFields,
  PartyContactListResult,
  CreatePartyContactRequest,
  UpdatePartyContactRequest,
  ChangePartyContactStatusRequest
} from '../../../../../shared/contracts/party-contacts'
import { PARTY_PRIVACY_LEVELS } from '../../../../../shared/contracts/parties'
import type { PartyPrivacyLevel, PartyRecord } from '../../../../../shared/contracts/parties'
import { partiesErrorKey } from '../hooks/useParties'

interface Props {
  readonly party: PartyRecord
  readonly identityKey: string
  readonly canManage: boolean
  readonly canViewSensitive: boolean
  readonly canManageSensitive: boolean
}

interface ContactDraft {
  contactType: PartyContactType
  value: string
  label: string
  contactPersonName: string
  department: string
  extensionNumber: string
  isPrimary: boolean
  isPreferred: boolean
  isBillingContact: boolean
  isSalesContact: boolean
  isPurchasingContact: boolean
  privacyLevel: PartyPrivacyLevel
  sortOrder: number
}

type Editor = { readonly contact: PartyContactRecord | null } | null

const inputClass =
  'min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand'

const defaults: ContactDraft = {
  contactType: 'EMAIL',
  value: '',
  label: '',
  contactPersonName: '',
  department: '',
  extensionNumber: '',
  isPrimary: false,
  isPreferred: false,
  isBillingContact: false,
  isSalesContact: false,
  isPurchasingContact: false,
  privacyLevel: 'TENANT',
  sortOrder: 0
}

const contactFields = [
  'contactType', 'value', 'label', 'contactPersonName', 'department',
  'extensionNumber', 'isPrimary', 'isPreferred', 'isBillingContact',
  'isSalesContact', 'isPurchasingContact', 'privacyLevel', 'sortOrder'
] as const

const contactApi = {
  list(partyId: string, page: number, status: PartyContactStatus | 'ALL') {
    return window.api.rpc.invoke<PartyContactListResult>(PARTY_CONTACT_METHODS.LIST, {
      partyId, page, pageSize: 25, status
    })
  },
  create(request: CreatePartyContactRequest) {
    return window.api.rpc.invoke<PartyContactRecord>(PARTY_CONTACT_METHODS.CREATE, request)
  },
  update(request: UpdatePartyContactRequest) {
    return window.api.rpc.invoke<PartyContactRecord>(PARTY_CONTACT_METHODS.UPDATE, request)
  },
  changeStatus(request: ChangePartyContactStatusRequest) {
    return window.api.rpc.invoke<PartyContactRecord>(PARTY_CONTACT_METHODS.STATUS, request)
  }
}

function toDraft(contact: PartyContactRecord | null): ContactDraft {
  if (!contact) return { ...defaults }
  return {
    contactType: contact.contactType,
    value: contact.value,
    label: contact.label ?? '',
    contactPersonName: contact.contactPersonName ?? '',
    department: contact.department ?? '',
    extensionNumber: contact.extensionNumber ?? '',
    isPrimary: contact.isPrimary,
    isPreferred: contact.isPreferred,
    isBillingContact: contact.isBillingContact,
    isSalesContact: contact.isSalesContact,
    isPurchasingContact: contact.isPurchasingContact,
    privacyLevel: contact.privacyLevel,
    sortOrder: contact.sortOrder
  }
}

function textOrNull(value: string): string | null {
  return value.trim() || null
}

function toValues(draft: ContactDraft): PartyContactFields {
  return {
    ...draft,
    value: draft.value.trim(),
    label: textOrNull(draft.label),
    contactPersonName: textOrNull(draft.contactPersonName),
    department: textOrNull(draft.department),
    extensionNumber: textOrNull(draft.extensionNumber)
  }
}

export default function PartyContactManager({
  party, identityKey, canManage, canViewSensitive, canManageSensitive
}: Props): React.JSX.Element {
  const { t } = useTranslation('parties')
  const [items, setItems] = useState<readonly PartyContactRecord[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<PartyContactStatus | 'ALL'>('ALL')
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editor, setEditor] = useState<Editor>(null)
  const [draft, setDraft] = useState<ContactDraft>({ ...defaults })
  const busyRef = useRef(false)
  const refresh = useCallback(() => setRevision((previous) => previous + 1), [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    void contactApi.list(party.id, page, status).then((result) => {
      if (cancelled) return
      if (!result || !Array.isArray(result.items) ||
          !Number.isSafeInteger(result.total) || result.total < 0 ||
          result.page !== page || result.pageSize !== 25 ||
          !result.items.every((item) =>
            item && item.partyId === party.id && typeof item.value === 'string' &&
            Number.isSafeInteger(item.version))) {
        throw new Error('INVALID_PARTY_CONTACT_LIST_RESPONSE')
      }
      setItems(result.items)
      setTotal(result.total)
    }).catch((caught: unknown) => {
      if (cancelled) return
      setItems([])
      setTotal(0)
      setError(partiesErrorKey(caught))
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => { cancelled = true }
  }, [party.id, identityKey, page, status, revision])

  const isPrivateParent = party.isSensitive || party.privacyLevel !== 'TENANT'
  const canWrite = canManage && !party.isSystemProtected &&
    !['BLOCKED', 'MERGED', 'ARCHIVED'].includes(party.status) &&
    (!isPrivateParent || (canViewSensitive && canManageSensitive))
  const editable = (contact: PartyContactRecord): boolean =>
    canWrite && contact.status !== 'ARCHIVED' &&
    (contact.privacyLevel === 'TENANT' || (canViewSensitive && canManageSensitive))

  const startEditor = (contact: PartyContactRecord | null): void => {
    if (!canWrite || (contact && !editable(contact))) return
    setEditor({ contact })
    setDraft(toDraft(contact))
    setError(null)
    setNotice(null)
  }

  const save = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!editor || !canWrite || busyRef.current) return
    const values = toValues(draft)
    if (values.privacyLevel !== 'TENANT' && !canManageSensitive) {
      setError('errors.ACCESS_DENIED')
      return
    }

    const original = editor.contact
    let task: () => Promise<PartyContactRecord>
    if (original) {
      if (!editable(original)) return
      const before = toValues(toDraft(original))
      const changes: Record<string, unknown> = {}
      for (const field of contactFields) {
        if (values[field] !== before[field]) changes[field] = values[field]
      }
      if (Object.keys(changes).length === 0) {
        setNotice('contacts.messages.noChanges')
        return
      }
      const request: UpdatePartyContactRequest = {
        partyId: party.id,
        contactId: original.id,
        version: original.version,
        changes: changes as Partial<PartyContactFields>
      }
      if (!isUpdatePartyContactRequest(request)) {
        setError('errors.INVALID_PAYLOAD')
        return
      }
      task = () => contactApi.update(request)
    } else {
      const request: CreatePartyContactRequest = { partyId: party.id, ...values }
      if (!isCreatePartyContactRequest(request)) {
        setError('errors.INVALID_PAYLOAD')
        return
      }
      task = () => contactApi.create(request)
    }

    busyRef.current = true
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await task()
      setEditor(null)
      setNotice(original ? 'contacts.messages.updated' : 'contacts.messages.created')
      refresh()
    } catch (caught: unknown) {
      setError(partiesErrorKey(caught))
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const changeStatus = async (
    contact: PartyContactRecord, next: PartyContactStatus
  ): Promise<void> => {
    if (!editable(contact) || busyRef.current || contact.status === next) return
    if (!window.confirm(t('contacts.messages.confirmStatus', {
      status: t(`contacts.statuses.${next}`)
    }))) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await contactApi.changeStatus({
        partyId: party.id,
        contactId: contact.id,
        version: contact.version,
        status: next
      })
      setEditor(null)
      setNotice('contacts.messages.statusChanged')
      refresh()
    } catch (caught: unknown) {
      setError(partiesErrorKey(caught))
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const field = (key: 'label' | 'contactPersonName' | 'department' | 'extensionNumber', maxLength: number) => (
    <label className="block space-y-1.5">
      <span className="text-xs font-semibold text-content-secondary">{t(`contacts.fields.${key}`)}</span>
      <input className={inputClass} maxLength={maxLength} value={draft[key]}
        onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} />
    </label>
  )

  return (
    <section className="mt-6 border-t border-line pt-6" aria-label={t('sections.contacts')}>
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-base font-bold text-content">
          <Mail size={18} aria-hidden="true" />{t('sections.contacts')}
        </h3>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={refresh} disabled={loading || busy}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">
            <RefreshCw size={15} aria-hidden="true" />{t('actions.refresh')}
          </button>
          {canWrite && (
            <button type="button" onClick={() => startEditor(null)} disabled={busy}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand px-3 text-xs font-semibold text-white disabled:opacity-50">
              <Plus size={15} aria-hidden="true" />{t('contacts.actions.new')}
            </button>
          )}
        </div>
      </header>

      {error && <p role="alert" className="mb-3 rounded-lg border border-line p-3 text-sm text-danger">{t(error)}</p>}
      {notice && <p role="status" className="mb-3 rounded-lg border border-line p-3 text-sm text-content">{t(notice)}</p>}

      {editor && (
        <form onSubmit={(event) => void save(event)} className="mb-5 space-y-4 rounded-xl border border-line bg-surface-secondary p-4">
          <h4 className="font-semibold text-content">{t(editor.contact ? 'contacts.actions.edit' : 'contacts.actions.new')}</h4>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-content-secondary">{t('contacts.fields.contactType')}</span>
              <select className={inputClass} value={draft.contactType}
                onChange={(event) => setDraft((current) => ({ ...current, contactType: event.target.value as PartyContactType }))}>
                {PARTY_CONTACT_TYPES.map((type) => (
                  <option key={type} value={type}>{t(`contacts.types.${type}`)}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5 sm:col-span-2">
              <span className="text-xs font-semibold text-content-secondary">{t('contacts.fields.value')}</span>
              <input className={inputClass} required maxLength={500} value={draft.value}
                onChange={(event) => setDraft((current) => ({ ...current, value: event.target.value }))} />
            </label>
            {field('label', 100)}
            {field('contactPersonName', 150)}
            {field('department', 100)}
            {field('extensionNumber', 20)}
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-content-secondary">{t('contacts.fields.privacyLevel')}</span>
              <select className={inputClass} value={draft.privacyLevel}
                onChange={(event) => setDraft((current) => ({ ...current, privacyLevel: event.target.value as PartyPrivacyLevel }))}>
                {PARTY_PRIVACY_LEVELS.filter((level) => level === 'TENANT' ||
                  (canManageSensitive && canViewSensitive)).map((level) => (
                  <option key={level} value={level}>{t(`privacy.${level}`)}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-content-secondary">{t('contacts.fields.sortOrder')}</span>
              <input className={inputClass} type="number" min={-10000} max={10000} step={1} value={draft.sortOrder}
                onChange={(event) => setDraft((current) => ({ ...current, sortOrder: Number(event.target.value) }))} />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(['isPrimary', 'isPreferred', 'isBillingContact', 'isSalesContact', 'isPurchasingContact'] as const).map((key) => (
              <label key={key} className="flex items-center gap-2 text-sm text-content">
                <input type="checkbox" checked={draft[key]}
                  onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.checked }))} />
                {t(`contacts.fields.${key}`)}
              </label>
            ))}
          </div>
          <p className="text-xs text-content-secondary">{t('contacts.messages.normalization')}</p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy}
              className="min-h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">
              {t(busy ? 'contacts.actions.saving' : 'contacts.actions.save')}
            </button>
            <button type="button" disabled={busy} onClick={() => setEditor(null)}
              className="min-h-10 rounded-lg border border-line px-4 text-sm text-content disabled:opacity-50">
              {t('actions.cancel')}
            </button>
          </div>
        </form>
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-xs text-content-secondary">
          {t('contacts.fields.status')}
          <select className="min-h-9 rounded-lg border border-line bg-surface px-2 text-sm text-content" value={status}
            onChange={(event) => { setPage(1); setStatus(event.target.value as PartyContactStatus | 'ALL') }}>
            <option value="ALL">{t('contacts.statuses.ALL')}</option>
            {PARTY_CONTACT_STATUSES.map((value) => (
              <option key={value} value={value}>{t(`contacts.statuses.${value}`)}</option>
            ))}
          </select>
        </label>
        <span className="text-xs text-content-secondary">{t('contacts.messages.total', { count: total })}</span>
      </div>

      {loading && <p role="status" className="py-4 text-sm text-content-secondary">{t('contacts.messages.loading')}</p>}
      {!loading && !error && items.length === 0 && (
        <p className="rounded-lg bg-surface-secondary p-4 text-sm text-content-secondary">{t('contacts.messages.empty')}</p>
      )}
      {!loading && items.length > 0 && (
        <div className="grid gap-3 lg:grid-cols-2">
          {items.map((contact) => (
            <article key={contact.id} className="min-w-0 rounded-xl border border-line p-4">
              <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-content-secondary">{t(`contacts.types.${contact.contactType}`)}</p>
                  <p className="mt-1 break-all font-semibold text-content" dir="auto">{contact.value}</p>
                </div>
                <span className="rounded-lg bg-surface-secondary px-2 py-1 text-xs text-content-secondary">
                  {t(`contacts.statuses.${contact.status}`)}
                </span>
              </div>
              <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-content-secondary">
                {contact.label && <span>{contact.label}</span>}
                {contact.contactPersonName && <span>{contact.contactPersonName}</span>}
                {contact.department && <span>{contact.department}</span>}
                {contact.extensionNumber && <span>{t('contacts.fields.extensionNumber')}: {contact.extensionNumber}</span>}
              </div>
              <div className="mb-3 flex flex-wrap gap-2 text-xs text-content-secondary">
                {contact.isPrimary && <span>{t('contacts.fields.isPrimary')}</span>}
                {contact.isPreferred && <span>{t('contacts.fields.isPreferred')}</span>}
                {contact.isBillingContact && <span>{t('contacts.fields.isBillingContact')}</span>}
                {contact.isSalesContact && <span>{t('contacts.fields.isSalesContact')}</span>}
                {contact.isPurchasingContact && <span>{t('contacts.fields.isPurchasingContact')}</span>}
                {contact.privacyLevel !== 'TENANT' && <span>{t(`privacy.${contact.privacyLevel}`)}</span>}
                <span>{t(`contacts.verification.${contact.verificationStatus}`)}</span>
              </div>
              {editable(contact) && (
                <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                  <button type="button" disabled={busy} onClick={() => startEditor(contact)}
                    className="min-h-9 rounded-lg border border-line px-3 text-xs font-semibold text-content disabled:opacity-50">
                    {t('contacts.actions.edit')}
                  </button>
                  {contact.status === 'ACTIVE' && (
                    <button type="button" disabled={busy} onClick={() => void changeStatus(contact, 'INACTIVE')}
                      className="min-h-9 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">
                      {t('contacts.actions.deactivate')}
                    </button>
                  )}
                  {contact.status === 'INACTIVE' && (
                    <button type="button" disabled={busy} onClick={() => void changeStatus(contact, 'ACTIVE')}
                      className="min-h-9 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">
                      {t('contacts.actions.activate')}
                    </button>
                  )}
                  <button type="button" disabled={busy} onClick={() => void changeStatus(contact, 'ARCHIVED')}
                    className="min-h-9 rounded-lg border border-line px-3 text-xs text-danger disabled:opacity-50">
                    {t('contacts.actions.archive')}
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      {total > 25 && (
        <div className="mt-4 flex items-center justify-end gap-3 text-xs text-content-secondary">
          <button type="button" disabled={loading || page <= 1} onClick={() => setPage((value) => value - 1)}
            className="min-h-9 rounded-lg border border-line px-3 disabled:opacity-50">{t('actions.previous')}</button>
          <span>{t('pagination.page', { page, total: Math.max(1, Math.ceil(total / 25)) })}</span>
          <button type="button" disabled={loading || page * 25 >= total} onClick={() => setPage((value) => value + 1)}
            className="min-h-9 rounded-lg border border-line px-3 disabled:opacity-50">{t('actions.next')}</button>
        </div>
      )}
    </section>
  )
}
