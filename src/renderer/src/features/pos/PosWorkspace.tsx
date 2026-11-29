// src/renderer/src/features/pos/PosWorkspace.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import type { WorkspaceBranch, WorkspaceContextResult } from '../../../../shared/contracts/workspace'
import type { PosTerminalRecord, PosTerminalListResult, PosTerminalTargetStatus } from '../../../../shared/contracts/pos/pos-terminals'
import { POS_TERMINAL_METHODS } from '../../../../shared/contracts/pos/pos-terminals'
import type { PosSessionRecord, PosSessionListResult } from '../../../../shared/contracts/pos/pos-sessions'
import { POS_SESSION_METHODS } from '../../../../shared/contracts/pos/pos-sessions'
import type { PosCashSummary, PosCashListResult, PosCashMovementRecord, PosManualCashType } from '../../../../shared/contracts/pos/pos-cash'
import { POS_CASH_METHODS, POS_MANUAL_CASH_TYPES } from '../../../../shared/contracts/pos/pos-cash'
import type { PosCashClosePreview } from '../../../../shared/contracts/pos/pos-cash-close'
import { POS_CASH_CLOSE_METHODS } from '../../../../shared/contracts/pos/pos-cash-close'
import type { PosCheckoutPreview, PosCheckoutLine } from '../../../../shared/contracts/pos/pos-checkout'
import { POS_CHECKOUT_METHODS } from '../../../../shared/contracts/pos/pos-checkout'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
import { POS_UI_PERMISSIONS as P } from './navigation'
import { ensurePosTranslations } from './routes'
import SalesCustomerPicker, { salesCustomerAccess } from '../sales/components/SalesCustomerPicker'

