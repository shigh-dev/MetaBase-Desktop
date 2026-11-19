import { useCallback, useEffect, useRef, useState } from 'react'
import { MapPin, Plus, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  PARTY_ADDRESS_METHODS, PARTY_ADDRESS_TYPES, PARTY_ADDRESS_STATUSES,
  isCreatePartyAddressRequest, isUpdatePartyAddressRequest
} from '../../../../../shared/contracts/party-addresses'
import type {
  PartyAddressType, PartyAddressStatus, PartyAddressFields,
  PartyAddressRecord, PartyAddressListResult,
  CreatePartyAddressRequest, UpdatePartyAddressRequest,
  ChangePartyAddressStatusRequest
} from '../../../../../shared/contracts/party-addresses'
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
type TextKey =
  'label' | 'recipientName' | 'organizationName' | 'contactPersonName' |
  'contactPhone' | 'addressLine1' | 'addressLine2' | 'landmark' |
  'district' | 'city' | 'province' | 'stateOrRegion' | 'postalCode' |
  'deliveryInstructions' | 'internalNotes'
interface Draft {
  addressType: PartyAddressType
  addressLine1: string
  countryCode: string
  label: string
  recipientName: string
  organizationName: string
  contactPersonName: string
  contactPhone: string
  addressLine2: string
  landmark: string
  district: string
  city: string
  province: string
  stateOrRegion: string
  postalCode: string
  latitudeE7: string
  longitudeE7: string
  deliveryInstructions: string
  internalNotes: string
  isPrimary: boolean
  isDefaultBilling: boolean
  isDefaultShipping: boolean
  privacyLevel: PartyPrivacyLevel
  sortOrder: number
}
const inputClass =
  'min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand'
