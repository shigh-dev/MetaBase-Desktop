import { UiTable, UiTableHead, UiTh, UiTd, UiCellText, UiTableEmpty } from '../../../components/ui/UiTable'
import { formatDocumentMoney, useDocumentCurrencyScales } from '../../../lib/number-format'
// src\renderer\src\features\accounting\components\AccountingJournalsPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Plus } from 'lucide-react'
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
import AccountingReferencePicker from './AccountingReferencePicker'

const control = 'w-full min-w-0 rounded-app-md border border-line bg-field px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand'
const button = 'min-h-9 rounded-app-md border border-line px-3 py-2 text-sm font-medium hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50'
const invoke = <T,>(method: string, input: unknown): Promise<T> =>
  window.api.rpc.invoke<T>(method, input)

export default function AccountingJournalsPanel({ identityKey, scope, permitted, revision, refresh }:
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
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [showForm, setShowForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setItems([]); setIntegrity(null); setReadiness(null); setError(null)
    if (!canView) return
    let active = true
    void invoke<JournalListResult>(ACCOUNTING_JOURNAL_METHODS.LIST,
      { ...scope, page, pageSize: 50 })
      .then(result => { if (active) { setItems(result.items); setTotal(result.total) } })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'RPC_ERROR') })
    return () => { active = false }
  }, [scope.legalEntityId, scope.branchId, canView, revision, page])
  async function create(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busy || !canManage || !/^[1-9][0-9]*$/.test(amount) ||
      !periodId.trim() || !debitAccount.trim() || !creditAccount.trim() ||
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
  const scales=useDocumentCurrencyScales(identityKey,scope,canView?items.map(item=>item.baseCurrencyCode):[],revision)
  const money=(value:string,code:string)=>formatDocumentMoney(value,code,scales,t('amountMinor'))
  return <section className="mb-panel mb-pro-surface min-w-0 rounded-app-lg border border-line bg-surface p-3 space-y-2.5">
    <h2 className="font-semibold">{t('journals')}</h2>
    {error && <p role="alert" className="break-all text-danger">{error}</p>}
    {canView ? <UiTable density="compact" label={t('journals')}>
<UiTableHead><tr><UiTh>{t('code')}</UiTh><UiTh>{t('description')}</UiTh><UiTh>{t('status')}</UiTh><UiTh align="end">{t('debitLabel')}</UiTh><UiTh align="end">{t('creditLabel')}</UiTh></tr></UiTableHead>
<tbody>{items.map(item=><tr key={item.id} data-selected={selectedId===item.id}><UiTd><button type="button" className="mb-pro-row-button" aria-pressed={selectedId===item.id} onClick={()=>{setSelectedId(item.id);setIntegrity(null);setReadiness(null)}}><bdi>{item.entryCode}</bdi></button></UiTd><UiTd><UiCellText value={item.description}/></UiTd><UiTd>{item.status}</UiTd><UiTd numeric><bdi dir="ltr" className="mb-pro-number">{money(item.baseDebitMinor,item.baseCurrencyCode)}</bdi></UiTd><UiTd numeric><bdi dir="ltr" className="mb-pro-number">{money(item.baseCreditMinor,item.baseCurrencyCode)}</bdi></UiTd></tr>)}{items.length===0&&<UiTableEmpty columns={5}>{t('empty')}</UiTableEmpty>}</tbody></UiTable> : <p>{t('permission')}</p>}
    {canView && total > 50 && <nav aria-label={t('pagination')} className="flex items-center justify-between gap-2 text-sm">
      <button type="button" className={button} disabled={page <= 1 || busy}
        onClick={() => setPage(value => Math.max(1, value - 1))}>{t('previous')}</button>
      <span className="text-content-secondary">{t('page')} {page} / {Math.ceil(total / 50)}</span>
      <button type="button" className={button} disabled={page * 50 >= total || busy}
        onClick={() => setPage(value => value + 1)}>{t('next')}</button>
    </nav>}
    {(canIntegrity || canPosting) && <div className="space-y-2">
      <label>{t('journalId')}<input className={control} value={selectedId}
        onChange={event => { setSelectedId(event.target.value); setIntegrity(null); setReadiness(null) }}/></label>
      <div className="flex flex-wrap gap-2">
        {canIntegrity && <button className={button} disabled={busy || !selectedId} type="button"
          onClick={() => void inspect('integrity')}>{t('inspectIntegrity')}</button>}
        {canPosting && <button className={button} disabled={busy || !selectedId} type="button"
          onClick={() => void inspect('posting')}>{t('previewPosting')}</button>}
      </div>
      {integrity && <div className="rounded-app-md border border-line p-3 text-sm">
        <p>{t('balanced')}: {String(integrity.totalsStructurallyBalanced)}</p>
        <p className="break-all">{t('blockers')}: {integrity.blockers.join(' · ')}</p>
      </div>}
      {readiness && <p className="break-all text-sm">{t('blockers')}: {readiness.blockers.join(' · ')}</p>}
    </div>}
    {canManage && <div className="min-w-0 mb-pro-surface space-y-2.5">
      <button type="button" className={button + ' inline-flex items-center gap-2'}
        aria-expanded={showForm} onClick={() => setShowForm(value => !value)}>
        <Plus size={16} aria-hidden="true" />{t('newDraftJournal')}
        <ChevronDown size={16} aria-hidden="true" className={showForm ? 'rotate-180' : ''} />
      </button>
      {showForm && <form onSubmit={event => void create(event)} className="grid gap-2">
      <h3 className="font-medium">{t('newDraftJournal')}</h3>
      <AccountingReferencePicker kind="period" legalEntityId={scope.legalEntityId}
        label={t('periodId')} value={periodId} onChange={setPeriodId}
        canBrowse={permitted('accounting.periods.view')} disabled={busy} />
      <label>{t('entryCode')}<input className={control} required value={entryCode}
        onChange={event => setEntryCode(event.target.value)}/></label>
      <label>{t('description')}<input className={control} required value={description}
        onChange={event => setDescription(event.target.value)}/></label>
      <AccountingReferencePicker kind="account" legalEntityId={scope.legalEntityId}
        label={t('debitAccountId')} value={debitAccount} onChange={setDebitAccount}
        canBrowse={permitted('accounting.accounts.view')} disabled={busy} />
      <AccountingReferencePicker kind="account" legalEntityId={scope.legalEntityId}
        label={t('creditAccountId')} value={creditAccount} onChange={setCreditAccount}
        canBrowse={permitted('accounting.accounts.view')} disabled={busy} />
      <label>{t('amountMinor')}<input className={control} inputMode="numeric" required value={amount}
        onChange={event => setAmount(event.target.value)}/></label>
      <label>{t('journalDate')}<input className={control} type="date" required value={date}
        onChange={event => setDate(event.target.value)}/></label>
      <p className="text-xs text-content-secondary">{t('exactMinorUnits')}</p>
      <button type="submit" disabled={busy || !periodId || !debitAccount || !creditAccount ||
        debitAccount.trim() === creditAccount.trim()}
        className={button}>{t('createDraft')}</button>
      </form>}
    </div>}
  </section>
}
