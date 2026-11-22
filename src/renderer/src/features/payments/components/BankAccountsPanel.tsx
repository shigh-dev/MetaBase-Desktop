// src\renderer\src\features\payments\components\BankAccountsPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PAYMENT_BANK_METHODS } from '../../../../../shared/contracts/payments/bank-accounts'
import type { BankAccountListResult, BankAccountSafeRecord } from
  '../../../../../shared/contracts/payments/bank-accounts'
import type { PaymentsPanelProps } from '../PaymentsWorkspace'
const button = 'rounded-xl border border-line px-3 py-2 text-sm disabled:opacity-50'
const control = 'w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm'
const invoke = <T,>(method: string, input: unknown): Promise<T> =>
  window.api.rpc.invoke<T>(method, input)
export default function BankAccountsPanel({ scope, permitted, revision, refresh }:
  PaymentsPanelProps): React.JSX.Element {
  const { t } = useTranslation('payments')
  const canView = permitted('payments.bank.view')
  const canManage = permitted('payments.bank.manage')
  const [items, setItems] = useState<readonly BankAccountSafeRecord[]>([])
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [currencyCode, setCurrencyCode] = useState('AFN')
  const [bankName, setBankName] = useState('')
  const [holder, setHolder] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setItems([])
    if (!canView) return
    let active = true
    void invoke<BankAccountListResult>(PAYMENT_BANK_METHODS.LIST,
      { ...scope, page: 1, pageSize: 100 }).then(result => {
      if (!active) return
      if (result.items.some(item => item.branchId !== scope.branchId ||
        item.legalEntityId !== scope.legalEntityId)) throw new Error('INVALID_SCOPE')
      setItems(result.items)
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'RPC_ERROR') })
    return () => { active = false }
  }, [scope.legalEntityId, scope.branchId, canView, revision])
  async function create(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busy || !canManage) return
    setBusy(true); setError(null)
    try {
      const result = await invoke<BankAccountSafeRecord>(PAYMENT_BANK_METHODS.CREATE_DRAFT,
        { ...scope, code: code.trim(), name: name.trim(),
          currencyCode, bankName: bankName.trim(), accountHolderName: holder.trim() })
      if (result.status !== 'DRAFT' || result.code !== code.trim() ||
        result.currencyCode !== currencyCode || result.branchId !== scope.branchId) {
        throw new Error('INVALID_RESPONSE')
      }
      setCode(''); setName(''); setBankName(''); setHolder(''); refresh()
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'RPC_ERROR') }
    finally { setBusy(false) }
  }
  return <section className="rounded-2xl border border-line bg-surface p-4 space-y-3">
    <h2 className="font-semibold">{t('banks')}</h2>
    {error && <p role="alert" className="break-all text-red-600">{error}</p>}
    {!canView ? <p>{t('permission')}</p> : <>
      <ul className="space-y-2 text-sm">{items.map(item =>
        <li key={item.id} className="rounded-xl border border-line p-2">
          <strong>{item.code}</strong> · {item.name} · {item.currencyCode} · {item.status}
        </li>)}</ul>
      {items.length === 0 && <p className="text-sm text-content-secondary">{t('empty')}</p>}
    </>}
    {canManage && <form className="grid gap-2" onSubmit={event => void create(event)}>
      <label>{t('code')}<input className={control} value={code}
        onChange={event => setCode(event.target.value)} required/></label>
      <label>{t('name')}<input className={control} value={name}
        onChange={event => setName(event.target.value)} required/></label>
      <label>{t('currency')}<select className={control} value={currencyCode}
        onChange={event => setCurrencyCode(event.target.value)}>
        <option value="AFN">AFN</option><option value="USD">USD</option></select></label>
      <label>{t('bankName')}<input className={control} value={bankName}
        onChange={event => setBankName(event.target.value)} required/></label>
      <label>{t('accountHolder')}<input className={control} value={holder}
        onChange={event => setHolder(event.target.value)} required/></label>
      <p className="text-xs text-content-secondary">{t('bankDraftOnly')}</p>
      <button className={button} type="submit" disabled={busy}>{t('createBankDraft')}</button>
    </form>}
  </section>
}