const defaults: Draft = {
  addressType: 'OTHER', addressLine1: '', addressLine2: '', countryCode: 'AF',
  label: '', recipientName: '', organizationName: '', contactPersonName: '',
  contactPhone: '', landmark: '', district: '', city: '', province: '',
  stateOrRegion: '', postalCode: '', latitudeE7: '', longitudeE7: '',
  deliveryInstructions: '', internalNotes: '', isPrimary: false,
  isDefaultBilling: false, isDefaultShipping: false,
  privacyLevel: 'TENANT', sortOrder: 0
}
const textFields: readonly { readonly key: TextKey; readonly max: number; readonly wide?: boolean }[] = [
  { key: 'label', max: 100 }, { key: 'recipientName', max: 150 },
  { key: 'organizationName', max: 180 }, { key: 'contactPersonName', max: 150 },
  { key: 'contactPhone', max: 32 }, { key: 'addressLine1', max: 300, wide: true },
  { key: 'addressLine2', max: 300, wide: true }, { key: 'landmark', max: 200 },
  { key: 'district', max: 100 }, { key: 'city', max: 100 },
  { key: 'province', max: 100 }, { key: 'stateOrRegion', max: 100 },
  { key: 'postalCode', max: 24 }, { key: 'deliveryInstructions', max: 1000, wide: true },
  { key: 'internalNotes', max: 2000, wide: true }
]
const fields = [
  'addressType', 'addressLine1', 'countryCode', 'label', 'recipientName',
  'organizationName', 'contactPersonName', 'contactPhone', 'addressLine2',
  'landmark', 'district', 'city', 'province', 'stateOrRegion', 'postalCode',
  'latitudeE7', 'longitudeE7', 'deliveryInstructions', 'internalNotes',
  'isPrimary', 'isDefaultBilling', 'isDefaultShipping', 'privacyLevel', 'sortOrder'
] as const
const api = {
  list(partyId: string, page: number, status: PartyAddressStatus | 'ALL') {
    return window.api.rpc.invoke<PartyAddressListResult>(PARTY_ADDRESS_METHODS.LIST, {
      partyId, page, pageSize: 25, status
    })
  },
  create(request: CreatePartyAddressRequest) {
    return window.api.rpc.invoke<PartyAddressRecord>(PARTY_ADDRESS_METHODS.CREATE, request)
  },
  update(request: UpdatePartyAddressRequest) {
    return window.api.rpc.invoke<PartyAddressRecord>(PARTY_ADDRESS_METHODS.UPDATE, request)
  },
  changeStatus(request: ChangePartyAddressStatusRequest) {
    return window.api.rpc.invoke<PartyAddressRecord>(PARTY_ADDRESS_METHODS.STATUS, request)
  }
}
function draftOf(row: PartyAddressRecord | null): Draft {
  if (!row) return { ...defaults }
  return {
    addressType: row.addressType, addressLine1: row.addressLine1,
    countryCode: row.countryCode, label: row.label ?? '',
    recipientName: row.recipientName ?? '', organizationName: row.organizationName ?? '',
    contactPersonName: row.contactPersonName ?? '', contactPhone: row.contactPhone ?? '',
    addressLine2: row.addressLine2 ?? '', landmark: row.landmark ?? '',
    district: row.district ?? '', city: row.city ?? '', province: row.province ?? '',
    stateOrRegion: row.stateOrRegion ?? '', postalCode: row.postalCode ?? '',
    latitudeE7: row.latitudeE7?.toString() ?? '',
    longitudeE7: row.longitudeE7?.toString() ?? '',
    deliveryInstructions: row.deliveryInstructions ?? '',
    internalNotes: row.internalNotes ?? '', isPrimary: row.isPrimary,
    isDefaultBilling: row.isDefaultBilling, isDefaultShipping: row.isDefaultShipping,
    privacyLevel: row.privacyLevel, sortOrder: row.sortOrder
  }
}
function nullableText(value: string): string | null { return value.trim() || null }
function toValues(draft: Draft, allowNotes: boolean): PartyAddressFields {
  const result: Record<string, unknown> = {
    addressType: draft.addressType,
    addressLine1: draft.addressLine1.trim(), countryCode: draft.countryCode.trim().toUpperCase(),
    latitudeE7: draft.latitudeE7.trim() === '' ? null : Number(draft.latitudeE7),
    longitudeE7: draft.longitudeE7.trim() === '' ? null : Number(draft.longitudeE7),
    isPrimary: draft.isPrimary, isDefaultBilling: draft.isDefaultBilling,
    isDefaultShipping: draft.isDefaultShipping,
    privacyLevel: draft.privacyLevel, sortOrder: draft.sortOrder
  }
  for (const item of textFields) {
    if (item.key !== 'addressLine1' && (item.key !== 'internalNotes' || allowNotes)) {
      result[item.key] = nullableText(draft[item.key])
    }
  }
  return result as unknown as PartyAddressFields
}

