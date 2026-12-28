import { UiTable, UiTableHead, UiTh, UiTd, UiTableEmpty } from '../../../components/ui/UiTable'
// src\renderer\src\features\accounting\components\AccountingReviewPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Plus } from 'lucide-react'
import { ACCOUNTING_OVERVIEW_METHODS } from
  '../../../../../shared/contracts/accounting/accounting-overview'
import type { AccountingOverviewResult } from
  '../../../../../shared/contracts/accounting/accounting-overview'
import { ACCOUNTING_SOURCE_METHODS, ACCOUNTING_SOURCE_TYPES } from
  '../../../../../shared/contracts/accounting/accounting-source-readiness'
import type { AccountingSourceReadinessResult, AccountingSourceType } from
  '../../../../../shared/contracts/accounting/accounting-source-readiness'
import { ACCOUNTING_RULE_METHODS, RULE_SOURCE_TYPES } from
  '../../../../../shared/contracts/accounting/posting-rules'
import type { PostingRuleListResult, PostingRuleDraftRecord, RuleSourceType, RuleSide } from
  '../../../../../shared/contracts/accounting/posting-rules'
import type { AccountingPanelProps } from '../AccountingWorkspace'
import AccountingReferencePicker from './AccountingReferencePicker'

const control = 'w-full min-w-0 rounded-app-md border border-line bg-field px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand'
const button = 'min-h-9 rounded-app-md border border-line px-3 py-2 text-sm font-medium hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50'
const invoke = <T,>(method: string, input: unknown): Promise<T> =>
  window.api.rpc.invoke<T>(method, input)

