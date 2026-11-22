// src\renderer\src\features\sales-returns\SalesReturnsWorkspace.tsx
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceBranch, WorkspaceContextResult } from '../../../../shared/contracts/workspace'
import { SALES_RETURN_METHODS, SALES_RETURN_REASONS } from '../../../../shared/contracts/sales/sales-returns/sales-returns'
import type { SalesReturnDraftRecord, SalesReturnDraftListResult, SalesReturnReasonCode,
  SalesReturnLineDraftInput } from '../../../../shared/contracts/sales/sales-returns/sales-returns'
import { SALES_RETURN_INSPECTION_METHODS } from '../../../../shared/contracts/sales/sales-returns/sales-return-inspection'
import type { SalesReturnInspectionResult, SalesReturnStockPreviewResult,
  SalesReturnInspectionLineInput } from '../../../../shared/contracts/sales/sales-returns/sales-return-inspection'
import { SALES_RETURN_READINESS_METHODS } from '../../../../shared/contracts/sales/sales-returns/sales-return-readiness'
import type { SalesReturnReadinessResult } from '../../../../shared/contracts/sales/sales-returns/sales-return-readiness'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
import { SALES_RETURN_UI_PERMISSIONS as P } from './navigation'
import { ensureSalesReturnTranslations } from './routes'

