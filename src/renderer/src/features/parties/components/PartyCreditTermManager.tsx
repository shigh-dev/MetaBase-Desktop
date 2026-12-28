import { formatDocumentMoney } from '../../../lib/number-format'
// src/renderer/src/features/parties/components/PartyCreditTermManager.tsx

import { useCallback, useEffect, useRef, useState } from 'react'
import { CalendarClock, Eye, EyeOff, Pencil, Plus, RefreshCw, Save, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  PARTY_ACCOUNT_METHODS,
  PARTY_ACCOUNT_TYPES,
  PARTY_ACCOUNT_STATUSES
} from '../../../../../shared/contracts/party-accounts'
import type {
  PartyAccountListResult,
  PartyAccountRecord
} from '../../../../../shared/contracts/party-accounts'
import {
  PARTY_CREDIT_TERM_METHODS,
  PARTY_CREDIT_TERM_STATUSES,
  PARTY_CREDIT_DUE_RULES,
  isCreatePartyCreditTermRequest,
  isUpdatePartyCreditTermRequest
} from '../../../../../shared/contracts/party-credit-terms'
import type {
  PartyCreditTermValues,
  PartyCreditTermRecord,
  PartyCreditTermStatus,
  PartyCreditDueRule,
  PartyCreditTermListResult,
  CreatePartyCreditTermRequest,
  UpdatePartyCreditTermRequest,
  ChangePartyCreditTermStatusRequest
} from '../../../../../shared/contracts/party-credit-terms'
import type { PartyRecord } from '../../../../../shared/contracts/parties'
import { partiesErrorKey } from '../hooks/useParties'

interface Props {
  readonly party: PartyRecord
  readonly identityKey: string
  readonly canManage: boolean
  readonly canViewSensitive: boolean
  readonly canManageSensitive: boolean
}

type Draft = {
  termCode: string
  name: string
  description: string
  dueRule: PartyCreditDueRule
  paymentDueDays: string
  gracePeriodDays: string
  fixedDueDayOfMonth: string
  creditLimitMinor: string
  maximumOverdueMinor: string
  maximumOverdueDays: string
  allowPartialPayment: boolean
  allowEarlyPayment: boolean
  allowOverLimitWithApproval: boolean
  requireApprovalForNewCredit: boolean
  effectiveFrom: string
  effectiveUntil: string
  internalNotes: string
}

const transitions: Record<PartyCreditTermStatus, readonly PartyCreditTermStatus[]> = {
  DRAFT: ['ACTIVE', 'REVOKED', 'ARCHIVED'],
  ACTIVE: ['SUSPENDED', 'EXPIRED', 'REVOKED'],
  SUSPENDED: ['ACTIVE', 'EXPIRED', 'REVOKED'],
  EXPIRED: ['ARCHIVED'],
  REVOKED: ['ARCHIVED'],
  ARCHIVED: []
}

const inputClass = 'min-h-10 w-full rounded-app-md border border-line bg-surface px-3 text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand'
const pageSize = 10
const accountPageSize = 25

function initialDraft(): Draft {
  return {
    termCode: '', name: '', description: '', dueRule: 'INVOICE_DATE',
    paymentDueDays: '0', gracePeriodDays: '0', fixedDueDayOfMonth: '',
    creditLimitMinor: '', maximumOverdueMinor: '', maximumOverdueDays: '',
    allowPartialPayment: true, allowEarlyPayment: true,
    allowOverLimitWithApproval: false, requireApprovalForNewCredit: false,
    effectiveFrom: new Date().toISOString().slice(0, 10), effectiveUntil: '', internalNotes: ''
  }
}

function draftFrom(row: PartyCreditTermRecord): Draft {
  return {
    termCode: row.termCode, name: row.name ?? '', description: row.description ?? '',
    dueRule: row.dueRule, paymentDueDays: String(row.paymentDueDays),
    gracePeriodDays: String(row.gracePeriodDays),
    fixedDueDayOfMonth: row.fixedDueDayOfMonth === null ? '' : String(row.fixedDueDayOfMonth),
    creditLimitMinor: row.creditLimitMinor ?? '',
    maximumOverdueMinor: row.maximumOverdueMinor ?? '',
    maximumOverdueDays: row.maximumOverdueDays === null ? '' : String(row.maximumOverdueDays),
    allowPartialPayment: row.allowPartialPayment, allowEarlyPayment: row.allowEarlyPayment,
    allowOverLimitWithApproval: row.allowOverLimitWithApproval,
    requireApprovalForNewCredit: row.requireApprovalForNewCredit,
    effectiveFrom: row.effectiveFrom.slice(0, 10),
    effectiveUntil: row.effectiveUntil?.slice(0, 10) ?? '',
    internalNotes: row.internalNotes ?? ''
  }
}

