import { useCallback, useEffect, useRef, useState } from 'react'
import { Landmark, Plus, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  PARTY_ACCOUNT_METHODS,
  PARTY_ACCOUNT_TYPES,
  PARTY_ACCOUNT_STATUSES,
  isCreatePartyAccountRequest,
  isUpdatePartyAccountRequest
} from '../../../../../shared/contracts/party-accounts'
import type {
  PartyAccountType,
  PartyAccountStatus,
  PartyAccountMutableStatus,
  PartyAccountRecord,
  PartyAccountListRequest,
  PartyAccountListResult,
  PartyAccountValues,
  CreatePartyAccountRequest,
  UpdatePartyAccountRequest,
  ChangePartyAccountStatusRequest
} from '../../../../../shared/contracts/party-accounts'
import type { PartyRecord } from '../../../../../shared/contracts/parties'
import { partiesErrorKey } from '../hooks/useParties'

interface Props {
  readonly party: PartyRecord
  readonly identityKey: string
  readonly legalEntityIds: readonly string[]
  readonly canManage: boolean
  readonly canViewSensitive: boolean
  readonly canManageSensitive: boolean
}

type Draft = {
  legalEntityId: string
  accountCode: string
  accountType: PartyAccountType
  currencyCode: string
  name: string
  description: string
  internalNotes: string
  allowPartialSettlement: boolean
  allowOverpayment: boolean
  requireCreditApproval: boolean
}

const transitions: Record<PartyAccountStatus, readonly PartyAccountMutableStatus[]> = {
  ACTIVE: ['ON_HOLD', 'SUSPENDED'],
  ON_HOLD: ['ACTIVE', 'SUSPENDED'],
  SUSPENDED: ['ACTIVE', 'ON_HOLD'],
  CLOSED: [],
  ARCHIVED: []
}

const inputClass = 'min-h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand'
const pagesize = 10

function blank(entityId: string): Draft {
  return {
    legalEntityId: entityId, accountCode: '', accountType: 'RECEIVABLE',
    currencyCode: 'AFN', name: '', description: '', internalNotes: '',
    allowPartialSettlement: true, allowOverpayment: false, requireCreditApproval: false
  }
}

function fromRow(row: PartyAccountRecord): Draft {
  return {
    legalEntityId: row.legalEntityId,
    accountCode: row.accountCode, accountType: row.accountType,
    currencyCode: row.currencyCode, name: row.name ?? '',
    description: row.description ?? '', internalNotes: row.internalNotes ?? '',
    allowPartialSettlement: row.allowPartialSettlement,
    allowOverpayment: row.allowOverpayment,
    requireCreditApproval: row.requireCreditApproval
  }
}

function valuesOf(draft: Draft): PartyAccountValues {
  return {
    name: draft.name.trim() || null,
    description: draft.description.trim() || null,
    internalNotes: draft.internalNotes.trim() || null,
    allowPartialSettlement: draft.allowPartialSettlement,
    allowOverpayment: draft.allowOverpayment,
    requireCreditApproval: draft.requireCreditApproval
  }
}

const api = {
  list(request: PartyAccountListRequest): Promise<PartyAccountListResult> {
    return window.api.rpc.invoke<PartyAccountListResult>(PARTY_ACCOUNT_METHODS.LIST, request)
  },
  create(request: CreatePartyAccountRequest): Promise<PartyAccountRecord> {
    return window.api.rpc.invoke<PartyAccountRecord>(PARTY_ACCOUNT_METHODS.CREATE, request)
  },
  update(request: UpdatePartyAccountRequest): Promise<PartyAccountRecord> {
    return window.api.rpc.invoke<PartyAccountRecord>(PARTY_ACCOUNT_METHODS.UPDATE, request)
  },
  changeStatus(request: ChangePartyAccountStatusRequest): Promise<PartyAccountRecord> {
    return window.api.rpc.invoke<PartyAccountRecord>(PARTY_ACCOUNT_METHODS.STATUS, request)
  }
}