const card = 'rounded-2xl border border-line bg-surface p-4 space-y-3'
const control = 'mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm'
const button = 'rounded-xl border border-line px-3 py-2 text-sm hover:bg-surface-secondary disabled:opacity-50'
const key = (): string => crypto.randomUUID().replace(/-/g, '')
const invoke = <T,>(method: string, input: unknown): Promise<T> => window.api.rpc.invoke<T>(method, input)
const errorCode = (error: unknown): string => error instanceof Error ? error.message : 'INVALID_RESPONSE'
function allowed(context: WorkspaceContextResult, branch: WorkspaceBranch, permission: string): boolean {
  return context.permissions.some(entry => entry.code === permission && (
    entry.scope === 'TENANT' ||
    (entry.scope === 'LEGAL_ENTITY' && entry.legalEntityId === branch.legalEntityId) ||
    (entry.scope === 'BRANCH' && entry.legalEntityId === branch.legalEntityId && entry.branchId === branch.id)))
}
function Field({label, value, onChange, type = 'text'}: {label: string; value: string;
  onChange: (value: string) => void; type?: string}): React.JSX.Element {
  return <label className="block text-sm">{label}<input className={control} type={type}
    value={value} onChange={event => onChange(event.target.value)}/></label>
}
function BranchPos({branch, context}: {branch: WorkspaceBranch; context: WorkspaceContextResult}): React.JSX.Element {
  const {t, i18n} = useTranslation('pos')
  const navigate=useNavigate()
  const tr=(fa:string,ps:string,en:string)=>i18n.language.startsWith('ps')?ps:i18n.language.startsWith('en')?en:fa
  const scope = {legalEntityId: branch.legalEntityId, branchId: branch.id}
  const can = (code: string) => allowed(context, branch, code)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rev, setRev] = useState(0)
  const [terminals, setTerminals] = useState<readonly PosTerminalRecord[]>([])
  const [terminalId, setTerminalId] = useState('')
  const [sessions, setSessions] = useState<readonly PosSessionRecord[]>([])
  const [sessionId, setSessionId] = useState('')
  const [cash, setCash] = useState<PosCashSummary | null>(null)
  const [cashMovements, setCashMovements] = useState<readonly PosCashMovementRecord[]>([])
  const [editingTerminalId, setEditingTerminalId] = useState('')
  const [closing, setClosing] = useState<PosCashClosePreview | null>(null)
  const [checkout, setCheckout] = useState<PosCheckoutPreview | null>(null)
  const [code, setCode] = useState('POS01')
  const [name, setName] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [priceListId, setPriceListId] = useState('')
  const [currency, setCurrency] = useState<'AFN' | 'USD'>('AFN')
  const [cashType, setCashType] = useState<PosManualCashType>('OPENING_FLOAT')
  const [cashAmount, setCashAmount] = useState('')
  const [cashReference, setCashReference] = useState('')
  const [counted, setCounted] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [validatedCustomerId, setValidatedCustomerId] = useState('')
  const customerAccess = salesCustomerAccess(context)
  const customerReady = customerAccess.canView && customerAccess.canViewSensitive &&
    customerId !== '' && validatedCustomerId === customerId
  const [productId, setProductId] = useState('')
  const [variantId, setVariantId] = useState('')
  const [unitId, setUnitId] = useState('')
  const [quantity, setQuantity] = useState('1000')
  const [quantityScale, setQuantityScale] = useState('1000')
  const [baseScale, setBaseScale] = useState('1000')
  const [numerator, setNumerator] = useState('1')
  const [denominator, setDenominator] = useState('1')
  const selected = terminals.find(item => item.id === terminalId) ?? null
  const session = sessions.find(item => item.id === sessionId) ?? null
  const refresh = () => setRev(value => value + 1)
  async function act(task: () => Promise<unknown>): Promise<void> {
    if (busy) return
    setBusy(true); setError(null)
    try { await task(); setCheckout(null); setClosing(null); refresh() }
    catch (e: unknown) { setError(errorCode(e)) }
    finally { setBusy(false) }
  }
  useEffect(() => {
    if (!can(P.TERMINALS_VIEW)) return
    let active = true
    void invoke<PosTerminalListResult>(POS_TERMINAL_METHODS.LIST,
      {...scope, page: 1, pageSize: 100}).then(result => {
      if (!active) return
      if (result.items.some(item => item.branchId !== scope.branchId ||
        item.legalEntityId !== scope.legalEntityId)) throw new Error('INVALID_SCOPE')
      setTerminals(result.items)
      setTerminalId(previous => result.items.some(item => item.id === previous) ? previous : result.items[0]?.id ?? '')
    }).catch((e: unknown) => {if (active) setError(errorCode(e))})
    return () => {active = false}
  }, [branch.id, branch.legalEntityId, rev])
  useEffect(() => {
    setSessions([]); setSessionId(''); setCash(null); setCashMovements([]); setClosing(null); setCheckout(null)
  }, [terminalId])
  useEffect(() => {
    if (!terminalId || !can(P.SESSIONS_VIEW)) return
    let active = true
    void invoke<PosSessionListResult>(POS_SESSION_METHODS.LIST,
      {...scope, posTerminalId: terminalId, page: 1, pageSize: 100}).then(result => {
      if (!active) return
      if (result.items.some(item => item.branchId !== scope.branchId ||
        item.legalEntityId !== scope.legalEntityId || item.posTerminalId !== terminalId))
        throw new Error('INVALID_SCOPE')
      setSessions(result.items)
      setSessionId(previous => result.items.some(item => item.id === previous) ? previous : result.items[0]?.id ?? '')
    }).catch((e: unknown) => {if (active) setError(errorCode(e))})
    return () => {active = false}
  }, [branch.id, branch.legalEntityId, terminalId, rev])
  useEffect(() => {
    setCash(null); setCashMovements([]); setClosing(null)
    if (!sessionId || !can(P.CASH_VIEW)) return
    let active = true
    void Promise.all([
      invoke<PosCashSummary>(POS_CASH_METHODS.SUMMARY, {...scope, posSessionId: sessionId}),
      invoke<PosCashListResult>(POS_CASH_METHODS.LIST,
        {...scope, posSessionId: sessionId, page: 1, pageSize: 30})
    ]).then(([summary, movements]) => {
      if (!active) return
      if (summary.posSessionId !== sessionId ||
        movements.items.some(item => item.posSessionId !== sessionId))
        throw new Error('INVALID_RESPONSE')
      setCash(summary); setCashMovements(movements.items)
    }).catch((e: unknown) => {if (active) setError(errorCode(e))})
    return () => {active = false}
  }, [branch.id, branch.legalEntityId, sessionId, rev])
  const editTerminal = () => {
    if (!selected || selected.status !== 'DRAFT') return
    setEditingTerminalId(selected.id); setCode(selected.code); setName(selected.name)
    setWarehouseId(selected.defaultWarehouseId ?? '')
    setPriceListId(selected.defaultPriceListId ?? '')
    setCurrency(selected.defaultCurrencyCode === 'USD' ? 'USD' : 'AFN')
  }
  const terminalSave = () => act(async () => {
    if (editingTerminalId && (!selected || selected.id !== editingTerminalId ||
      selected.status !== 'DRAFT')) throw new Error('STALE_TERMINAL')
    const isUpdate = !!selected && editingTerminalId === selected.id && selected.status === 'DRAFT'
    const payload = {...scope, name, defaultWarehouseId: warehouseId,
      defaultCurrencyCode: currency, defaultPriceListId: priceListId,
      allowsCashPayments: true, allowsNonCashPayments: false, allowsReturns: true}
    const record = isUpdate ?
      await invoke<PosTerminalRecord>(POS_TERMINAL_METHODS.UPDATE,
        {...payload, terminalId: selected.id, version: selected.version}) :
      await invoke<PosTerminalRecord>(POS_TERMINAL_METHODS.CREATE,
        {...payload, code, type: 'FIXED'})
    if (record.branchId !== scope.branchId || record.legalEntityId !== scope.legalEntityId ||
        (isUpdate && record.id !== selected.id)) throw new Error('INVALID_RESPONSE')
    setEditingTerminalId(''); setTerminalId(record.id)
  })
  const statusChange = (status: PosTerminalTargetStatus) => {
    if (!selected || !window.confirm(t('confirm'))) return
    void act(() => invoke(POS_TERMINAL_METHODS.CHANGE_STATUS,
      {...scope, terminalId: selected.id, version: selected.version, status}))
  }
  const sessionTransition = (method: string) => {
    if (!session || !window.confirm(t('confirm'))) return
    void act(() => invoke(method, {...scope, posSessionId: session.id, version: session.version}))
  }
  const openSession = () => {
    if (!selected || !window.confirm(t('confirm'))) return
    void act(() => invoke(POS_SESSION_METHODS.OPEN,
      {...scope, posTerminalId: selected.id, idempotencyKey: key()}))
  }
  const manualCash = () => {
    if (!session || !window.confirm(t('confirm'))) return
    void act(() => invoke(POS_CASH_METHODS.POST_MANUAL, {...scope, posSessionId: session.id,
      type: cashType, amountMinor: cashAmount, idempotencyKey: key(),
      ...(cashReference.trim() ? {referenceNumber: cashReference.trim()} : {})}))
  }
  const closePreview = () => {
    if (!session) return
    void actPreview()
  }
  async function actPreview(): Promise<void> {
    if (!session || busy) return
    setBusy(true); setError(null)
    try {
      const result = await invoke<PosCashClosePreview>(POS_CASH_CLOSE_METHODS.PREVIEW,
        {...scope, posSessionId: session.id})
      if (result.ledger.posSessionId !== session.id) throw new Error('INVALID_RESPONSE')
      setClosing(result)
    } catch (e: unknown) {setError(errorCode(e))}
    finally {setBusy(false)}
  }
  const countCash = () => {
    if (!session || !closing?.canCount || !window.confirm(t('confirm'))) return
    void act(() => invoke(POS_CASH_CLOSE_METHODS.COUNT, {...scope, posSessionId: session.id,
      sessionVersion: closing.sessionVersion, countedCashMinor: counted, idempotencyKey: key()}))
  }
  const finalizeClose = () => {
    if (!session || !closing?.canFinalize || !closing.close || !window.confirm(t('confirm'))) return
    void act(() => invoke(POS_CASH_CLOSE_METHODS.FINALIZE, {...scope, posSessionId: session.id,
      sessionVersion: closing.sessionVersion, closeVersion: closing.close!.version}))
  }
  async function checkoutPreview(): Promise<void> {
    if (!session || busy || !customerReady) return
    setBusy(true); setError(null); setCheckout(null)
    const line: PosCheckoutLine = {
      lineKey: 'POS-1', productId, productVariantId: variantId, unitId,
      orderedQuantityScaled: quantity, quantityScale: Number(quantityScale),
      baseQuantityScale: Number(baseScale), conversionNumerator: numerator,
      conversionDenominator: denominator
    }
    try {
      const result = await invoke<PosCheckoutPreview>(POS_CHECKOUT_METHODS.PREVIEW,
        {...scope, posSessionId: session.id, customerPartyId: customerId, lines: [line]})
      if (result.posSessionId !== session.id || result.paymentSettlementEnabled ||
        result.stockPostingEnabled || result.taxFinalized) throw new Error('INVALID_RESPONSE')
      setCheckout(result)
    } catch (e: unknown) {setError(errorCode(e))}
    finally {setBusy(false)}
  }
  const field = (label: string, value: string, change: (value: string) => void) =>
    <Field label={label} value={value} onChange={change}/>
  return <div className="mx-auto max-w-[1700px] space-y-5 pb-10">
    {can('sales.orders.view') && can('sales.orders.manage') && <section className={card}>
      <h2 className="font-semibold">{tr('فروش مستقیم کسب‌وکار','د سوداګرۍ مستقیم پلور','Business direct sales')}</h2>
      <p className="text-sm text-content-secondary">{tr('برای ثبت نهایی از صفحه فروش استفاده کنید و شعبه صحیح را انتخاب کنید. این عملیات به نشست صندوق POS تخصیص نمی‌یابد.','د وروستي ثبت لپاره د پلور پاڼه او سمه څانګه وټاکئ. دا عملیات د POS ناستې سره نه تړل کېږي.','Use the sales page for final posting and select the correct branch. This is not allocated to a POS cash session.')}</p>
      <button type="button" className={button} disabled={busy} onClick={()=>navigate('/sales/orders')}>{tr('رفتن به فروش مستقیم','مستقیم پلور ته لاړ شئ','Open direct sales')}</button>
    </section>}
    <p className="text-sm text-content-secondary">{t('device')}</p>
    {error && <p role="alert" className="text-red-600" dir="ltr">{error}</p>}
    {busy && <p role="status">{t('busy')}</p>}
    <div className="grid gap-5 xl:grid-cols-2">
      <section className={card}>
        <div className="flex items-center justify-between"><h2 className="font-semibold">{t('terminals')}</h2>
          <button className={button} type="button" onClick={refresh}>{t('reload')}</button></div>
        <select className={control} aria-label={t('terminals')} value={terminalId}
          onChange={event => {setEditingTerminalId(''); setTerminalId(event.target.value)}}>
          <option value="">{t('select')}</option>
          {terminals.map(item => <option key={item.id} value={item.id}>{item.code} · {item.name} · {item.status}</option>)}
        </select>
        {!terminals.length && <p>{t('missing')}</p>}
        {can(P.TERMINALS_MANAGE) && <form className="grid gap-3 sm:grid-cols-2"
          onSubmit={event => {event.preventDefault(); void terminalSave()}}>
          {field(t('code'), code, setCode)}{field(t('name'), name, setName)}
          {field(t('warehouse'), warehouseId, setWarehouseId)}
          {field(t('priceList'), priceListId, setPriceListId)}
          <label className="text-sm">{t('currency')}<select className={control}
            value={currency} onChange={event => setCurrency(event.target.value as 'AFN' | 'USD')}>
            <option value="AFN">AFN</option><option value="USD">USD</option></select></label>
          <button className={button} type="submit" disabled={busy}>{t(editingTerminalId ? 'save' : 'create')}</button>
        </form>}
        {selected && <div className="space-y-2 rounded-xl border border-line p-3">
          <p>{selected.name} · {selected.status} · v{selected.version}</p>
          <p className="break-all text-xs" dir="ltr">{selected.id}</p>
          {can(P.TERMINALS_MANAGE) && selected.status === 'DRAFT' &&
            <button type="button" className={button} onClick={editTerminal}>{t('edit')}</button>}
          {can(P.TERMINALS_STATUS) && <div className="flex flex-wrap gap-2">
            {(selected.status === 'DRAFT' || selected.status === 'SUSPENDED') &&
              <button type="button" className={button} disabled={busy} onClick={() => statusChange('ACTIVE')}>{t('activate')}</button>}
            {selected.status === 'ACTIVE' && <button className={button} type="button" disabled={busy}
              onClick={() => statusChange('SUSPENDED')}>{t('suspend')}</button>}
            {['ACTIVE','SUSPENDED'].includes(selected.status) && <button className={button} type="button"
              disabled={busy} onClick={() => statusChange('DISABLED')}>{t('disable')}</button>}
            {selected.status === 'DISABLED' && <button className={button} type="button"
              disabled={busy} onClick={() => statusChange('RETIRED')}>{t('retire')}</button>}
            {['DRAFT','RETIRED'].includes(selected.status) && <button className={button} type="button"
              disabled={busy} onClick={() => statusChange('ARCHIVED')}>{t('archive')}</button>}
          </div>}
        </div>}
      </section>
      <section className={card}>
        <h2 className="font-semibold">{t('sessions')}</h2>
        {selected && can(P.SESSIONS_VIEW) && <>
          <select className={control} value={sessionId} aria-label={t('sessions')}
            onChange={event => setSessionId(event.target.value)}>
            <option value="">{t('select')}</option>
            {sessions.map(item => <option key={item.id} value={item.id}>
              {item.sessionKey} · {item.status}</option>)}
          </select>
          {can(P.SESSIONS_OPEN) && selected.status === 'ACTIVE' &&
            <button type="button" className={button} disabled={busy} onClick={openSession}>{t('openSession')}</button>}
          {session && <div className="space-y-2 rounded-xl border border-line p-3">
            <p>{session.status} · {session.businessDate} · v{session.version}</p>
            <p className="break-all text-xs" dir="ltr">{session.id}</p>
            {can(P.SESSIONS_MANAGE) && <div className="flex gap-2">
              {session.status === 'OPEN' && <button type="button" className={button}
                disabled={busy} onClick={() => sessionTransition(POS_SESSION_METHODS.SUSPEND)}>{t('suspendSession')}</button>}
              {session.status === 'SUSPENDED' && <button type="button" className={button}
                disabled={busy} onClick={() => sessionTransition(POS_SESSION_METHODS.RESUME)}>{t('resumeSession')}</button>}
            </div>}
          </div>}
        </>}
      </section>
      {session && can(P.CASH_VIEW) && <section className={card}>
        <h2 className="font-semibold">{t('cash')}</h2>
        {cash && <p className="text-lg font-semibold" dir="ltr">{t('cashBalance')}: {cash.expectedCashMinor} {cash.currencyCode}</p>}
        {cashMovements.map(movement => <div key={movement.id}
          className="flex justify-between gap-2 border-b border-line py-1 text-xs">
          <span>{movement.type} · {movement.status}</span>
          <span dir="ltr">{movement.direction} {movement.amountMinor} {movement.currencyCode}</span>
        </div>)}
        {can(P.CASH_MANAGE) && session.status === 'OPEN' && <form className="grid gap-3 sm:grid-cols-2"
          onSubmit={event => {event.preventDefault(); manualCash()}}>
          <label className="text-sm">{t('cashType')}<select className={control}
            value={cashType} onChange={event => setCashType(event.target.value as PosManualCashType)}>
            {POS_MANUAL_CASH_TYPES.map(type => <option key={type} value={type}>{type}</option>)}</select></label>
          {field(t('cashAmount'), cashAmount, setCashAmount)}
          {field(t('reference'), cashReference, setCashReference)}
          <button className={button} type="submit" disabled={busy}>{t('postCash')}</button>
        </form>}
        <p className="text-xs text-content-secondary">{t('cashGate')}</p>
      </section>}
      {session && can(P.CASH_VIEW) && <section className={card}>
        <h2 className="font-semibold">{t('closePreview')}</h2>
        <button type="button" className={button} disabled={busy} onClick={closePreview}>{t('closePreview')}</button>
        {closing && <>
          <p dir="ltr">{closing.sessionStatus} · {closing.ledger.expectedCashMinor} {closing.ledger.currencyCode}</p>
          {closing.blockers.length > 0 && <div role="status" className="break-all text-sm text-content-secondary">
            {closing.blockers.join(' · ')}</div>}
          {can(P.CASH_CLOSE) && closing.canCount && <form onSubmit={event => {event.preventDefault(); countCash()}}>
            {field(t('countedCash'), counted, setCounted)}
            <button className={button} type="submit" disabled={busy}>{t('countCash')}</button></form>}
          {can(P.CASH_CLOSE) && closing.canFinalize && <button type="button" className={button}
            disabled={busy} onClick={finalizeClose}>{t('finalize')}</button>}
        </>}
        <p className="text-xs text-content-secondary">{t('closeGate')}</p>
      </section>}
      {session && can(P.SALES_VIEW) && <section className={`${card} xl:col-span-2`}>
        <h2 className="font-semibold">{t('checkout')}</h2>
        <p className="text-sm text-content-secondary">{t('blocked')}</p>
        <form className="grid gap-3 sm:grid-cols-3" onSubmit={event => {event.preventDefault(); void checkoutPreview()}}>
          <SalesCustomerPicker requiresSensitiveView access={customerAccess} value={customerId} disabled={busy}
            onValidated={setValidatedCustomerId} onChange={(id) => {
              setCustomerId(id); setValidatedCustomerId(''); setCheckout(null)
            }}/>
          {field(t('product'), productId, setProductId)}
          {field(t('variant'), variantId, setVariantId)}
          {field(t('unit'), unitId, setUnitId)}
          {field(t('quantity'), quantity, setQuantity)}
          {field(t('quantityScale'), quantityScale, setQuantityScale)}
          {field(t('baseScale'), baseScale, setBaseScale)}
          {field(t('conversionNumerator'), numerator, setNumerator)}
          {field(t('conversionDenominator'), denominator, setDenominator)}
          <button className={button} type="submit" disabled={busy || !customerReady}>{t('preview')}</button>
        </form>
        {checkout && <div className="rounded-xl border border-line p-3">
          <p>{t('gross')}: {checkout.grossAmountMinor} {checkout.currencyCode}</p>
          <p className="text-xs">{checkout.blockers.join(' · ')}</p>
        </div>}
        <p className="text-xs text-content-secondary">{t('draftGate')}</p>
      </section>}
    </div>
  </div>
}
export default function PosWorkspace(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  const [branchId, setBranchId] = useState<string | null>(null)
  const {t} = useTranslation('pos')
  useEffect(() => {ensurePosTranslations(); setReady(true)}, [])
  if (!ready) return null
  return <WorkspaceLayout>{({auth, workspace}) => {
    const branches = workspace.branches.filter(branch => allowed(workspace, branch, P.TERMINALS_VIEW))
    const branch = branches.find(item => item.id === branchId) ??
      branches.find(item => item.id === workspace.activeBranchId) ?? branches[0] ?? null
    return <main className="mx-auto max-w-[1700px] space-y-5 pb-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="text-2xl font-bold">{t('title')}</h1>
          <p className="text-content-secondary">{t('subtitle')}</p></div>
        {branch && <label className="text-sm">{t('branch')}<select className={control}
          value={branch.id} onChange={event => setBranchId(event.target.value)}>
          {branches.map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
        </select></label>}
      </header>
      {!branch ? <p role="alert">{t('permission')}</p> :
        <BranchPos key={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}:${branch.legalEntityId}:${branch.id}`}
          branch={branch} context={workspace}/>}
    </main>
  }}</WorkspaceLayout>
}