function numberRequired(text: string): number {
  return text.trim() === '' ? Number.NaN : Number(text)
}

function numberOptional(text: string): number | null {
  return text.trim() === '' ? null : Number(text)
}

function asUtc(date: string): string {
  return `${date}T00:00:00.000Z`
}

function draftValues(draft: Draft): PartyCreditTermValues {
  return {
    name: draft.name.trim() || null,
    description: draft.description.trim() || null,
    dueRule: draft.dueRule,
    paymentDueDays: numberRequired(draft.paymentDueDays),
    gracePeriodDays: numberRequired(draft.gracePeriodDays),
    fixedDueDayOfMonth: draft.dueRule === 'FIXED_DAY_OF_MONTH'
      ? numberOptional(draft.fixedDueDayOfMonth) : null,
    creditLimitMinor: draft.creditLimitMinor.trim() || null,
    maximumOverdueMinor: draft.maximumOverdueMinor.trim() || null,
    maximumOverdueDays: numberOptional(draft.maximumOverdueDays),
    allowPartialPayment: draft.allowPartialPayment,
    allowEarlyPayment: draft.allowEarlyPayment,
    allowOverLimitWithApproval: draft.allowOverLimitWithApproval,
    requireApprovalForNewCredit: draft.requireApprovalForNewCredit,
    effectiveFrom: asUtc(draft.effectiveFrom),
    effectiveUntil: draft.effectiveUntil ? asUtc(draft.effectiveUntil) : null,
    internalNotes: draft.internalNotes.trim() || null
  }
}

const api = {
  accounts(partyId: string, page: number): Promise<PartyAccountListResult> {
    return window.api.rpc.invoke<PartyAccountListResult>(PARTY_ACCOUNT_METHODS.LIST, {
      partyId, page, pageSize: accountPageSize, accountType: 'ALL', status: 'ALL'
    })
  },
  list(partyId: string, accountId: string, page: number, status: PartyCreditTermStatus | 'ALL'):
    Promise<PartyCreditTermListResult> {
    return window.api.rpc.invoke<PartyCreditTermListResult>(PARTY_CREDIT_TERM_METHODS.LIST, {
      partyId, partyAccountId: accountId, page, pageSize, status
    })
  },
  create(request: CreatePartyCreditTermRequest): Promise<PartyCreditTermRecord> {
    return window.api.rpc.invoke<PartyCreditTermRecord>(PARTY_CREDIT_TERM_METHODS.CREATE, request)
  },
  update(request: UpdatePartyCreditTermRequest): Promise<PartyCreditTermRecord> {
    return window.api.rpc.invoke<PartyCreditTermRecord>(PARTY_CREDIT_TERM_METHODS.UPDATE, request)
  },
  status(request: ChangePartyCreditTermStatusRequest): Promise<PartyCreditTermRecord> {
    return window.api.rpc.invoke<PartyCreditTermRecord>(PARTY_CREDIT_TERM_METHODS.STATUS, request)
  }
}