export default function PartyAccountManager({
  party, identityKey, legalEntityIds, canManage, canViewSensitive, canManageSensitive
}: Props): React.JSX.Element {
  const { t } = useTranslation('parties')
  const [items, setItems] = useState<readonly PartyAccountRecord[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<PartyAccountStatus | 'ALL'>('ALL')
  const [accountType, setAccountType] = useState<PartyAccountType | 'ALL'>('ALL')
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editor, setEditor] = useState<'new' | PartyAccountRecord | null>(null)
  const [draft, setDraft] = useState<Draft>(() => blank(legalEntityIds[0] ?? ''))
  const busyRef = useRef(false)
  const refresh = useCallback(() => setRevision((value) => value + 1), [])

  const allowedToView = canViewSensitive
  const canWrite = allowedToView && canManage && canManageSensitive &&
    !party.isSystemProtected && party.status === 'ACTIVE'
  const canSuspend = allowedToView && canManage && canManageSensitive &&
    !party.isSystemProtected && !['BLOCKED', 'MERGED', 'ARCHIVED'].includes(party.status)
  const canCreate = canWrite && legalEntityIds.length > 0

  useEffect(() => {
    if (!allowedToView) {
      setItems([])
      setTotal(0)
      setLoading(false)
      setError(null)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    void api.list({ partyId: party.id, page, pageSize: pagesize, accountType, status })
      .then((result) => {
        if (cancelled) return
        if (!result || !Array.isArray(result.items) ||
          !Number.isSafeInteger(result.total) || result.total < 0 ||
          result.page !== page || result.pageSize !== pagesize || result.items.length > pagesize ||
          !result.items.every((item) => item && item.partyId === party.id &&
            PARTY_ACCOUNT_TYPES.includes(item.accountType) &&
            PARTY_ACCOUNT_STATUSES.includes(item.status) &&
            /^-?(0|[1-9][0-9]*)$/.test(item.openingBalanceMinor) &&
            Number.isSafeInteger(item.version) && item.version > 0)) {
          throw new Error('INVALID_PARTY_ACCOUNT_RESPONSE')
        }
        setItems(result.items)
        setTotal(result.total)
      })
      .catch((caught: unknown) => {
        if (!cancelled) { setItems([]); setTotal(0); setError(partiesErrorKey(caught)) }
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [party.id, identityKey, page, accountType, status, revision, allowedToView])

  function openEditor(row: PartyAccountRecord | null): void {
    if (row === null ? !canCreate : !canWrite || row.isSystemProtected ||
      row.status === 'CLOSED' || row.status === 'ARCHIVED') return
    setEditor(row ?? 'new')
    setDraft(row ? fromRow(row) : blank(legalEntityIds[0] ?? ''))
    setError(null)
    setNotice(null)
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!canWrite || !editor || busyRef.current) return
    const values = valuesOf(draft)
    let execute: () => Promise<PartyAccountRecord>
    if (editor === 'new') {
      if (!canCreate || !legalEntityIds.includes(draft.legalEntityId)) {
        setError('accounts.messages.selectEntity'); return
      }
      const request: CreatePartyAccountRequest = {
        ...values, partyId: party.id, legalEntityId: draft.legalEntityId,
        currencyCode: draft.currencyCode.trim().toUpperCase(),
        accountCode: draft.accountCode.trim().toUpperCase(),
        accountType: draft.accountType
      }
      if (!isCreatePartyAccountRequest(request)) { setError('errors.INVALID_PAYLOAD'); return }
      execute = () => api.create(request)
    } else {
      const before = valuesOf(fromRow(editor))
      const changes: Record<string, unknown> = {}
      for (const key of [
        'name', 'description', 'internalNotes',
        'allowPartialSettlement', 'allowOverpayment', 'requireCreditApproval'
      ] as const) {
        if (values[key] !== before[key]) changes[key] = values[key]
      }
      if (Object.keys(changes).length === 0) {
        setNotice('accounts.messages.noChanges'); return
      }
      const request: UpdatePartyAccountRequest = {
        partyId: party.id, partyAccountId: editor.id,
        version: editor.version, changes
      }
      if (!isUpdatePartyAccountRequest(request)) { setError('errors.INVALID_PAYLOAD'); return }
      execute = () => api.update(request)
    }
    busyRef.current = true
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      await execute()
      setEditor(null)
      setNotice(editor === 'new' ? 'accounts.messages.created' : 'accounts.messages.updated')
      refresh()
    } catch (caught: unknown) { setError(partiesErrorKey(caught)) }
    finally { busyRef.current = false; setSaving(false) }
  }

  async function changeStatus(row: PartyAccountRecord, next: PartyAccountMutableStatus): Promise<void> {
    if (!canSuspend || row.isSystemProtected || !transitions[row.status].includes(next) ||
      (next === 'ACTIVE' && !canWrite) || busyRef.current) return
    if (!window.confirm(t('accounts.messages.confirmStatus', { status: t(`accounts.statuses.${next}`) }))) return
    busyRef.current = true
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      await api.changeStatus({ partyId: party.id, partyAccountId: row.id,
        version: row.version, status: next, reasonCode: null })
      setEditor(null)
      setNotice('accounts.messages.statusChanged')
      refresh()
    } catch (caught: unknown) { setError(partiesErrorKey(caught)) }
    finally { busyRef.current = false; setSaving(false) }
  }

  const pageCount = Math.max(1, Math.ceil(total / pagesize))

  return (
    <section className="mt-6 rounded-2xl border border-line bg-surface-secondary p-4 sm:p-5" aria-label={t('sections.accounts')}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Landmark size={19} className="text-brand" aria-hidden="true" />
          <h3 className="font-semibold text-content">{t('sections.accounts')}</h3>
        </div>
        {allowedToView && <div className="flex flex-wrap gap-2">
          <button type="button" disabled={saving} onClick={refresh}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">
            <RefreshCw size={15} aria-hidden="true" />{t('actions.refresh')}
          </button>
          {canCreate && <button type="button" disabled={saving} onClick={() => openEditor(null)}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand px-3 text-xs font-semibold text-white disabled:opacity-50">
            <Plus size={15} aria-hidden="true" />{t('accounts.actions.add')}
          </button>}
        </div>}
      </div>
      <p className="mb-4 text-xs leading-6 text-content-secondary">{t('accounts.messages.guidance')}</p>
      {!allowedToView ? (
        <p className="text-sm text-content-secondary">{t('accounts.messages.restricted')}</p>
      ) : <>
        {error && <p role="alert" className="mb-3 text-sm text-danger">{t(error)}</p>}
        {notice && <p role="status" className="mb-3 text-sm text-content">{t(notice)}</p>}
        {editor && (
          <form onSubmit={(event) => void save(event)} className="mb-5 space-y-4 rounded-xl border border-line bg-surface p-4">
            <h4 className="font-semibold text-content">{t(editor === 'new' ? 'accounts.actions.add' : 'accounts.actions.edit')}</h4>
            {editor === 'new' && <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-content-secondary">{t('accounts.fields.legalEntityId')}
                <select className={`${inputClass} mt-2`} value={draft.legalEntityId}
                  onChange={(event) => setDraft((current) => ({ ...current, legalEntityId: event.target.value }))} required>
                  {legalEntityIds.map((id) => <option value={id} key={id}>{id}</option>)}
                </select>
              </label>
              <label className="block text-xs text-content-secondary">{t('accounts.fields.accountType')}
                <select className={`${inputClass} mt-2`} value={draft.accountType}
                  onChange={(event) => setDraft((current) => ({ ...current, accountType: event.target.value as PartyAccountType }))}>
                  {PARTY_ACCOUNT_TYPES.map((type) => <option key={type} value={type}>{t(`accounts.types.${type}`)}</option>)}
                </select>
              </label>
              <label className="block text-xs text-content-secondary">{t('accounts.fields.accountCode')}
                <input className={`${inputClass} mt-2`} maxLength={40} required dir="ltr" value={draft.accountCode}
                  onChange={(event) => setDraft((current) => ({ ...current, accountCode: event.target.value }))} />
              </label>
              <label className="block text-xs text-content-secondary">{t('accounts.fields.currencyCode')}
                <input className={`${inputClass} mt-2`} maxLength={3} required dir="ltr" value={draft.currencyCode}
                  onChange={(event) => setDraft((current) => ({ ...current, currencyCode: event.target.value.toUpperCase() }))} />
              </label>
            </div>}
            {editor !== 'new' && <p className="break-all text-xs text-content-secondary">
              {t('accounts.fields.accountCode')}: {editor.accountCode} · {editor.currencyCode} · {t(`accounts.types.${editor.accountType}`)}
            </p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-content-secondary">{t('accounts.fields.name')}
                <input className={`${inputClass} mt-2`} maxLength={160} value={draft.name}
                  onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} />
              </label>
              <label className="block text-xs text-content-secondary">{t('accounts.fields.description')}
                <input className={`${inputClass} mt-2`} maxLength={1000} value={draft.description}
                  onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} />
              </label>
              <label className="block text-xs text-content-secondary sm:col-span-2">{t('accounts.fields.internalNotes')}
                <textarea className={`${inputClass} mt-2`} maxLength={2000} rows={2} value={draft.internalNotes}
                  onChange={(event) => setDraft((current) => ({ ...current, internalNotes: event.target.value }))} />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {(['allowPartialSettlement', 'allowOverpayment', 'requireCreditApproval'] as const).map((field) => (
                <label key={field} className="inline-flex min-h-10 items-center gap-2 text-sm text-content">
                  <input type="checkbox" checked={draft[field]}
                    onChange={(event) => setDraft((current) => ({ ...current, [field]: event.target.checked }))} />
                  {t(`accounts.fields.${field}`)}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={saving || !canWrite} className="min-h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50">
                {t(saving ? 'accounts.actions.saving' : 'accounts.actions.save')}
              </button>
              <button type="button" disabled={saving} onClick={() => setEditor(null)}
                className="min-h-10 rounded-lg border border-line px-4 text-sm text-content disabled:opacity-50">{t('actions.cancel')}</button>
            </div>
          </form>
        )}
        <div className="mb-3 flex flex-wrap gap-3">
          <label className="text-xs text-content-secondary">{t('accounts.fields.accountType')}
            <select className={`${inputClass} mt-1`} value={accountType}
              onChange={(event) => { setAccountType(event.target.value as PartyAccountType | 'ALL'); setPage(1) }}>
              <option value="ALL">{t('accounts.types.ALL')}</option>
              {PARTY_ACCOUNT_TYPES.map((type) => <option key={type} value={type}>{t(`accounts.types.${type}`)}</option>)}
            </select>
          </label>
          <label className="text-xs text-content-secondary">{t('accounts.fields.status')}
            <select className={`${inputClass} mt-1`} value={status}
              onChange={(event) => { setStatus(event.target.value as PartyAccountStatus | 'ALL'); setPage(1) }}>
              <option value="ALL">{t('accounts.statuses.ALL')}</option>
              {PARTY_ACCOUNT_STATUSES.map((item) => <option key={item} value={item}>{t(`accounts.statuses.${item}`)}</option>)}
            </select>
          </label>
        </div>
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[820px] text-start text-sm">
            <thead className="bg-surface-secondary text-xs text-content-secondary"><tr>
              <th className="p-3 text-start" scope="col">{t('accounts.fields.accountCode')}</th>
              <th className="p-3 text-start" scope="col">{t('accounts.fields.accountType')}</th>
              <th className="p-3 text-start" scope="col">{t('accounts.fields.currencyCode')}</th>
              <th className="p-3 text-start" scope="col">{t('accounts.fields.legalEntityId')}</th>
              <th className="p-3 text-start" scope="col">{t('accounts.fields.status')}</th>
              <th className="p-3 text-start" scope="col">{t('accounts.fields.openingBalanceMinor')}</th>
              <th className="p-3 text-start" scope="col">{t('sections.actions')}</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {items.map((row) => <tr key={row.id}>
                <td className="p-3 text-content"><span dir="ltr" className="font-semibold">{row.accountCode}</span>
                  {row.name && <div className="mt-1 text-xs text-content-secondary">{row.name}</div>}
                </td>
                <td className="p-3 text-content-secondary">{t(`accounts.types.${row.accountType}`)}</td>
                <td className="p-3 text-content-secondary" dir="ltr">{row.currencyCode}</td>
                <td className="p-3 break-all text-xs text-content-secondary" dir="ltr">{row.legalEntityId}</td>
                <td className="p-3 text-content-secondary">{t(`accounts.statuses.${row.status}`)}</td>
                <td className="p-3 text-content-secondary" dir="ltr">{row.openingBalanceMinor}</td>
                <td className="p-3">
                  <div className="flex flex-wrap gap-2">
                    {canWrite && !row.isSystemProtected && !['CLOSED', 'ARCHIVED'].includes(row.status) &&
                      <button type="button" disabled={saving} onClick={() => openEditor(row)}
                        className="min-h-9 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">{t('accounts.actions.edit')}</button>}
                    {canSuspend && !row.isSystemProtected && transitions[row.status]
                      .filter((next) => next !== 'ACTIVE' || canWrite).map((next) =>
                        <button key={next} type="button" disabled={saving} onClick={() => void changeStatus(row, next)}
                          className="min-h-9 rounded-lg border border-line px-3 text-xs text-content disabled:opacity-50">
                          {t(`accounts.actions.to.${next}`)}
                        </button>
                      )}
                  </div>
                </td>
              </tr>)}
              {!loading && !error && items.length === 0 && <tr><td colSpan={7}
                className="p-5 text-center text-content-secondary">{t('accounts.messages.empty')}</td></tr>}
            </tbody>
          </table>
        </div>
        {loading && <p role="status" className="mt-3 text-sm text-content-secondary">{t('accounts.messages.loading')}</p>}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-content-secondary">{t('accounts.messages.total', { count: total })}</span>
          <div className="flex gap-2">
            <button type="button" className="min-h-9 rounded-lg border border-line px-3 text-xs disabled:opacity-50"
              disabled={loading || page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>{t('actions.previous')}</button>
            <span className="self-center text-xs text-content-secondary">{page} / {pageCount}</span>
            <button type="button" className="min-h-9 rounded-lg border border-line px-3 text-xs disabled:opacity-50"
              disabled={loading || page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>{t('actions.next')}</button>
          </div>
        </div>
        {canWrite && legalEntityIds.length === 0 && <p className="mt-3 text-xs text-content-secondary">{t('accounts.messages.selectEntity')}</p>}
      </>}
    </section>
  )
}