const card = 'rounded-2xl border border-line bg-surface p-4 space-y-3'
const control = 'mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm'
const button = 'rounded-xl border border-line px-3 py-2 text-sm hover:bg-surface-secondary disabled:opacity-50'
const invoke = <T,>(method: string, request: unknown): Promise<T> => window.api.rpc.invoke<T>(method, request)
const idempotency = (): string => crypto.randomUUID().replace(/-/g, '')
const message = (e: unknown): string => e instanceof Error ? e.message : 'INVALID_RESPONSE'
type Condition = SalesReturnInspectionLineInput['condition']
function permitted(context: WorkspaceContextResult, branch: WorkspaceBranch, code: string): boolean {
  return context.permissions.some(item => item.code === code && (
    item.scope === 'TENANT' ||
    (item.scope === 'LEGAL_ENTITY' && item.legalEntityId === branch.legalEntityId) ||
    (item.scope === 'BRANCH' && item.legalEntityId === branch.legalEntityId && item.branchId === branch.id)))
}
function Field({label, value, onChange}: {label: string; value: string;
  onChange: (value: string) => void}): React.JSX.Element {
  return <label className="block text-sm">{label}<input className={control} value={value}
    onChange={event => onChange(event.target.value)}/></label>
}
function ReturnBranch({branch, context}: {branch: WorkspaceBranch;
  context: WorkspaceContextResult}): React.JSX.Element {
  const {t} = useTranslation('salesReturns')
  const scope = {legalEntityId: branch.legalEntityId, branchId: branch.id}
  const can = (code: string) => permitted(context, branch, code)
  const access = can(P.VIEW) && can(P.SALES_INVOICE_VIEW) && can(P.PARTIES_VIEW) && can(P.PARTIES_SENSITIVE)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [revision, setRevision] = useState(0)
  const [items, setItems] = useState<SalesReturnDraftListResult['items']>([])
  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState<SalesReturnDraftRecord | null>(null)
  const [stock, setStock] = useState<SalesReturnStockPreviewResult | null>(null)
  const [readiness, setReadiness] = useState<SalesReturnReadinessResult | null>(null)
  const [conditions, setConditions] = useState<Record<string, Condition>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [invoiceId, setInvoiceId] = useState('')
  const [returnCode, setReturnCode] = useState('')
  const [reason, setReason] = useState<SalesReturnReasonCode>('CUSTOMER_DISSATISFACTION')
  const [draftLines, setDraftLines] = useState<SalesReturnLineDraftInput[]>([
    {originalSalesInvoiceLineId: '', returnedQuantityScaled: '1000'}
  ])
  const refresh = () => setRevision(value => value + 1)
  useEffect(() => {
    setItems([]); setTotal(0)
    if (!access) return
    let active = true
    void invoke<SalesReturnDraftListResult>(SALES_RETURN_METHODS.LIST,
      {...scope, page, pageSize: 20}).then(result => {
      if (!active) return
      if (result.items.some(item => item.legalEntityId !== scope.legalEntityId ||
        item.branchId !== scope.branchId)) throw new Error('INVALID_SCOPE')
      setItems(result.items); setTotal(result.total)
    }).catch((e: unknown) => {if (active) setError(message(e))})
    return () => {active = false}
  }, [branch.id, branch.legalEntityId, page, revision, access])
  useEffect(() => {
    setDetail(null); setStock(null); setReadiness(null); setConditions({})
    if (!access || !selectedId) return
    let active = true
    void invoke<SalesReturnDraftRecord | null>(SALES_RETURN_METHODS.GET,
      {...scope, salesReturnId: selectedId}).then(result => {
      if (!active) return
      if (result && (result.id !== selectedId || result.branchId !== scope.branchId ||
        result.legalEntityId !== scope.legalEntityId)) throw new Error('INVALID_SCOPE')
      setDetail(result)
    }).catch((e: unknown) => {if (active) setError(message(e))})
    return () => {active = false}
  }, [branch.id, branch.legalEntityId, selectedId, revision, access])
  async function execute(task: () => Promise<unknown>): Promise<void> {
    if (busy || !access) return
    setBusy(true); setError(null)
    try {await task(); setStock(null); setReadiness(null); refresh()}
    catch (e: unknown) {setError(message(e))}
    finally {setBusy(false)}
  }
  const create = () => {
    if (!can(P.MANAGE)) return
    void execute(async () => {
      const created = await invoke<SalesReturnDraftRecord>(SALES_RETURN_METHODS.CREATE,
        {...scope, originalSalesInvoiceId: invoiceId, returnCode, reason,
        idempotencyKey: idempotency(), lines: draftLines})
      if (created.branchId !== scope.branchId || created.legalEntityId !== scope.legalEntityId ||
        created.originalSalesInvoiceId !== invoiceId || created.status !== 'DRAFT')
        throw new Error('INVALID_RESPONSE')
      setPage(1); setSelectedId(created.id)
    })
  }
  const inspect = () => {
    if (!detail || !can(P.MANAGE) ||
      detail.lines.some(line => !conditions[line.id]) || !window.confirm(t('confirm'))) return
    const lines: SalesReturnInspectionLineInput[] = detail.lines.map(line => {
      const condition = conditions[line.id] as Condition
      return {salesReturnLineId: line.id, condition,
        disposition: condition === 'GOOD' ? 'RESTOCK' : 'QUARANTINE',
        inspectionReference: `INSPECT-${line.id}`}
    })
    void execute(async () => {
      const result = await invoke<SalesReturnInspectionResult>(SALES_RETURN_INSPECTION_METHODS.INSPECT,
        {...scope, salesReturnId: detail.id, expectedVersion: detail.version, lines})
      if (result.salesReturnId !== detail.id || result.version !== detail.version + 1 ||
        result.stockPosted) throw new Error('INVALID_RESPONSE')
    })
  }
  async function previewStock(): Promise<void> {
    if (!detail || !can(P.STOCK) || !can(P.INVENTORY_MOVEMENTS_VIEW) || busy) return
    setBusy(true); setError(null); setStock(null)
    try {
      const result = await invoke<SalesReturnStockPreviewResult>(SALES_RETURN_INSPECTION_METHODS.STOCK_PREVIEW,
        {...scope, salesReturnId: detail.id, expectedVersion: detail.version})
      if (result.salesReturnId !== detail.id || result.canPostNow || !result.isPreviewOnly)
        throw new Error('INVALID_RESPONSE')
      setStock(result)
    } catch (e: unknown) {setError(message(e))}
    finally {setBusy(false)}
  }
  async function inspectRefund(): Promise<void> {
    if (!detail || !can(P.REFUND) || !can(P.INVENTORY_MOVEMENTS_VIEW) || busy) return
    setBusy(true); setError(null); setReadiness(null)
    try {
      const result = await invoke<SalesReturnReadinessResult>(SALES_RETURN_READINESS_METHODS.INSPECT,
        {...scope, salesReturnId: detail.id})
      if (result.salesReturnId !== detail.id || result.canRefundNow ||
        result.actualRefundPostingEnabled || result.financialPostingPerformed)
        throw new Error('INVALID_RESPONSE')
      setReadiness(result)
    } catch (e: unknown) {setError(message(e))}
    finally {setBusy(false)}
  }
  return <div className="mx-auto max-w-[1600px] space-y-5 pb-12">
    {!access ? <p role="alert">{t('permission')}</p> : <>
      {error && <p role="alert" dir="ltr" className="break-all text-red-600">{error}</p>}
      {busy && <p role="status">{t('busy')}</p>}
      <div className="grid gap-5 xl:grid-cols-2">
        <section className={card}>
          <header className="flex justify-between"><h2 className="font-semibold">{t('list')}</h2>
            <button className={button} type="button" onClick={refresh}>{t('reload')}</button></header>
          {!items.length && <p>{t('empty')}</p>}
          {items.map(item => <button key={item.id} type="button" className={`block w-full text-start ${button}`}
            aria-pressed={selectedId === item.id} onClick={() => setSelectedId(item.id)}>
            <strong>{item.returnCode}</strong> · {item.status}
            <span className="block text-xs" dir="ltr">{item.totalAmountMinor} {item.currencyCode}</span>
          </button>)}
          <div className="flex items-center justify-between gap-2">
            <button className={button} type="button" disabled={page <= 1}
              onClick={() => setPage(n => Math.max(1, n - 1))}>{t('previous')}</button>
            {t('page')} {page} / {Math.max(1, Math.ceil(total / 20))}
            <button className={button} type="button" disabled={page * 20 >= total}
              onClick={() => setPage(n => n + 1)}>{t('next')}</button>
          </div>
        </section>
        {can(P.MANAGE) && <section className={card}>
          <h2 className="font-semibold">{t('new')}</h2>
          <form className="space-y-3" onSubmit={event => {event.preventDefault(); create()}}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('invoice')} value={invoiceId} onChange={setInvoiceId}/>
              <Field label={t('code')} value={returnCode} onChange={setReturnCode}/>
            </div>
            <label className="block text-sm">{t('reason')}<select className={control}
              value={reason} onChange={event => setReason(event.target.value as SalesReturnReasonCode)}>
              {SALES_RETURN_REASONS.map(value => <option key={value} value={value}>{value}</option>)}
            </select></label>
            {draftLines.map((line, index) => <div key={index} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-2">
              <Field label={t('lineId')} value={line.originalSalesInvoiceLineId}
                onChange={value => setDraftLines(prev => prev.map((item, i) => i === index ?
                  {...item, originalSalesInvoiceLineId: value} : item))}/>
              <Field label={t('quantity')} value={line.returnedQuantityScaled}
                onChange={value => setDraftLines(prev => prev.map((item, i) => i === index ?
                  {...item, returnedQuantityScaled: value} : item))}/>
              {draftLines.length > 1 && <button type="button" className={button}
                onClick={() => setDraftLines(prev => prev.filter((_, i) => i !== index))}>−</button>}
            </div>)}
            <div className="flex gap-2">
              <button className={button} type="button" disabled={draftLines.length >= 100}
                onClick={() => setDraftLines(prev => [...prev,
                  {originalSalesInvoiceLineId: '', returnedQuantityScaled: '1000'}])}>+</button>
              <button className={button} type="submit" disabled={busy}>{t('create')}</button>
            </div>
          </form>
          <p className="text-xs text-content-secondary">{t('pending')}</p>
        </section>}
        {detail && <section className={`${card} xl:col-span-2`}>
          <h2 className="font-semibold">{detail.returnCode} · {detail.status} · v{detail.version}</h2>
          <p className="break-all text-xs" dir="ltr">{detail.originalSalesInvoiceId}</p>
          <p>{t('amount')}: {detail.totalAmountMinor} {detail.currencyCode}</p>
          <div className="grid gap-3 md:grid-cols-2">
            {detail.lines.map(line => <div key={line.id} className="space-y-2 rounded-xl border border-line p-3">
              <p className="break-all text-xs" dir="ltr">{line.id}</p>
              <p>{t('quantity')}: {line.returnedQuantityScaled}</p>
              <p>{t('amount')}: {line.lineTotalMinor} {line.currencyCode}</p>
              {can(P.MANAGE) && <label className="block text-sm">{t('condition')}
                <select className={control} value={conditions[line.id] ?? ''}
                  onChange={event => setConditions(prev => ({...prev,
                    [line.id]: event.target.value as Condition}))}>
                  <option value="">{t('condition')}</option>
                  <option value="GOOD">{t('good')}</option>
                  <option value="OPENED">{t('opened')}</option>
                  <option value="DAMAGED">{t('damaged')}</option>
                  <option value="DEFECTIVE">{t('defective')}</option>
                  <option value="EXPIRED">{t('expired')}</option>
                </select></label>}
            </div>)}
          </div>
          <div className="flex flex-wrap gap-2">
            {can(P.MANAGE) && <button className={button} type="button" disabled={busy || detail.lines.some(line => !conditions[line.id])}
              onClick={inspect}>{t('inspect')}</button>}
            {can(P.STOCK) && can(P.INVENTORY_MOVEMENTS_VIEW) && <button className={button}
              type="button" disabled={busy} onClick={() => void previewStock()}>{t('stockPreview')}</button>}
            {can(P.REFUND) && can(P.INVENTORY_MOVEMENTS_VIEW) && <button className={button}
              type="button" disabled={busy} onClick={() => void inspectRefund()}>{t('refundReadiness')}</button>}
          </div>
          {stock && <div role="status" className="rounded-xl border border-line p-3">
            <h3 className="font-semibold">{t('stockPreview')}</h3>
            <p>{t('count')}: {stock.postedLineCount} / {stock.expectedLineCount}</p>
            <p className="break-all text-sm">{stock.blockers.join(' · ')}</p>
            <p className="text-xs">{t('noStock')}</p>
          </div>}
          {readiness && <div role="status" className="rounded-xl border border-line p-3">
            <h3 className="font-semibold">{t('refundReadiness')}</h3>
            <p>{t('receipts')}: {readiness.availableOriginalReceiptMinor} {readiness.currencyCode}</p>
            <p>{t('refund')}: {readiness.postedRefundMinor} {readiness.currencyCode}</p>
            <p className="break-all text-sm">{readiness.blockers.join(' · ')}</p>
            <p className="text-xs">{t('noRefund')}</p>
          </div>}
          <p className="text-xs text-content-secondary">{t('pending')}</p>
        </section>}
      </div>
    </>}
  </div>
}
export default function SalesReturnsWorkspace(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  const [branchId, setBranchId] = useState<string | null>(null)
  const {t} = useTranslation('salesReturns')
  useEffect(() => {ensureSalesReturnTranslations(); setReady(true)}, [])
  if (!ready) return null
  return <WorkspaceLayout>{({auth, workspace}) => {
    const branches = workspace.branches.filter(branch => permitted(workspace, branch, P.VIEW))
    const branch = branches.find(value => value.id === branchId) ??
      branches.find(value => value.id === workspace.activeBranchId) ?? branches[0] ?? null
    return <main className="mx-auto max-w-[1600px] space-y-5 pb-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="text-2xl font-bold">{t('title')}</h1>
          <p className="text-content-secondary">{t('subtitle')}</p></div>
        {branch && <label className="text-sm">{t('branch')}
          <select className={control} value={branch.id} onChange={event => setBranchId(event.target.value)}>
            {branches.map(value => <option key={value.id} value={value.id}>{value.code} · {value.name}</option>)}
          </select></label>}
      </header>
      {!branch ? <p role="alert">{t('permission')}</p> :
        <ReturnBranch key={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}:${branch.legalEntityId}:${branch.id}`}
          branch={branch} context={workspace}/>}
    </main>
  }}</WorkspaceLayout>
}