export default function PartyCreditTermManager({
  party, identityKey, canManage, canViewSensitive, canManageSensitive
}: Props): React.JSX.Element {
  const { t,i18n } = useTranslation('parties')
  const english=i18n.language.startsWith('en'),pashto=i18n.language.startsWith('ps')
  const minorLabel=english?'minor units':pashto?'فرعي واحدونه':'واحد فرعی ارز'
  const creditLabel=(key:string)=>key==='creditLimitMinor'?(english?'Credit limit':pashto?'د پور حد':'سقف اعتبار'):key==='maximumOverdueMinor'?(english?'Maximum overdue':pashto?'د ځنډېدلي پور حد':'حداکثر بدهی معوق'):t(`creditTerms.fields.${key}`)
  const [accounts, setAccounts] = useState<readonly PartyAccountRecord[]>([])
  const [accountCount, setAccountCount] = useState(0)
  const [accountsKey, setAccountsKey] = useState<string | null>(null)
  const [accountError, setAccountError] = useState<string | null>(null)
  const [accountPage, setAccountPage] = useState(1)
  const [accountId, setAccountId] = useState('')
  const [accountRevision, setAccountRevision] = useState(0)
  const [terms, setTerms] = useState<readonly PartyCreditTermRecord[]>([])
  const [termsKey, setTermsKey] = useState<string | null>(null)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<PartyCreditTermStatus | 'ALL'>('ALL')
  const [revision, setRevision] = useState(0)
  const [loadingAccounts, setLoadingAccounts] = useState(false)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editor, setEditor] = useState<'new' | PartyCreditTermRecord | null>(null)
  const [inspectedId, setInspectedId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft>(initialDraft)
  const busy = useRef(false)
  const refresh = useCallback(() => { setLoading(true); setRevision((value) => value + 1) }, [])
  const refreshAccounts = useCallback(() => setAccountRevision((value) => value + 1), [])

  const accountQueryKey = JSON.stringify([identityKey, party.tenantId, party.id, accountPage])
  const currentAccounts = accountsKey === accountQueryKey && canViewSensitive ? accounts : []
  const staleAccounts = accountsKey !== accountQueryKey
  const selectedAccount = currentAccounts.find((account) => account.id === accountId) ?? null
  const displayAmount=(value:string|null)=>value===null||!selectedAccount?'—':formatDocumentMoney(value,selectedAccount.currencyCode,{[selectedAccount.currencyCode]:selectedAccount.currencyMinorUnits},minorLabel)
  const selectedAccountId = selectedAccount?.id ?? null
  const accountIdRef = useRef(accountId)
  accountIdRef.current = accountId
  const queryKey = JSON.stringify([identityKey, party.tenantId, party.id, selectedAccountId, page, status])
  const currentTerms = termsKey === queryKey ? terms : []
  const staleTerms = termsKey !== queryKey
  const canWrite = canViewSensitive && canManage && canManageSensitive &&
    party.status === 'ACTIVE' && !party.isSystemProtected
  const canCreate = canWrite && selectedAccount?.status === 'ACTIVE' && !selectedAccount.isSystemProtected

  useEffect(() => {
    if (!canViewSensitive) {
      setAccounts([])
      setAccountId('')
      setAccountCount(0)
      setAccountsKey(null)
      setAccountError(null)
      setLoadingAccounts(false)
      return
    }
    let cancelled = false
    setLoadingAccounts(true)
    setAccountError(null)
    void api.accounts(party.id, accountPage).then((result) => {
      if (cancelled) return
      if (!result || !Array.isArray(result.items) || !Number.isSafeInteger(result.total) ||
        result.total < 0 || result.page !== accountPage || result.pageSize !== accountPageSize ||
        result.items.length > accountPageSize ||
        !result.items.every((row) => row && row.partyId === party.id && row.tenantId === party.tenantId &&
          PARTY_ACCOUNT_TYPES.includes(row.accountType) && PARTY_ACCOUNT_STATUSES.includes(row.status) &&
          typeof row.id === 'string' && Number.isSafeInteger(row.version) && row.version > 0)) {
        throw new Error('INVALID_REQUEST')
      }
      setAccounts(result.items)
      setAccountsKey(accountQueryKey)
      setAccountCount(result.total)
      const nextId = result.items.some((row) => row.id === accountIdRef.current)
        ? accountIdRef.current : result.items[0]?.id ?? ''
      if (nextId !== accountIdRef.current) {
        setEditor(null)
        setInspectedId(null)
        setPage(1)
        setStatus('ALL')
        setError(null)
        setNotice(null)
        setAccountId(nextId)
      }
      const last = Math.max(1, Math.ceil(result.total / accountPageSize))
      if (accountPage > last) setAccountPage(last)
    }).catch((caught: unknown) => {
      if (!cancelled) {
        setAccounts([])
        setAccountId('')
        setAccountCount(0)
        setAccountsKey(null)
        setEditor(null)
        setInspectedId(null)
        setAccountError(partiesErrorKey(caught))
      }
    }).finally(() => { if (!cancelled) setLoadingAccounts(false) })
    return () => { cancelled = true }
  }, [party.id, party.tenantId, identityKey, accountQueryKey, accountPage, accountRevision, canViewSensitive])

  useEffect(() => {
    if (!canViewSensitive || !selectedAccountId) {
      setTerms([])
      setTermsKey(null)
      setTotal(0)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    void api.list(party.id, selectedAccountId, page, status).then((result) => {
      if (cancelled) return
      if (!result || !Array.isArray(result.items) || !Number.isSafeInteger(result.total) ||
        result.total < 0 || result.page !== page || result.pageSize !== pageSize ||
        result.items.length > pageSize ||
        !result.items.every((row) => row && row.partyId === party.id && row.tenantId === party.tenantId &&
          row.partyAccountId === selectedAccountId && PARTY_CREDIT_TERM_STATUSES.includes(row.status) &&
          PARTY_CREDIT_DUE_RULES.includes(row.dueRule) && typeof row.id === 'string' &&
          typeof row.effectiveFrom === 'string' && (row.effectiveUntil === null || typeof row.effectiveUntil === 'string') &&
          Number.isSafeInteger(row.version) && row.version > 0)) {
        throw new Error('INVALID_REQUEST')
      }
      setTerms(result.items)
      setTermsKey(queryKey)
      setTotal(result.total)
      const last = Math.max(1, Math.ceil(result.total / pageSize))
      if (page > last) setPage(last)
    }).catch((caught: unknown) => {
      if (!cancelled) { setTerms([]); setTermsKey(null); setTotal(0); setError(partiesErrorKey(caught)) }
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [party.id, party.tenantId, identityKey, selectedAccountId, queryKey, page, status, revision, canViewSensitive])

  function openEditor(row: PartyCreditTermRecord | null): void {
    if (!selectedAccount || !canWrite || loadingAccounts || loading || staleTerms || selectedAccount.isSystemProtected ||
      (row === null ? !canCreate : row.partyAccountId !== selectedAccount.id || !['DRAFT', 'SUSPENDED'].includes(row.status))) return
    setEditor(row ?? 'new')
    setDraft(row ? draftFrom(row) : initialDraft())
    setError(null)
    setNotice(null)
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!selectedAccount || !canWrite || loadingAccounts || loading || staleTerms || editor === null || busy.current) return
    if (selectedAccount.isSystemProtected || (editor !== 'new' && editor.partyAccountId !== selectedAccount.id)) return
    const values = draftValues(draft)
    let operation: () => Promise<PartyCreditTermRecord>
    if (editor === 'new') {
      if (!canCreate) return
      const request: CreatePartyCreditTermRequest = {
        ...values, partyId: party.id, partyAccountId: selectedAccount.id,
        termCode: draft.termCode.trim().toUpperCase()
      }
      if (!isCreatePartyCreditTermRequest(request)) { setError('errors.INVALID_PAYLOAD'); return }
      operation = () => api.create(request)
    } else {
      const original = draftValues(draftFrom(editor))
      const changes: Partial<PartyCreditTermValues> = {}
      for (const key of Object.keys(values) as Array<keyof PartyCreditTermValues>) {
        if (values[key] !== original[key]) {
          (changes as Record<string, unknown>)[key] = values[key]
        }
      }
      if (Object.keys(changes).length === 0) { setNotice('creditTerms.messages.noChanges'); return }
      const request: UpdatePartyCreditTermRequest = {
        partyId: party.id, partyAccountId: selectedAccount.id,
        termId: editor.id, version: editor.version, changes
      }
      if (!isUpdatePartyCreditTermRequest(request)) { setError('errors.INVALID_PAYLOAD'); return }
      operation = () => api.update(request)
    }
    busy.current = true
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const result = await operation()
      if (!result || result.tenantId !== party.tenantId || result.partyId !== party.id || result.partyAccountId !== selectedAccount.id || (editor !== 'new' && result.id !== editor.id) || !Number.isSafeInteger(result.version)) throw new Error('INVALID_REQUEST')
      setEditor(null)
      setNotice(editor === 'new' ? 'creditTerms.messages.created' : 'creditTerms.messages.updated')
      refresh()
    } catch (caught: unknown) { setError(partiesErrorKey(caught)) }
    finally { busy.current = false; setSaving(false) }
  }

  async function changeStatus(row: PartyCreditTermRecord, next: PartyCreditTermStatus): Promise<void> {
    if (!selectedAccount || !canWrite || loadingAccounts || loading || staleTerms || busy.current ||
      row.partyAccountId !== selectedAccount.id || !transitions[row.status].includes(next)) return
    if (next === 'ACTIVE' && (selectedAccount.status !== 'ACTIVE' ||
      selectedAccount.requireCreditApproval || row.requireApprovalForNewCredit ||
      row.allowOverLimitWithApproval)) {
      setError('creditTerms.messages.approvalRequired')
      return
    }
    if (!window.confirm(t('creditTerms.messages.confirmStatus', {
      status: t(`creditTerms.statuses.${next}`)
    }))) return
    busy.current = true
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const result = await api.status({
        partyId: party.id, partyAccountId: selectedAccount.id,
        termId: row.id, version: row.version, status: next, reasonCode: null
      })
      if (!result || result.tenantId !== party.tenantId || result.partyId !== party.id || result.partyAccountId !== selectedAccount.id || result.id !== row.id || result.status !== next || !Number.isSafeInteger(result.version)) throw new Error('INVALID_REQUEST')
      setEditor(null)
      setNotice('creditTerms.messages.statusChanged')
      refresh()
    } catch (caught: unknown) { setError(partiesErrorKey(caught)) }
    finally { busy.current = false; setSaving(false) }
  }

  const accountPages = Math.max(1, Math.ceil(accountCount / accountPageSize))
  const pages = Math.max(1, Math.ceil((staleTerms ? 0 : total) / pageSize))
  const inspected = currentTerms.find((term) => term.id === inspectedId) ?? null

  return (
    <section aria-busy={loading || loadingAccounts || saving} className="mb-panel space-y-3 rounded-app-md border border-line bg-surface p-3 sm:p-4" aria-label={t('sections.creditTerms')}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="flex items-center gap-2">
          <CalendarClock size={19} className="text-brand" aria-hidden="true" />
          <h3 className="font-semibold text-content">{t('sections.creditTerms')}</h3>
        </div>
        {canViewSensitive && <button type="button" disabled={saving || loading || loadingAccounts || editor !== null} onClick={() => { setLoadingAccounts(true); refreshAccounts(); refresh() }}
          className="hover:bg-surface-secondary inline-flex min-h-10 items-center gap-2 rounded-app-sm border border-line px-3 text-xs text-content disabled:opacity-50">
          <RefreshCw size={15} aria-hidden="true" />{t('actions.refresh')}
        </button>}
      </div>
      <p className="rounded-app-sm bg-surface-secondary p-3 text-xs leading-6 text-content-secondary">{t('creditTerms.messages.guidance')}</p>
      {!canViewSensitive ? <p className="text-sm text-content-secondary">{t('creditTerms.messages.restricted')}</p> : <>
        {accountError && <p role="alert" className="rounded-app-sm bg-surface-secondary p-3 text-sm text-danger">{t(accountError)}</p>}
        {error && <p role="alert" className="rounded-app-sm bg-surface-secondary p-3 text-sm text-danger">{t(error)}</p>}
        {notice && <p role="status" className="mb-3 text-sm text-content">{t(notice)}</p>}
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <label className="min-w-[210px] flex-1 text-xs text-content-secondary">
            {t('creditTerms.fields.account')}
            <select className={`${inputClass} mt-2`} value={selectedAccountId ?? ''} disabled={loadingAccounts || staleAccounts || saving || editor !== null}
              onChange={(event) => { setAccountId(event.target.value); setPage(1); setStatus('ALL'); setInspectedId(null); setError(null); setNotice(null) }}>
              {currentAccounts.length === 0 && <option value="">{t(loadingAccounts || (staleAccounts && !accountError) ? 'accounts.messages.loading' : 'creditTerms.messages.noAccounts')}</option>}
              {currentAccounts.map((row) => <option key={row.id} value={row.id}>
                {row.accountCode} · {row.currencyCode} · {t(`accounts.types.${row.accountType}`)} · {t(`accounts.statuses.${row.status}`)}
              </option>)}
            </select>
          </label>
          {accountCount > accountPageSize && <div className="flex items-center gap-2">
            <button type="button" disabled={accountPage <= 1 || saving || loadingAccounts || editor !== null} onClick={() => setAccountPage((current) => current - 1)}
              className="min-h-10 rounded-app-sm border border-line px-3 text-xs text-content disabled:opacity-50">{t('actions.previous')}</button>
            <span className="text-xs text-content-secondary">{accountPage} / {accountPages}</span>
            <button type="button" disabled={accountPage >= accountPages || saving || loadingAccounts || editor !== null} onClick={() => setAccountPage((current) => current + 1)}
              className="min-h-10 rounded-app-sm border border-line px-3 text-xs text-content disabled:opacity-50">{t('actions.next')}</button>
          </div>}
          {canCreate && !editor && <button type="button" disabled={saving || loadingAccounts || loading || staleTerms} onClick={() => openEditor(null)}
            className="inline-flex min-h-10 items-center gap-2 rounded-app-sm bg-brand px-3 text-xs font-semibold text-on-brand disabled:opacity-50">
            <Plus size={15} aria-hidden="true" />{t('creditTerms.actions.add')}
          </button>}
        </div>
        {editor && selectedAccount && <form onSubmit={(event) => void save(event)} className="mb-panel mb-5 space-y-3 rounded-app-md border border-line bg-surface p-4">
          <h4 className="font-semibold text-content">{t(editor === 'new' ? 'creditTerms.actions.add' : 'creditTerms.actions.edit')}</h4>
          <fieldset disabled={saving || loading || loadingAccounts || staleTerms || !canWrite} className="space-y-3 disabled:opacity-60">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs text-content-secondary">{t('creditTerms.fields.termCode')}
              <input className={`${inputClass} mt-1`} dir="ltr" maxLength={40} required disabled={editor !== 'new'}
                value={draft.termCode} onChange={(event) => setDraft((current) => ({ ...current, termCode: event.target.value }))} />
            </label>
            {(['name', 'description'] as const).map((key) => <label key={key} className="text-xs text-content-secondary">
              {t(`creditTerms.fields.${key}`)}
              <input className={`${inputClass} mt-1`} maxLength={key === 'name' ? 160 : 1000}
                value={draft[key]} onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} />
            </label>)}
            <label className="text-xs text-content-secondary">{t('creditTerms.fields.dueRule')}
              <select className={`${inputClass} mt-1`} value={draft.dueRule}
                onChange={(event) => setDraft((current) => ({ ...current,
                  dueRule: event.target.value as PartyCreditDueRule,
                  fixedDueDayOfMonth: event.target.value === 'FIXED_DAY_OF_MONTH' ? current.fixedDueDayOfMonth : ''
                }))}>
                {PARTY_CREDIT_DUE_RULES.map((rule) => <option key={rule} value={rule}>{t(`creditTerms.dueRules.${rule}`)}</option>)}
              </select>
            </label>
            {(['paymentDueDays', 'gracePeriodDays', 'fixedDueDayOfMonth', 'maximumOverdueDays'] as const).map((key) =>
              (key !== 'fixedDueDayOfMonth' || draft.dueRule === 'FIXED_DAY_OF_MONTH') &&
              <label key={key} className="text-xs text-content-secondary">{t(`creditTerms.fields.${key}`)}
                <input className={`${inputClass} mt-1`} type="number" min={key === 'fixedDueDayOfMonth' ? 1 : 0}
                  max={key === 'fixedDueDayOfMonth' ? 31 : key === 'maximumOverdueDays' ? 36500 : 3650}
                  step="1" required={key === 'paymentDueDays' || key === 'gracePeriodDays' || key === 'fixedDueDayOfMonth'}
                  value={draft[key]} onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} />
              </label>)}
            {(['creditLimitMinor', 'maximumOverdueMinor'] as const).map((key) => <label key={key} className="text-xs text-content-secondary">
              {t(`creditTerms.fields.${key}`)}
              <input className={`${inputClass} mt-1`} dir="ltr" inputMode="numeric" pattern="(0|[1-9][0-9]*)"
                maxLength={19} value={draft[key]}
                onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} />
            </label>)}
            {(['effectiveFrom', 'effectiveUntil'] as const).map((key) => <label key={key} className="text-xs text-content-secondary">
              {t(`creditTerms.fields.${key}`)}
              <input className={`${inputClass} mt-1`} type="date" required={key === 'effectiveFrom'} value={draft[key]}
                onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} />
            </label>)}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(['allowPartialPayment', 'allowEarlyPayment', 'allowOverLimitWithApproval', 'requireApprovalForNewCredit'] as const).map((key) =>
              <label key={key} className="inline-flex min-h-10 items-center gap-2 text-sm text-content">
                <input type="checkbox" checked={draft[key]}
                  onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.checked }))} />
                {t(`creditTerms.fields.${key}`)}
              </label>)}
          </div>
          <label className="block text-xs text-content-secondary">{t('creditTerms.fields.internalNotes')}
            <textarea rows={2} className={`${inputClass} mt-1`} maxLength={2000} value={draft.internalNotes}
              onChange={(event) => setDraft((current) => ({ ...current, internalNotes: event.target.value }))} />
          </label>
          </fieldset>
          <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
            <button type="submit" disabled={saving || !canWrite || loading || loadingAccounts || staleTerms} className="inline-flex min-h-10 items-center gap-2 rounded-app-sm bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-50">
              <Save size={15} aria-hidden="true" />{t(saving ? 'creditTerms.actions.saving' : 'creditTerms.actions.save')}
            </button>
            <button type="button" disabled={saving} onClick={() => setEditor(null)}
              className="hover:bg-surface-secondary inline-flex min-h-10 items-center gap-2 rounded-app-sm border border-line px-4 text-sm text-content disabled:opacity-50"><X size={15} aria-hidden="true" />{t('actions.cancel')}</button>
          </div>
        </form>}
        {selectedAccount && <>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <label className="text-xs text-content-secondary">{t('creditTerms.fields.status')}
              <select className={`${inputClass} mt-1`} value={status} disabled={saving || editor !== null || loadingAccounts}
                onChange={(event) => { setStatus(event.target.value as PartyCreditTermStatus | 'ALL'); setPage(1) }}>
                <option value="ALL">{t('creditTerms.statuses.ALL')}</option>
                {PARTY_CREDIT_TERM_STATUSES.map((item) => <option key={item} value={item}>{t(`creditTerms.statuses.${item}`)}</option>)}
              </select>
            </label>
          </div>
          <div className="mb-table-scroll overflow-x-auto rounded-app-md border border-line bg-surface">
            <table className="mb-pro-table w-full min-w-[850px] text-start text-[13px]">
              <thead className="bg-surface-secondary text-xs text-content-secondary"><tr>
                {(['termCode', 'dueRule', 'creditLimitMinor', 'effectiveFrom', 'effectiveUntil', 'status'] as const).map((key) =>
                  <th key={key} scope="col" className="font-semibold text-xs px-3 py-2 text-start">{creditLabel(key)}</th>)}
                <th scope="col" className="font-semibold text-xs px-3 py-2 text-start">{t('sections.actions')}</th>
              </tr></thead>
              <tbody className="divide-y divide-line">{currentTerms.map((row) => <tr key={row.id} className="hover:bg-surface-secondary/60">
                <td className="px-3 py-2 text-content"><span dir="ltr" className="font-semibold">{row.termCode}</span>
                  {row.name && <div className="mt-1 text-xs text-content-secondary">{row.name}</div>}</td>
                <td className="px-3 py-2 text-content-secondary">{t(`creditTerms.dueRules.${row.dueRule}`)}</td>
                <td className="px-3 py-2 text-content-secondary" dir="ltr">{displayAmount(row.creditLimitMinor)}</td>
                <td className="px-3 py-2 text-content-secondary" dir="ltr">{row.effectiveFrom.slice(0, 10)}</td>
                <td className="px-3 py-2 text-content-secondary" dir="ltr">{row.effectiveUntil?.slice(0, 10) ?? '—'}</td>
                <td className="px-3 py-2 text-content-secondary">{t(`creditTerms.statuses.${row.status}`)}</td>
                <td className="px-3 py-2"><div className="flex flex-wrap gap-1">
                  <button type="button" onClick={() => setInspectedId((id) => id === row.id ? null : row.id)}
                    className="inline-flex size-9 items-center justify-center rounded-app-sm border border-line text-content hover:bg-surface-secondary" title={t(inspectedId === row.id ? 'creditTerms.actions.hideDetails' : 'creditTerms.actions.viewDetails')} aria-label={t(inspectedId === row.id ? 'creditTerms.actions.hideDetails' : 'creditTerms.actions.viewDetails')}>
                    {inspectedId === row.id ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                  </button>
                  {canWrite && !selectedAccount.isSystemProtected && ['DRAFT', 'SUSPENDED'].includes(row.status) &&
                    <button type="button" disabled={saving || loading || loadingAccounts || staleTerms || editor !== null} onClick={() => openEditor(row)}
                      title={t('creditTerms.actions.edit')} aria-label={t('creditTerms.actions.edit')} className="inline-flex size-9 items-center justify-center rounded-app-sm border border-line text-content hover:bg-surface-secondary disabled:opacity-50"><Pencil size={15} aria-hidden="true" /></button>}
                  {canWrite && transitions[row.status].map((next) => <button key={next} type="button" disabled={saving || loading || loadingAccounts || staleTerms || editor !== null}
                    onClick={() => void changeStatus(row, next)}
                    className="min-h-9 rounded-app-sm border border-line px-3 text-xs text-content disabled:opacity-50">
                    {t(`creditTerms.actions.to.${next}`)}
                  </button>)}
                </div></td>
              </tr>)}</tbody>
            </table>
            {!loading && !staleTerms && !error && currentTerms.length === 0 && <p className="p-4 text-sm text-content-secondary">{t('creditTerms.messages.empty')}</p>}
          </div>
          {inspected && <section className="mb-panel mt-3 rounded-app-md border border-line bg-surface p-4" aria-label={t('creditTerms.actions.viewDetails')}>
            <h4 className="mb-3 text-sm font-semibold text-content">{inspected.termCode} · {t(`creditTerms.statuses.${inspected.status}`)}</h4>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {([
                ['name', inspected.name], ['description', inspected.description],
                ['dueRule', t(`creditTerms.dueRules.${inspected.dueRule}`)],
                ['paymentDueDays', inspected.paymentDueDays],
                ['gracePeriodDays', inspected.gracePeriodDays],
                ['fixedDueDayOfMonth', inspected.fixedDueDayOfMonth],
                ['creditLimitMinor', inspected.creditLimitMinor],
                ['maximumOverdueMinor', inspected.maximumOverdueMinor],
                ['maximumOverdueDays', inspected.maximumOverdueDays],
                ['allowPartialPayment', inspected.allowPartialPayment],
                ['allowEarlyPayment', inspected.allowEarlyPayment],
                ['allowOverLimitWithApproval', inspected.allowOverLimitWithApproval],
                ['requireApprovalForNewCredit', inspected.requireApprovalForNewCredit],
                ['effectiveFrom', inspected.effectiveFrom],
                ['effectiveUntil', inspected.effectiveUntil],
                ['internalNotes', inspected.internalNotes]
              ] as const).map(([key, value]) => (
                <div key={key} className="min-w-0 rounded-app-sm bg-surface-secondary p-3">
                  <dt className="text-xs font-semibold text-content-secondary">{creditLabel(key)}</dt>
                  <dd className="mt-1 break-words text-sm text-content" dir={key.endsWith('Minor') || key.startsWith('effective') ? 'ltr' : undefined}>
                    {typeof value === 'boolean' ? t(value ? 'creditTerms.values.yes' : 'creditTerms.values.no') : key.endsWith('Minor')&&typeof value==='string'?displayAmount(value):value ?? '—'}
                  </dd>
                </div>
              ))}
            </dl>
          </section>}
          {(loading || (staleTerms && !error)) && <p role="status" className="mt-3 text-sm text-content-secondary">{t('creditTerms.messages.loading')}</p>}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-content-secondary">
            <span>{t('creditTerms.messages.total', { count: staleTerms ? 0 : total })}</span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={page <= 1 || saving || loading || staleTerms || editor !== null} onClick={() => setPage((current) => current - 1)}
                className="min-h-9 rounded-app-sm border border-line px-3 disabled:opacity-50">{t('actions.previous')}</button>
              <span>{page} / {pages}</span>
              <button type="button" disabled={page >= pages || saving || loading || staleTerms || editor !== null} onClick={() => setPage((current) => current + 1)}
                className="min-h-9 rounded-app-sm border border-line px-3 disabled:opacity-50">{t('actions.next')}</button>
            </div>
          </div>
        </>}
      </>}
    </section>
  )
}
