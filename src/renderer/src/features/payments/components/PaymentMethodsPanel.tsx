// src\renderer\src\features\payments\components\PaymentMethodsPanel.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PAYMENT_METHOD_METHODS } from '../../../../../shared/contracts/payments/payment-methods'
import type { PaymentMethodRecord, PaymentMethodListResult } from
  '../../../../../shared/contracts/payments/payment-methods'
import type { PaymentsPanelProps } from '../PaymentsWorkspace'
const button = 'rounded-xl border border-line px-3 py-2 text-sm disabled:opacity-50'
const control = 'w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm'
const invoke = <T,>(method: string, input: unknown): Promise<T> =>
  window.api.rpc.invoke<T>(method, input)
export default function PaymentMethodsPanel({ scope, permitted, revision, refresh }:
  PaymentsPanelProps): React.JSX.Element {
  const { t } = useTranslation('payments')
  const canView = permitted('payments.methods.view')
  const canManage = permitted('payments.methods.manage')
  const [items, setItems] = useState<readonly PaymentMethodRecord[]>([])
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setItems([])
    if (!canView) return
    let active = true
    void invoke<PaymentMethodListResult>(PAYMENT_METHOD_METHODS.LIST,
      { ...scope, page: 1, pageSize: 100 }).then(result => {
      if (active) setItems(result.items)
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'RPC_ERROR') })
    return () => { active = false }
  }, [scope.legalEntityId, scope.branchId, canView, revision])
  async function create(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busy || !canManage) return
    setBusy(true); setError(null)
    try {
      const result = await invoke<PaymentMethodRecord>(PAYMENT_METHOD_METHODS.CREATE,
        { ...scope, code: code.trim(), name: name.trim(), type: 'CASH' })
      if (result.code !== code.trim() || result.type !== 'CASH') throw new Error('INVALID_RESPONSE')
      setCode(''); setName(''); refresh()
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'RPC_ERROR') }
    finally { setBusy(false) }
  }
  return <section className="rounded-2xl border border-line bg-surface p-4 space-y-3">
    <h2 className="font-semibold">{t('methods')}</h2>
    {!canView ? <p>{t('permission')}</p> : <>
      {error && <p role="alert" className="break-all text-red-600">{error}</p>}
      <ul className="space-y-2 text-sm">{items.map(item =>
        <li key={item.id} className="rounded-xl border border-line p-2">
          <strong>{item.code}</strong> · {item.name} · {item.type} · {item.status}
        </li>)}</ul>
      {items.length === 0 && <p className="text-sm text-content-secondary">{t('empty')}</p>}
    </>}
    {canManage && <form className="grid gap-2" onSubmit={event => void create(event)}>
      <label>{t('code')}<input className={control} value={code}
        onChange={event => setCode(event.target.value)} required/></label>
      <label>{t('name')}<input className={control} value={name}
        onChange={event => setName(event.target.value)} required/></label>
      <p className="text-xs text-content-secondary">{t('cashMethodOnly')}</p>
      <button className={button} type="submit" disabled={busy}>{t('createCashMethod')}</button>
    </form>}
  </section>
}
