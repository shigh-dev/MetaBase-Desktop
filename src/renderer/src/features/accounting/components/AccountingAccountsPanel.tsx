import { UiTable, UiTableHead, UiTh, UiTd, UiCellText, UiTableEmpty } from '../../../components/ui/UiTable'
// src\renderer\src\features\accounting\components\AccountingAccountsPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ACCOUNTING_TYPES, ACCOUNTING_BALANCES } from
  '../../../../../shared/contracts/accounting/accounting-common'
import type { AccountingAccountType, AccountingBalance } from
  '../../../../../shared/contracts/accounting/accounting-common'
import { ACCOUNTING_ACCOUNT_METHODS } from
  '../../../../../shared/contracts/accounting/ledger-accounts'
import type { LedgerAccountRecord, LedgerAccountListResult } from
  '../../../../../shared/contracts/accounting/ledger-accounts'
import { ACCOUNTING_ACCOUNT_LIFECYCLE_METHODS } from
  '../../../../../shared/contracts/accounting/ledger-account-lifecycle'
import type { AccountingPanelProps } from '../AccountingWorkspace'

const control = 'w-full min-w-0 rounded-app-md border border-line bg-field px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand'
const button = 'min-h-9 rounded-app-md border border-line px-3 py-2 text-sm font-medium hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50'
const invoke = <T,>(method: string, input: unknown): Promise<T> =>
  window.api.rpc.invoke<T>(method, input)

export default function AccountingAccountsPanel({ scope, permitted, revision, refresh }:
  AccountingPanelProps): React.JSX.Element {
  const { t,i18n } = useTranslation('accounting')
  const canView = permitted('accounting.accounts.view')
  const canManage = permitted('accounting.accounts.manage')
  const [items, setItems] = useState<readonly LedgerAccountRecord[]>([])
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [type, setType] = useState<AccountingAccountType>('ASSET')
  const [normalBalance, setNormalBalance] = useState<AccountingBalance>('DEBIT')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setItems([]); setError(null)
    if (!canView) return
    let active = true
    void invoke<LedgerAccountListResult>(ACCOUNTING_ACCOUNT_METHODS.LIST,
      { legalEntityId: scope.legalEntityId, page: 1, pageSize: 100 })
      .then(result => { if (active) setItems(result.items) })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'RPC_ERROR') })
    return () => { active = false }
  }, [scope.legalEntityId, canView, revision])
  async function create(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busy || !canManage) return
    setBusy(true); setError(null)
    try {
      const result = await invoke<LedgerAccountRecord>(ACCOUNTING_ACCOUNT_METHODS.CREATE_DRAFT, {
        legalEntityId: scope.legalEntityId, code: code.trim().toUpperCase(),
        name: name.trim(), type, normalBalance, currencyPolicy: 'BASE_ONLY', isPostable: true
      })
      if (result.status !== 'DRAFT') throw new Error('INVALID_RESPONSE')
      setCode(''); setName(''); refresh()
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'RPC_ERROR') }
    finally { setBusy(false) }
  }
  async function transition(item: LedgerAccountRecord): Promise<void> {
    if (busy || !canManage || !['DRAFT','ACTIVE'].includes(item.status)) return
    setBusy(true); setError(null)
    try {
      const activating = item.status === 'DRAFT'
      const result = await invoke<{ readonly status: string; readonly id: string }>(
        activating ? ACCOUNTING_ACCOUNT_LIFECYCLE_METHODS.ACTIVATE :
          ACCOUNTING_ACCOUNT_LIFECYCLE_METHODS.DEACTIVATE,
        { legalEntityId: scope.legalEntityId, accountId: item.id, expectedVersion: item.version })
      if (result.id !== item.id || result.status !== (activating ? 'ACTIVE' : 'INACTIVE'))
        throw new Error('INVALID_RESPONSE')
      refresh()
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'RPC_ERROR') }
    finally { setBusy(false) }
  }
  return <section className="mb-panel mb-pro-surface min-w-0 rounded-app-lg border border-line bg-surface p-3 space-y-2.5">
    <h2 className="font-semibold">{t('accounts')}</h2>
    {error && <p role="alert" className="break-all text-danger">{error}</p>}
    {!canView ? <p>{t('permission')}</p> : <UiTable density="compact" label={t('accounts')}>
<UiTableHead><tr><UiTh>{t('code')}</UiTh><UiTh>{t('name')}</UiTh><UiTh>{t('accountType')}</UiTh><UiTh>{t('normalBalance')}</UiTh><UiTh>{t('status')}</UiTh><UiTh>{i18n.language.startsWith('en')?'Actions':i18n.language.startsWith('ps')?'کړنې':'عملیات'}</UiTh></tr></UiTableHead>
<tbody>{items.map(item=><tr key={item.id}><UiTd><bdi dir="ltr" className="mb-pro-number">{item.code}</bdi></UiTd><UiTd><UiCellText value={item.name}/></UiTd><UiTd>{item.type}</UiTd><UiTd>{item.normalBalance}<span className="block text-xs text-content-secondary">{item.currencyPolicy}</span></UiTd><UiTd>{item.status}</UiTd><UiTd>{canManage&&(item.status==='DRAFT'||item.status==='ACTIVE')&&<button className={button} type="button" disabled={busy} onClick={()=>void transition(item)}>{t(item.status==='DRAFT'?'activate':'deactivate')}</button>}</UiTd></tr>)}{items.length===0&&<UiTableEmpty columns={6}>{t('empty')}</UiTableEmpty>}</tbody></UiTable>}
    {canManage && <form className="grid gap-2" onSubmit={event => void create(event)}>
      <h3 className="font-medium">{t('newDraftAccount')}</h3>
      <label>{t('code')}<input className={control} required value={code}
        onChange={event => setCode(event.target.value)}/></label>
      <label>{t('name')}<input className={control} required value={name}
        onChange={event => setName(event.target.value)}/></label>
      <label>{t('accountType')}<select className={control} value={type}
        onChange={event => setType(event.target.value as AccountingAccountType)}>
        {ACCOUNTING_TYPES.map(value => <option key={value} value={value}>{value}</option>)}
      </select></label>
      <label>{t('normalBalance')}<select className={control} value={normalBalance}
        onChange={event => setNormalBalance(event.target.value as AccountingBalance)}>
        {ACCOUNTING_BALANCES.map(value => <option key={value} value={value}>{value}</option>)}
      </select></label>
      <p className="text-xs text-content-secondary">{t('baseCurrencyOnly')}</p>
      <button className={button} disabled={busy} type="submit">{t('createDraft')}</button>
    </form>}
  </section>
}