export default function AccountingReviewPanel({ scope, permitted, revision, refresh }:
  AccountingPanelProps): React.JSX.Element {
  const { t } = useTranslation('accounting')
  const canInspect = permitted('accounting.integrity.view')
  const canRules = permitted('accounting.posting.manage')
  const [overview, setOverview] = useState<AccountingOverviewResult | null>(null)
  const [sourceType, setSourceType] = useState<AccountingSourceType>('SALES_INVOICE')
  const [sourceId, setSourceId] = useState('')
  const [sourceResult, setSourceResult] = useState<AccountingSourceReadinessResult | null>(null)
  const [rules, setRules] = useState<readonly PostingRuleDraftRecord[]>([])
  const [ruleSetKey, setRuleSetKey] = useState('')
  const [ruleCode, setRuleCode] = useState('')
  const [ruleName, setRuleName] = useState('')
  const [ruleAccountId, setRuleAccountId] = useState('')
  const [ruleSourceType, setRuleSourceType] = useState<RuleSourceType>('SALES_INVOICE')
  const [ruleSide, setRuleSide] = useState<RuleSide>('DEBIT')
  const [showForm, setShowForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setRules([]); setOverview(null); setSourceResult(null); setError(null)
    if (!canRules) return
    let active = true
    void invoke<PostingRuleListResult>(ACCOUNTING_RULE_METHODS.LIST_DRAFTS,
      { legalEntityId: scope.legalEntityId, page: 1, pageSize: 100 })
      .then(result => { if (active) setRules(result.items) })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'RPC_ERROR') })
    return () => { active = false }
  }, [scope.legalEntityId, canRules, revision])
  async function run(task: () => Promise<void>): Promise<void> {
    if (busy) return
    setBusy(true); setError(null)
    try { await task() }
    catch (e: unknown) { setError(e instanceof Error ? e.message : 'RPC_ERROR') }
    finally { setBusy(false) }
  }
  function loadOverview(): void {
    if (!canInspect) return
    setOverview(null)
    void run(async () => {
      const result = await invoke<AccountingOverviewResult>(ACCOUNTING_OVERVIEW_METHODS.SUMMARY,
        { legalEntityId: scope.legalEntityId })
      if (result.legalEntityId !== scope.legalEntityId || result.canPostNow ||
        result.ledgerBalancesVerified || result.auditChainVerified ||
        result.financialPostingPerformed) throw new Error('INVALID_RESPONSE')
      setOverview(result)
    })
  }
  function inspectSource(): void {
    if (!canInspect || !sourceId) return
    setSourceResult(null)
    void run(async () => {
      const result = await invoke<AccountingSourceReadinessResult>(
        ACCOUNTING_SOURCE_METHODS.INSPECT,
        { ...scope, sourceType, sourceDocumentId: sourceId.trim() })
      if (result.sourceType !== sourceType || result.sourceDocumentId !== sourceId.trim() ||
        result.canPostNow || result.journalCreated || result.auditChainVerified)
        throw new Error('INVALID_RESPONSE')
      setSourceResult(result)
    })
  }
  async function createRule(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!canRules || busy || !ruleAccountId.trim()) return
    await run(async () => {
      const amountSource = ruleSourceType === 'PAYMENT' ? 'PAYMENT_AMOUNT' :
        ruleSourceType === 'REFUND' ? 'REFUND_AMOUNT' : 'TOTAL_AMOUNT'
      const result = await invoke<PostingRuleDraftRecord>(ACCOUNTING_RULE_METHODS.CREATE_DRAFT, {
        legalEntityId: scope.legalEntityId, ruleSetKey: ruleSetKey.trim().toUpperCase(),
        ruleCode: ruleCode.trim().toUpperCase(), ruleVersion: 1, lineNumber: 1,
        name: ruleName.trim(), sourceType: ruleSourceType, side: ruleSide,
        amountSource, ledgerAccountId: ruleAccountId.trim(),
        effectiveFrom: new Date().toISOString()
      })
      if (result.status !== 'DRAFT') throw new Error('INVALID_RESPONSE')
      setRuleCode(''); setRuleName(''); refresh()
    })
  }
  return <section className="mb-panel mb-pro-surface min-w-0 rounded-app-lg border border-line bg-surface p-3 space-y-2.5">
    <h2 className="font-semibold">{t('review')}</h2>
    {error && <p role="alert" className="break-all text-danger">{error}</p>}
    {canInspect ? <div className="min-w-0 mb-pro-surface space-y-2.5">
      <button className={button} type="button" disabled={busy} onClick={loadOverview}>
        {t('loadOverview')}</button>
      {overview && <div className="rounded-app-md border border-line p-3 text-sm space-y-1">
        <p>{t('accounts')}: {overview.accountsActive} / {overview.accountsTotal}</p>
        <p>{t('periods')}: {overview.periodsOpen} {t('open')} · {overview.periodsPlanned} {t('planned')}</p>
        <p>{t('journals')}: {overview.journalsDraft} DRAFT · {overview.journalsPosted} POSTED</p>
        <p>{t('rules')}: {overview.rulesDraft} DRAFT · {overview.rulesActive} ACTIVE</p>
        <p>{t('postedEvidenceGaps')}: {overview.postedJournalsWithoutEvidence}</p>
        <p>{t('openPostingFlags')}: {overview.openPeriodsWithPostingEnabled}</p>
        <p className="break-all">{t('warnings')}: {overview.warnings.join(' · ')}</p>
      </div>}
      <h3 className="font-medium">{t('sourceReadiness')}</h3>
      <label>{t('sourceType')}<select className={control} value={sourceType}
        onChange={event => { setSourceType(event.target.value as AccountingSourceType); setSourceResult(null) }}>
        {ACCOUNTING_SOURCE_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
      </select></label>
      <label>{t('sourceDocumentId')}<input className={control} value={sourceId}
        onChange={event => { setSourceId(event.target.value); setSourceResult(null) }}/></label>
      <button className={button} type="button" disabled={busy || !sourceId}
        onClick={inspectSource}>{t('inspectSource')}</button>
      {sourceResult && <div className="rounded-app-md border border-line p-3 text-sm space-y-1">
        <p>{t('status')}: {sourceResult.sourceStatus ?? t('unknown')}</p>
        <p>{t('postedJournals')}: {sourceResult.postedJournalCount}</p>
        <p className="break-all">{t('blockers')}: {sourceResult.blockers.join(' · ')}</p>
      </div>}
    </div> : <p>{t('permission')}</p>}
    {canRules && <div className="min-w-0 mb-pro-surface space-y-2.5">
      <h3 className="font-medium">{t('rules')}</h3>
      <UiTable density="compact" label={t('rules')}>
<UiTableHead><tr><UiTh>{t('ruleCode')}</UiTh><UiTh>{t('sourceType')}</UiTh><UiTh>{t('side')}</UiTh><UiTh>{t('status')}</UiTh></tr></UiTableHead>
<tbody>{rules.map(rule=><tr key={rule.id}><UiTd><bdi dir="ltr" className="mb-pro-number">{rule.ruleCode}</bdi></UiTd><UiTd>{rule.sourceType}</UiTd><UiTd>{rule.side}</UiTd><UiTd>{rule.status}</UiTd></tr>)}{rules.length===0&&<UiTableEmpty columns={4}>{t('empty')}</UiTableEmpty>}</tbody></UiTable>
      <button type="button" className={button + ' inline-flex items-center gap-2'}
        aria-expanded={showForm} onClick={() => setShowForm(value => !value)}>
        <Plus size={16} aria-hidden="true" />{t('newDraftRule')}
        <ChevronDown size={16} aria-hidden="true" className={showForm ? 'rotate-180' : ''} />
      </button>
      {showForm && <form className="grid gap-2" onSubmit={event => void createRule(event)}>
        <h4 className="font-medium">{t('newDraftRule')}</h4>
        <label>{t('ruleSetKey')}<input className={control} required value={ruleSetKey}
          onChange={event => setRuleSetKey(event.target.value)}/></label>
        <label>{t('ruleCode')}<input className={control} required value={ruleCode}
          onChange={event => setRuleCode(event.target.value)}/></label>
        <label>{t('name')}<input className={control} required value={ruleName}
          onChange={event => setRuleName(event.target.value)}/></label>
        <AccountingReferencePicker kind="account" legalEntityId={scope.legalEntityId}
          label={t('ledgerAccountId')} value={ruleAccountId} onChange={setRuleAccountId}
          canBrowse={permitted('accounting.accounts.view')} disabled={busy} />
        <label>{t('sourceType')}<select className={control} value={ruleSourceType}
          onChange={event => setRuleSourceType(event.target.value as RuleSourceType)}>
          {RULE_SOURCE_TYPES.map(type => <option value={type} key={type}>{type}</option>)}
        </select></label>
        <label>{t('side')}<select className={control} value={ruleSide}
          onChange={event => setRuleSide(event.target.value as RuleSide)}>
          <option value="DEBIT">DEBIT</option><option value="CREDIT">CREDIT</option>
        </select></label>
        <p className="text-xs text-content-secondary">{t('draftRulesOnly')}</p>
        <button className={button} disabled={busy} type="submit">{t('createDraft')}</button>
      </form>}
    </div>}
    <p className="text-xs text-content-secondary">{t('unverifiedTotals')}</p>
  </section>
}
