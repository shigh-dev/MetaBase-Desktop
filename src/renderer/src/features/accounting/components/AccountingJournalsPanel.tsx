// src\renderer\src\features\accounting\components\AccountingJournalsPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ACCOUNTING_JOURNAL_METHODS } from
  '../../../../../shared/contracts/accounting/journal-drafts'
import type { JournalDraftRecord, JournalListResult } from
  '../../../../../shared/contracts/accounting/journal-drafts'
import { ACCOUNTING_POSTING_METHODS } from
  '../../../../../shared/contracts/accounting/journal-posting-readiness'
import type { JournalPostingReadinessResult } from
  '../../../../../shared/contracts/accounting/journal-posting-readiness'
import { ACCOUNTING_JOURNAL_INTEGRITY_METHODS } from
  '../../../../../shared/contracts/accounting/journal-integrity'
import type { JournalIntegrityResult } from
  '../../../../../shared/contracts/accounting/journal-integrity'
import type { AccountingPanelProps } from '../AccountingWorkspace'

const control = 'w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm'
const button = 'rounded-xl border border-line px-3 py-2 text-sm disabled:opacity-50'
const invoke = <T,>(method: string, input: unknown): Promise<T> =>
  window.api.rpc.invoke<T>(method, input)

export default function AccountingJournalsPanel({ scope, permitted, revision, refresh }:
  AccountingPanelProps): React.JSX.Element {
  const { t } = useTranslation('accounting')
  const canView = permitted('accounting.journals.view')
  const canManage = permitted('accounting.journals.manage')
  const canIntegrity = permitted('accounting.integrity.view')
  const canPosting = permitted('accounting.posting.manage')
  const [items, setItems] = useState<readonly JournalDraftRecord[]>([])
  const [periodId, setPeriodId] = useState('')
  const [entryCode, setEntryCode] = useState('')
  const [description, setDescription] = useState('')
  const [debitAccount, setDebitAccount] = useState('')
  const [creditAccount, setCreditAccount] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState('')
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID())
  const [selectedId, setSelectedId] = useState('')
  const [integrity, setIntegrity] = useState<JournalIntegrityResult | null>(null)
  const [readiness, setReadiness] = useState<JournalPostingReadinessResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setItems([]); setIntegrity(null); setReadiness(null); setError(null)
    if (!canView) return
    let active = true
    void invoke<JournalListResult>(ACCOUNTING_JOURNAL_METHODS.LIST,
      { ...scope, page: 1, pageSize: 100 })
      .then(result => { if (active) setItems(result.items) })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'RPC_ERROR') })
    return () => { active = false }
  }, [scope.legalEntityId, scope.branchId, canView, revision])
  async function create(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busy || !canManage || !/^[1-9][0-9]*$/.test(amount) ||
      debitAccount === creditAccount || !date) return
    setBusy(true); setError(null)
    try {
      const result = await invoke<JournalDraftRecord>(ACCOUNTING_JOURNAL_METHODS.CREATE_DRAFT, {
        ...scope, accountingPeriodId: periodId.trim(),
        entryCode: entryCode.trim().toUpperCase(), description: description.trim(),
        accountingDate: `${date}T12:00:00.000Z`, idempotencyKey: requestKey,
        lines: [
          { lineKey: 'DEBIT_MAIN', ledgerAccountId: debitAccount.trim(),
            debitMinor: amount, creditMinor: '0' },
          { lineKey: 'CREDIT_MAIN', ledgerAccountId: creditAccount.trim(),
            debitMinor: '0', creditMinor: amount }
        ]
      })
      if (result.status !== 'DRAFT' || result.baseDebitMinor !== result.baseCreditMinor)
        throw new Error('INVALID_RESPONSE')
      setRequestKey(crypto.randomUUID()); setEntryCode(''); setDescription(''); setAmount('')
      refresh()
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'RPC_ERROR') }
    finally { setBusy(false) }
  }
  async function inspect(kind: 'integrity' | 'posting'): Promise<void> {
    if (busy || !selectedId || (kind === 'integrity' ? !canIntegrity : !canPosting)) return
    setBusy(true); setError(null); setIntegrity(null); setReadiness(null)
    try {
      const input = { ...scope, journalEntryId: selectedId.trim() }
      if (kind === 'integrity') {
        const result = await invoke<JournalIntegrityResult>(
          ACCOUNTING_JOURNAL_INTEGRITY_METHODS.INSPECT, input)
        if (result.journalEntryId !== input.journalEntryId || result.canPostNow ||
          result.auditChainVerified || result.postingPerformedByInspection)
          throw new Error('INVALID_RESPONSE')
        setIntegrity(result)
      } else {
        const result = await invoke<JournalPostingReadinessResult>(
          ACCOUNTING_POSTING_METHODS.PREVIEW_MANUAL, input)
        if (result.journalEntryId !== input.journalEntryId || result.canPostNow ||
          result.postingPerformed || result.auditChainVerified)
          throw new Error('INVALID_RESPONSE')
        setReadiness(result)
      }
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'RPC_ERROR') }
    finally { setBusy(false) }
  }
  return <section className="rounded-2xl border border-line bg-surface p-4 space-y-3">
    <h2 className="font-semibold">{t('journals')}</h2>
    {error && <p role="alert" className="break-all text-red-600">{error}</p>}
    {canView ? <ul className="space-y-2 text-sm">{items.map(item =>
      <li className="rounded-xl border border-line p-3" key={item.id}>
        <strong>{item.entryCode}</strong> · {item.status} · {item.description}
        <p className="text-xs text-content-secondary">{item.baseDebitMinor} / {item.baseCreditMinor} {item.baseCurrencyCode}</p>
        <button type="button" className="text-xs underline" onClick={() => setSelectedId(item.id)}>
          {t('selectForReview')}</button>
      </li>)}
      {items.length === 0 && <li className="text-content-secondary">{t('empty')}</li>}
    </ul> : <p>{t('permission')}</p>}
    {(canIntegrity || canPosting) && <div className="space-y-2">
      <label>{t('journalId')}<input className={control} value={selectedId}
        onChange={event => { setSelectedId(event.target.value); setIntegrity(null); setReadiness(null) }}/></label>
      <div className="flex flex-wrap gap-2">
        {canIntegrity && <button className={button} disabled={busy || !selectedId} type="button"
          onClick={() => void inspect('integrity')}>{t('inspectIntegrity')}</button>}
        {canPosting && <button className={button} disabled={busy || !selectedId} type="button"
          onClick={() => void inspect('posting')}>{t('previewPosting')}</button>}
      </div>
      {integrity && <div className="rounded-xl border border-line p-3 text-sm">
        <p>{t('balanced')}: {String(integrity.totalsStructurallyBalanced)}</p>
        <p className="break-all">{t('blockers')}: {integrity.blockers.join(' · ')}</p>
      </div>}
      {readiness && <p className="break-all text-sm">{t('blockers')}: {readiness.blockers.join(' · ')}</p>}
    </div>}
    {canManage && <form onSubmit={event => void create(event)} className="grid gap-2">
      <h3 className="font-medium">{t('newDraftJournal')}</h3>
      <label>{t('periodId')}<input className={control} required value={periodId}
        onChange={event => setPeriodId(event.target.value)}/></label>
      <label>{t('entryCode')}<input className={control} required value={entryCode}
        onChange={event => setEntryCode(event.target.value)}/></label>
      <label>{t('description')}<input className={control} required value={description}
        onChange={event => setDescription(event.target.value)}/></label>
      <label>{t('debitAccountId')}<input className={control} required value={debitAccount}
        onChange={event => setDebitAccount(event.target.value)}/></label>
      <label>{t('creditAccountId')}<input className={control} required value={creditAccount}
        onChange={event => setCreditAccount(event.target.value)}/></label>
      <label>{t('amountMinor')}<input className={control} inputMode="numeric" required value={amount}
        onChange={event => setAmount(event.target.value)}/></label>
      <label>{t('journalDate')}<input className={control} type="date" required value={date}
        onChange={event => setDate(event.target.value)}/></label>
      <p className="text-xs text-content-secondary">{t('exactMinorUnits')}</p>
      <button type="submit" disabled={busy || debitAccount.trim() === creditAccount.trim()}
        className={button}>{t('createDraft')}</button>
    </form>}
  </section>
}