export default function PartyAddressManager({
  party, identityKey, canManage, canViewSensitive, canManageSensitive
}: Props): React.JSX.Element {
  const { t } = useTranslation('parties')
  const [items, setItems] = useState<readonly PartyAddressRecord[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<PartyAddressStatus | 'ALL'>('ALL')
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editor, setEditor] = useState<PartyAddressRecord | 'new' | null>(null)
  const [draft, setDraft] = useState<Draft>({ ...defaults })
  const busyRef = useRef(false)
  const refresh = useCallback(() => setRevision((previous) => previous + 1), [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    void api.list(party.id, page, status).then((result) => {
      if (cancelled) return
      if (!result || !Array.isArray(result.items) || !Number.isSafeInteger(result.total) ||
          result.total < 0 || result.page !== page || result.pageSize !== 25 ||
          !result.items.every((row) => row && row.partyId === party.id &&
            typeof row.addressLine1 === 'string' && Number.isSafeInteger(row.version))) {
        throw new Error('INVALID_PARTY_ADDRESS_LIST_RESPONSE')
      }
      setItems(result.items)
      setTotal(result.total)
    }).catch((caught: unknown) => {
      if (!cancelled) {
        setItems([])
        setTotal(0)
        setError(partiesErrorKey(caught))
      }
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [party.id, identityKey, page, status, revision])

  const privateParent = party.isSensitive || party.privacyLevel !== 'TENANT'
  const canWrite = canManage && !party.isSystemProtected &&
    !['BLOCKED', 'MERGED', 'ARCHIVED'].includes(party.status) &&
    (!privateParent || (canViewSensitive && canManageSensitive))
  const editable = (address: PartyAddressRecord): boolean =>
    canWrite && address.status !== 'ARCHIVED' &&
    (address.privacyLevel === 'TENANT' || (canViewSensitive && canManageSensitive))
  const allowNotes = canViewSensitive && canManageSensitive

  function openEditor(address: PartyAddressRecord | null): void {
    if (!canWrite || (address && !editable(address))) return
    setEditor(address ?? 'new')
    setDraft(draftOf(address))
    setError(null)
    setNotice(null)
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!editor || !canWrite || busyRef.current) return
    if (draft.privacyLevel !== 'TENANT' && !allowNotes) {
      setError('errors.ACCESS_DENIED')
      return
    }
    const values = toValues(draft, allowNotes)
    let operation: () => Promise<PartyAddressRecord>
    if (editor === 'new') {
      const request: CreatePartyAddressRequest = { ...values, partyId: party.id }
      if (!isCreatePartyAddressRequest(request)) { setError('errors.INVALID_PAYLOAD'); return }
      operation = () => api.create(request)
    } else {
      const before = toValues(draftOf(editor), allowNotes)
      const changes: Record<string, unknown> = {}
      for (const key of fields) {
        if (Object.hasOwn(values, key) && values[key] !== before[key]) changes[key] = values[key]
      }
      if (Object.keys(changes).length === 0) { setNotice('addresses.messages.noChanges'); return }
      const request: UpdatePartyAddressRequest = {
        partyId: party.id, addressId: editor.id, version: editor.version,
        changes: changes as Partial<PartyAddressFields>
      }
      if (!isUpdatePartyAddressRequest(request)) { setError('errors.INVALID_PAYLOAD'); return }
      operation = () => api.update(request)
    }
    busyRef.current = true
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await operation()
      setEditor(null)
      setNotice(editor === 'new' ? 'addresses.messages.created' : 'addresses.messages.updated')
      refresh()
    } catch (caught: unknown) {
      setError(partiesErrorKey(caught))
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  async function changeStatus(address: PartyAddressRecord, next: PartyAddressStatus): Promise<void> {
    if (!editable(address) || busyRef.current || address.status === next) return
    if (!window.confirm(t('addresses.messages.confirmStatus', {
      status: t(`addresses.statuses.${next}`)
    }))) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await api.changeStatus({ partyId: party.id, addressId: address.id, version: address.version, status: next })
      setEditor(null)
      setNotice('addresses.messages.statusChanged')
      refresh()
    } catch (caught: unknown) {
      setError(partiesErrorKey(caught))
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return (
    <section className="mt-6 border-t border-line pt-6" aria-label={t('sections.addresses')}>
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-base font-bold text-content">
          <MapPin size={18} aria-hidden="true" />{t('sections.addresses')}
        </h3>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy || loading} onClick={refresh}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">
            <RefreshCw size={15} aria-hidden="true" />{t('actions.refresh')}
          </button>
          {canWrite && (
            <button type="button" disabled={busy} onClick={() => openEditor(null)}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand px-3 text-xs font-semibold text-white disabled:opacity-50">
              <Plus size={15} aria-hidden="true" />{t('addresses.actions.new')}
            </button>
          )}
        </div>
      </header>

      {error && <p role="alert" className="mb-3 rounded-lg border border-line p-3 text-sm text-danger">{t(error)}</p>}
      {notice && <p role="status" className="mb-3 rounded-lg border border-line p-3 text-sm text-content">{t(notice)}</p>}

      {editor && (
        <form onSubmit={(event) => void save(event)} className="mb-5 space-y-4 rounded-xl border border-line bg-surface-secondary p-4">
          <h4 className="font-semibold text-content">{t(editor === 'new' ? 'addresses.actions.new' : 'addresses.actions.edit')}</h4>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-content-secondary">{t('addresses.fields.addressType')}</span>
              <select className={inputClass} value={draft.addressType} onChange={(event) =>
                setDraft((current) => ({ ...current, addressType: event.target.value as PartyAddressType }))}>
                {PARTY_ADDRESS_TYPES.map((type) => <option key={type} value={type}>{t(`addresses.types.${type}`)}</option>)}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-content-secondary">{t('addresses.fields.countryCode')}</span>
              <input className={inputClass} required minLength={2} maxLength={2} dir="ltr" value={draft.countryCode}
                onChange={(event) => setDraft((current) => ({ ...current, countryCode: event.target.value.toUpperCase() }))} />
            </label>
            {textFields.filter((item) => item.key !== 'internalNotes' || allowNotes).map((item) => (
              <label key={item.key} className={`block space-y-1.5 ${item.wide ? 'sm:col-span-2' : ''}`}>
                <span className="text-xs font-semibold text-content-secondary">{t(`addresses.fields.${item.key}`)}</span>
                {item.key === 'deliveryInstructions' || item.key === 'internalNotes' ? (
                  <textarea className={inputClass} rows={3} maxLength={item.max} value={draft[item.key]}
                    onChange={(event) => setDraft((current) => ({ ...current, [item.key]: event.target.value }))} />
                ) : (
                  <input className={inputClass} required={item.key === 'addressLine1'} maxLength={item.max}
                    value={draft[item.key]} dir={item.key === 'contactPhone' ? 'ltr' : 'auto'}
                    onChange={(event) => setDraft((current) => ({ ...current, [item.key]: event.target.value }))} />
                )}
              </label>
            ))}
            {(['latitudeE7', 'longitudeE7'] as const).map((key) => (
              <label key={key} className="block space-y-1.5">
                <span className="text-xs font-semibold text-content-secondary">{t(`addresses.fields.${key}`)}</span>
                <input className={inputClass} type="number" step={1} dir="ltr" value={draft[key]}
                  min={key === 'latitudeE7' ? -900000000 : -1800000000}
                  max={key === 'latitudeE7' ? 900000000 : 1800000000}
                  onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} />
              </label>
            ))}
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-content-secondary">{t('addresses.fields.privacyLevel')}</span>
              <select className={inputClass} value={draft.privacyLevel}
                onChange={(event) => setDraft((current) => ({ ...current, privacyLevel: event.target.value as PartyPrivacyLevel }))}>
                {PARTY_PRIVACY_LEVELS.filter((level) => level === 'TENANT' || allowNotes).map((level) => (
                  <option key={level} value={level}>{t(`privacy.${level}`)}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-content-secondary">{t('addresses.fields.sortOrder')}</span>
              <input className={inputClass} type="number" min={-10000} max={10000} step={1} value={draft.sortOrder}
                onChange={(event) => setDraft((current) => ({ ...current, sortOrder: Number(event.target.value) }))} />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(['isPrimary', 'isDefaultBilling', 'isDefaultShipping'] as const).map((key) => (
              <label key={key} className="flex items-center gap-2 text-sm text-content">
                <input type="checkbox" checked={draft[key]}
                  onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.checked }))} />
                {t(`addresses.fields.${key}`)}
              </label>
            ))}
          </div>
          <p className="text-xs text-content-secondary">{t('addresses.messages.coordinates')}</p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className="min-h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">
              {t(busy ? 'addresses.actions.saving' : 'addresses.actions.save')}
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
          {t('addresses.fields.status')}
          <select className="min-h-9 rounded-lg border border-line bg-surface px-2 text-sm text-content" value={status}
            onChange={(event) => { setPage(1); setStatus(event.target.value as PartyAddressStatus | 'ALL') }}>
            <option value="ALL">{t('addresses.statuses.ALL')}</option>
            {PARTY_ADDRESS_STATUSES.map((item) => <option key={item} value={item}>{t(`addresses.statuses.${item}`)}</option>)}
          </select>
        </label>
        <span className="text-xs text-content-secondary">{t('addresses.messages.total', { count: total })}</span>
      </div>
      {loading && <p role="status" className="py-4 text-sm text-content-secondary">{t('addresses.messages.loading')}</p>}
      {!loading && !error && items.length === 0 && (
        <p className="rounded-lg bg-surface-secondary p-4 text-sm text-content-secondary">{t('addresses.messages.empty')}</p>
      )}
      {!loading && items.length > 0 && (
        <div className="grid gap-3 lg:grid-cols-2">
          {items.map((address) => (
            <article key={address.id} className="min-w-0 rounded-xl border border-line p-4">
              <div className="mb-2 flex flex-wrap justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-content-secondary">{t(`addresses.types.${address.addressType}`)}</p>
                  <p className="mt-1 break-words font-semibold text-content" dir="auto">{address.addressLine1}</p>
                </div>
                <span className="rounded-lg bg-surface-secondary px-2 py-1 text-xs text-content-secondary">{t(`addresses.statuses.${address.status}`)}</span>
              </div>
              <p className="mb-2 break-words text-sm text-content-secondary">
                {[address.addressLine2, address.district, address.city, address.province, address.stateOrRegion,
                  address.postalCode, address.countryCode].filter(Boolean).join(' · ')}
              </p>
              <div className="mb-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-content-secondary">
                {address.label && <span>{address.label}</span>}
                {address.recipientName && <span>{address.recipientName}</span>}
                {address.contactPhone && <span dir="ltr">{address.contactPhone}</span>}
                {address.landmark && <span>{address.landmark}</span>}
              </div>
              <div className="mb-3 flex flex-wrap gap-2 text-xs text-content-secondary">
                {address.isPrimary && <span>{t('addresses.fields.isPrimary')}</span>}
                {address.isDefaultBilling && <span>{t('addresses.fields.isDefaultBilling')}</span>}
                {address.isDefaultShipping && <span>{t('addresses.fields.isDefaultShipping')}</span>}
                {address.isVerified && <span>{t('addresses.messages.verified')}</span>}
                {address.privacyLevel !== 'TENANT' && <span>{t(`privacy.${address.privacyLevel}`)}</span>}
              </div>
              {address.deliveryInstructions && <p className="mb-2 whitespace-pre-wrap text-sm text-content-secondary">{address.deliveryInstructions}</p>}
              {address.internalNotes && <p className="mb-2 whitespace-pre-wrap text-xs text-content-secondary">{address.internalNotes}</p>}
              {editable(address) && (
                <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                  <button type="button" disabled={busy} onClick={() => openEditor(address)}
                    className="min-h-9 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">
                    {t('addresses.actions.edit')}
                  </button>
                  {address.status === 'ACTIVE' && (
                    <button type="button" disabled={busy} onClick={() => void changeStatus(address, 'INACTIVE')}
                      className="min-h-9 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">
                      {t('addresses.actions.deactivate')}
                    </button>
                  )}
                  {address.status === 'INACTIVE' && (
                    <button type="button" disabled={busy} onClick={() => void changeStatus(address, 'ACTIVE')}
                      className="min-h-9 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">
                      {t('addresses.actions.activate')}
                    </button>
                  )}
                  <button type="button" disabled={busy} onClick={() => void changeStatus(address, 'ARCHIVED')}
                    className="min-h-9 rounded-lg border border-line px-3 text-xs text-danger disabled:opacity-50">
                    {t('addresses.actions.archive')}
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
