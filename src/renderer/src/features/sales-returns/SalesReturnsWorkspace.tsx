// src/renderer/src/features/sales-returns/SalesReturnsWorkspace.tsx
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceBranch, WorkspaceContextResult } from '../../../../shared/contracts/workspace'
import { SALES_RETURN_METHODS } from '../../../../shared/contracts/sales/sales-returns/sales-returns'
import type { SalesReturnDraftRecord, SalesReturnDraftListResult } from '../../../../shared/contracts/sales/sales-returns/sales-returns'
import { SALES_RETURN_INSPECTION_METHODS } from '../../../../shared/contracts/sales/sales-returns/sales-return-inspection'
import type { SalesReturnInspectionResult, SalesReturnStockPreviewResult,
  SalesReturnInspectionLineInput } from '../../../../shared/contracts/sales/sales-returns/sales-return-inspection'
import { SALES_RETURN_READINESS_METHODS } from '../../../../shared/contracts/sales/sales-returns/sales-return-readiness'
import type { SalesReturnReadinessResult } from '../../../../shared/contracts/sales/sales-returns/sales-return-readiness'
import SalesReturnCreateForm from './SalesReturnCreateForm'
import { isMatchingReturnCreditPreview } from '../../../../shared/contracts/sales/sales-returns/sales-return-credit'
import type { SalesReturnCreditPreview } from '../../../../shared/contracts/sales/sales-returns/sales-return-credit'
import { SALES_RETURN_POSTING_METHODS, isMatchingSalesReturnPostingResult } from '../../../../shared/contracts/sales/sales-returns/sales-return-posting'
import type { SalesReturnPostingRequest, SalesReturnPostingResult } from '../../../../shared/contracts/sales/sales-returns/sales-return-posting'
import { formatSalesScaled } from '../sales/hooks/useSalesOrderResources'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
import { SALES_RETURN_UI_PERMISSIONS as P } from './navigation'
import { ensureSalesReturnTranslations } from './routes'

const card = 'rounded-2xl border border-line bg-surface p-4 space-y-3'
const control = 'mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm'
const button = 'rounded-xl border border-line px-3 py-2 text-sm hover:bg-surface-secondary disabled:opacity-50'
const invoke = <T,>(method: string, request: unknown): Promise<T> => window.api.rpc.invoke<T>(method, request)
const message = (e: unknown): string => {
  const code = e && typeof e === 'object' && 'code' in e ? e.code : null
  const raw = e instanceof Error ? e.message : ''
  return typeof code === 'string' && /^[A-Z_]{3,80}$/.test(code) ? code : /^[A-Z_]{3,80}$/.test(raw) ? raw : raw.match(/\[([A-Z_]{3,80})\]/)?.[1] ?? 'INTERNAL_ERROR'
}
type Condition = SalesReturnInspectionLineInput['condition']
function permitted(context: WorkspaceContextResult, branch: WorkspaceBranch, code: string): boolean {
  return context.permissions.some(item => item.code === code && (
    item.scope === 'TENANT' ||
    (item.scope === 'LEGAL_ENTITY' && item.legalEntityId === branch.legalEntityId) ||
    (item.scope === 'BRANCH' && item.legalEntityId === branch.legalEntityId && item.branchId === branch.id)))
}
function ReturnBranch({branch, context}: {branch: WorkspaceBranch;
  context: WorkspaceContextResult}): React.JSX.Element {
  const {t, i18n} = useTranslation('salesReturns')
  const tr = (fa: string, ps: string, en: string) => i18n.language.startsWith('ps') ? ps : i18n.language.startsWith('fa') ? fa : en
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
  const [credit, setCredit] = useState<SalesReturnCreditPreview | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [retry, setRetry] = useState<SalesReturnPostingRequest | null>(null)
  const [posted, setPosted] = useState<SalesReturnPostingResult | null>(null)
  const postingLock = useRef(false)
  const canPost = access && [P.MANAGE, P.STOCK, 'sales-returns.approval.manage', 'inventory.movements.post', 'sales.invoices.post', 'payments.receipts.manage', 'payments.allocations.manage', 'payments.lifecycle.manage', 'accounting.posting.manage', 'accounting.journals.manage'].every(can)
  const [copyStatus, setCopyStatus] = useState('')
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
    setDetail(null); setStock(null); setReadiness(null); setCredit(null); setConditions({}); setConfirmed(false)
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
    try {await task(); setStock(null); setReadiness(null); setCredit(null); refresh()}
    catch (e: unknown) {setError(message(e))}
    finally {setBusy(false)}
  }
  const inspect = () => {
    if (!detail || detail.status !== 'DRAFT' || retry || !can(P.MANAGE) ||
      detail.lines.some(line => line.inspected || !conditions[line.id]) || !window.confirm(t('confirm'))) return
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
  async function previewCredit(): Promise<void> {
    if (!detail || detail.status !== 'DRAFT' || busy || retry || !canPost) return
    const q = {...scope, salesReturnId: detail.id}
    setBusy(true); setError(null); setCredit(null); setConfirmed(false)
    try {
      const response: unknown = await invoke(SALES_RETURN_POSTING_METHODS.PREVIEW, q)
      if (!isMatchingReturnCreditPreview(response,q) || response.version !== detail.version)
        throw new Error('INVALID_RESPONSE')
      setCredit(response)
    } catch (e: unknown) {setError(message(e))} finally {setBusy(false)}
  }
  async function postReturn(): Promise<void> {
    if (!canPost || busy || postingLock.current) return
    const q: SalesReturnPostingRequest | null = retry ?? (detail && credit?.canPost && credit.fingerprint && confirmed && detail.id === credit.salesReturnId && detail.version === credit.version ? {...scope,salesReturnId:detail.id,version:credit.version,fingerprint:credit.fingerprint,confirmed:true} : null)
    if (!q) return
    postingLock.current = true; setBusy(true); setError(null); setRetry(q); setConfirmed(false)
    try {
      const response: unknown = await invoke(SALES_RETURN_POSTING_METHODS.POST,q)
      if (!isMatchingSalesReturnPostingResult(response,q) || response.version !== q.version+1) throw new Error('INVALID_RESPONSE')
      setPosted(response); setRetry(null); setCredit(null); setStock(null); setReadiness(null); refresh()
    } catch (e: unknown) {setError(message(e))}
    finally {postingLock.current=false;setBusy(false)}
  }
  return <div className="mx-auto max-w-[1600px] space-y-5 pb-12">
    {!access ? <p role="alert">{t('permission')}</p> : <>
      {error && <div role="alert" className="text-red-600"><p dir="ltr" className="break-all">{error}</p>
        <button className={button} type="button" onClick={() => void navigator.clipboard.writeText(error).then(() => setCopyStatus(tr('کپی شد','کاپي شوه','Copied'))).catch(() => setCopyStatus(tr('کپی ناموفق بود','کاپي ناکامه شوه','Copy failed')))}>{tr('کپی خطا','تېروتنه کاپي کړئ','Copy error')}</button>
        <span role="status">{copyStatus}</span></div>}
      {busy && <p role="status">{t('busy')}</p>}
      {posted && <div role="status" className={card}><p>{tr('برگشت موجودی و اعتبار مالی ثبت شد؛ پول نقد مسترد نشده است.','موجودي او اعتبار ثبت شول؛ نغدې پیسې نه دي بېرته ورکړل شوې.','Stock return and credit posted; no cash refunded.')}</p><bdi>{posted.journalCode}</bdi></div>}
      {retry && <div role="alert" className={card}><p>{tr('نتیجه ثبت نامشخص است. فقط همان درخواست را دوباره بررسی کنید؛ سند جدید نسازید.','د ثبت پایله نامعلومه ده؛ هماغه غوښتنه بیا وازمویئ.','Posting outcome unconfirmed. Retry only the same request; do not create another return.')}</p><button type="button" className={button} disabled={busy||!canPost} onClick={()=>void postReturn()}>{tr('تکرار همان درخواست','هماغه غوښتنه بیا','Retry same request')}</button></div>}
      <div className="grid gap-5 xl:grid-cols-2">
        <section className={card}>
          <header className="flex justify-between"><h2 className="font-semibold">{t('list')}</h2>
            <button className={button} type="button" onClick={refresh}>{t('reload')}</button></header>
          {!items.length && <p>{t('empty')}</p>}
          {items.map(item => <button key={item.id} type="button" className={`block w-full text-start ${button}`}
            aria-pressed={selectedId === item.id} disabled={busy||!!retry} onClick={() => {setSelectedId(item.id);setPosted(null)}}>
            <strong>{item.returnCode}</strong> · {item.status}
            <span className="block text-xs" dir="ltr">{item.totalAmountMinor} {item.currencyCode} · {tr('واحد خرد','کوچنی واحد','minor units')}</span>
          </button>)}
          <div className="flex items-center justify-between gap-2">
            <button className={button} type="button" disabled={page <= 1}
              onClick={() => setPage(n => Math.max(1, n - 1))}>{t('previous')}</button>
            {t('page')} {page} / {Math.max(1, Math.ceil(total / 20))}
            <button className={button} type="button" disabled={page * 20 >= total}
              onClick={() => setPage(n => n + 1)}>{t('next')}</button>
          </div>
        </section>
        {can(P.MANAGE) && <fieldset disabled={busy||!!retry}><p className="text-sm text-content-secondary">{tr('فعلاً فقط یک برگشت فعال (کامل یا جزئی) برای هر فاکتور قابل ثبت است.','اوس مهال د هر بل لپاره یوازې یو فعال بېرته ستنول ثبتېدای شي.','Currently only one active return (full or partial) is supported per invoice.')}</p><SalesReturnCreateForm scope={scope} onCreated={created => {
          setSelectedId(created.id); setPage(1); setCredit(null); setPosted(null); refresh()
        }}/></fieldset> }
        {detail && <section className={`${card} xl:col-span-2`}>
          <h2 className="font-semibold">{detail.returnCode} · {detail.status} · v{detail.version}</h2>
          <p>{detail.customerName}</p>
          <p>{t('amount')}: {detail.totalAmountMinor} {detail.currencyCode} · {tr('واحد خرد','کوچنی واحد','minor units')}</p>
          <div className="grid gap-3 md:grid-cols-2">
            {detail.lines.map(line => <div key={line.id} className="space-y-2 rounded-xl border border-line p-3">
              <p className="font-medium">{line.productName}</p>
              <p>{t('quantity')}: {formatSalesScaled(line.returnedQuantityScaled,line.quantityScale)} {line.unitName}</p>
              <p>{line.inspected ? tr('بازرسی شده','کتل شوی','Inspected') : tr('در انتظار بازرسی','کتنې ته په تمه','Awaiting inspection')}</p>
              <p>{t('amount')}: {line.lineTotalMinor} {line.currencyCode}</p>
              {detail.status === 'DRAFT' && !line.inspected && can(P.MANAGE) && <label className="block text-sm">{t('condition')}
                <select className={control} disabled={busy||!!retry} value={conditions[line.id] ?? ''}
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
            {detail.status === 'DRAFT' && !detail.lines.some(line=>line.inspected) && can(P.MANAGE) && <button className={button} type="button" disabled={busy || !!retry || detail.lines.some(line => line.inspected || !conditions[line.id])}
              onClick={inspect}>{t('inspect')}</button>}
            {detail.status === 'DRAFT' && can(P.STOCK) && can(P.INVENTORY_MOVEMENTS_VIEW) && <button className={button}
              type="button" disabled={busy} onClick={() => void previewStock()}>{t('stockPreview')}</button>}
            {detail.status === 'DRAFT' && canPost && <button className={button}
              type="button" disabled={busy||!!retry} onClick={() => void previewCredit()}>{tr('پیش‌نمایش اعتبار برگشت','د بېرته ستنولو اعتبار مخکتنه','Preview return credit')}</button>}
            {detail.status === 'DRAFT' && can(P.REFUND) && can(P.INVENTORY_MOVEMENTS_VIEW) && <button className={button}
              type="button" disabled={busy} onClick={() => void inspectRefund()}>{t('refundReadiness')}</button>}
          </div>
          {credit && credit.salesReturnId === detail.id && credit.version === detail.version && <div role="status" className="rounded-xl border border-line p-3 space-y-2">
            <h3 className="font-semibold">{tr('پیش‌نمایش — ثبت مالی انجام نشده است','مخکتنه — مالي ثبت نه دی شوی','Preview — no financial posting')}</h3>
            {([[tr('ارزش برگشت','د بېرته ستنولو ارزښت','Return value'),credit.creditMinor], [tr('بهای تمام‌شده','لګښت','Cost'),credit.costMinor], [tr('بدهی پس از برگشت','پاتې پور','Outstanding after return'),credit.outstandingAfterMinor], [tr('اعتبار مشتری','د پېرودونکي اعتبار','Customer credit'),credit.customerCreditAfterMinor]] as const).map(([label,value]) => <p key={label}>{label}: <bdi>{formatSalesScaled(value,credit.minorUnits)} {credit.currencyCode}</bdi></p>)}
            <p dir="ltr" className="break-all text-sm">{credit.blockers.join(' · ')}</p>
            {credit.canPost && !retry && <><label className="flex gap-2"><input type="checkbox" disabled={busy} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{tr('بازگشت واقعی اجناس سالم و ثبت اعتبار مشتری (بدون استرداد نقدی) را تأیید می‌کنم.','د سالمو توکو حقیقي بېرته ستنول او د پېرودونکي اعتبار تاییدوم؛ نغدې پیسې نه ورکول کېږي.','I confirm actual return of good stock and customer credit, without cash refund.')}</label><button type="button" className={button} disabled={busy||!confirmed||!canPost} onClick={()=>void postReturn()}>{tr('ثبت نهایی برگشت','بېرته ستنول ثبت کړئ','Post return and credit')}</button></> }
          </div>}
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
          <p className="text-xs text-content-secondary">{tr('استرداد نقدی هنوز فعال نیست.','نغدي بېرته ورکړه لا فعاله نه ده.','Cash refunds are not enabled.')}</p>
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
