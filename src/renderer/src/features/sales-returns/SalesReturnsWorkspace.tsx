import { formatDisplayScaled, formatDocumentMoney, useDocumentCurrencyScales } from '../../lib/number-format'
import { UiTable, UiTableHead, UiTh, UiTd, UiCellText } from '../../components/ui/UiTable'
// src/renderer/src/features/sales-returns/SalesReturnsWorkspace.tsx
import PrintButton from "../printing/components/PrintButton"
import PartyEvidencePicker from "../parties/components/PartyEvidencePicker"
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  WorkspaceBranch, WorkspaceContextResult
} from '../../../../shared/contracts/workspace'
import { SALES_RETURN_METHODS } from
  '../../../../shared/contracts/sales/sales-returns/sales-returns'
import type {
  SalesReturnDraftRecord, SalesReturnDraftListResult
} from '../../../../shared/contracts/sales/sales-returns/sales-returns'
import { SALES_RETURN_INSPECTION_METHODS } from
  '../../../../shared/contracts/sales/sales-returns/sales-return-inspection'
import type {
  SalesReturnInspectionResult, SalesReturnStockPreviewResult,
  SalesReturnInspectionLineInput
} from '../../../../shared/contracts/sales/sales-returns/sales-return-inspection'
import { SALES_RETURN_READINESS_METHODS } from
  '../../../../shared/contracts/sales/sales-returns/sales-return-readiness'
import type { SalesReturnReadinessResult } from
  '../../../../shared/contracts/sales/sales-returns/sales-return-readiness'
import { isMatchingReturnCreditPreview } from
  '../../../../shared/contracts/sales/sales-returns/sales-return-credit'
import type { SalesReturnCreditPreview } from
  '../../../../shared/contracts/sales/sales-returns/sales-return-credit'
import {
  SALES_RETURN_POSTING_METHODS, isMatchingSalesReturnPostingResult
} from '../../../../shared/contracts/sales/sales-returns/sales-return-posting'
import type {
  SalesReturnPostingRequest, SalesReturnPostingResult
} from '../../../../shared/contracts/sales/sales-returns/sales-return-posting'
import SalesReturnCreateForm, { salesReturnErrorCode } from './SalesReturnCreateForm'
import ReturnTabs from '../returns/components/ReturnTabs'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
import { SALES_RETURN_UI_PERMISSIONS as P } from '../returns/permissions'
import { ensureSalesReturnTranslations } from './routes'

const card = 'mb-panel min-w-0 space-y-3 rounded-app-lg border border-line bg-surface p-3'
const button = 'min-h-10 rounded-app-md border border-line px-3 py-2 text-sm font-medium hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50'
const control = 'mt-1 min-h-10 w-full rounded-app-md border border-line bg-field px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const invoke = <T,>(method: string, request: unknown): Promise<T> =>
  window.api.rpc.invoke<T>(method, request)

type Condition = SalesReturnInspectionLineInput['condition']

function permitted(context: WorkspaceContextResult, branch: WorkspaceBranch,
  code: string): boolean {
  return context.permissions.some(item => item.code === code && (
    item.scope === 'TENANT' ||
    (item.scope === 'LEGAL_ENTITY' && item.legalEntityId === branch.legalEntityId) ||
    (item.scope === 'BRANCH' && item.legalEntityId === branch.legalEntityId &&
      item.branchId === branch.id)))
}

interface ReturnListState {
  readonly key: string
  readonly items: SalesReturnDraftListResult['items']
  readonly total: number
  readonly loading: boolean
  readonly error: string | null
}

interface ReturnDetailState {
  readonly key: string
  readonly record: SalesReturnDraftRecord | null
  readonly loading: boolean
  readonly error: string | null
}

function ReturnBranch({ branch, context,onLock, identityKey }: {
  readonly branch: WorkspaceBranch
  readonly context: WorkspaceContextResult
  readonly onLock:(locked:boolean)=>void
  readonly identityKey:string
}): React.JSX.Element {
  const { t,i18n } = useTranslation('salesReturns')
  const scope = { legalEntityId: branch.legalEntityId, branchId: branch.id }
  const can = (permission: string): boolean => permitted(context, branch, permission)
  const access = can(P.VIEW) && can(P.SALES_INVOICE_VIEW) &&
    can(P.PARTIES_VIEW) && can(P.PARTIES_SENSITIVE)
  const canPost = access && [
    P.MANAGE, P.STOCK, 'sales-returns.approval.manage',
    'inventory.movements.post', 'sales.invoices.post',
    'payments.receipts.manage', 'payments.allocations.manage',
    'payments.lifecycle.manage', 'accounting.posting.manage',
    'accounting.journals.manage'
  ].every(can)
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const [list, setList] = useState<ReturnListState>({
    key: '', items: [], total: 0, loading: false, error: null
  })
  const [detailState, setDetailState] = useState<ReturnDetailState>({
    key: '', record: null, loading: false, error: null
  })
  const [conditions, setConditions] = useState<Record<string, Condition>>({})
  const [stock, setStock] = useState<SalesReturnStockPreviewResult | null>(null)
  const [readiness, setReadiness] = useState<SalesReturnReadinessResult | null>(null)
  const [credit, setCredit] = useState<SalesReturnCreditPreview | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [retry, setRetry] = useState<SalesReturnPostingRequest | null>(null)
  const [posted, setPosted] = useState<SalesReturnPostingResult | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(()=>{onLock(busy||!!retry);return()=>onLock(false)},[busy,retry,onLock])
  const [error, setError] = useState<string | null>(null)
  const [mustRefresh, setMustRefresh] = useState(false)
  const inFlight = useRef(false)
  const mounted = useRef(true)
  const listKey = `${page}:${revision}`
  const detailKey = `${selectedId}:${revision}`
  const items = list.key === listKey ? list.items : []
  const total = list.key === listKey ? list.total : 0
  const listLoading = list.key !== listKey || list.loading
  const detail = detailState.key === detailKey ? detailState.record : null
  const scales=useDocumentCurrencyScales(identityKey,scope,access?[...items.map(item=>item.currencyCode),...(detail?[detail.currencyCode,...detail.lines.map(line=>line.currencyCode)]:[])]:[],revision)
  const money=(value:string,code:string)=>formatDocumentMoney(value,code,scales,t('minorUnits'))
  const detailLoading = selectedId !== '' &&
    (detailState.key !== detailKey || detailState.loading)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    if (!access) return
    let active = true
    const request = { ...scope, page, pageSize: 20 }
    setList(previous => previous.key === listKey ?
      { ...previous, loading: true, error: null } :
      { key: listKey, items: [], total: 0, loading: true, error: null })
    void invoke<SalesReturnDraftListResult>(SALES_RETURN_METHODS.LIST, request)
      .then(result => {
        if (!active) return
        if (!result || !Array.isArray(result.items) ||
          result.page !== page || result.pageSize !== 20 ||
          !Number.isSafeInteger(result.total) || result.total < 0 ||
          result.items.length > 20 || result.items.some(item =>
            !item || item.legalEntityId !== scope.legalEntityId ||
            item.branchId !== scope.branchId)) throw new Error('INVALID_RESPONSE')
        setList({ key: listKey, items: result.items, total: result.total,
          loading: false, error: null })
      }).catch((cause: unknown) => {
        if (active) setList({ key: listKey, items: [], total: 0,
          loading: false, error: salesReturnErrorCode(cause) })
      })
    return () => { active = false }
  }, [branch.id, branch.legalEntityId, access, page, revision, listKey])

  useEffect(() => {
    if (!access || !selectedId) return
    let active = true
    setDetailState({ key: detailKey, record: null, loading: true, error: null })
    setStock(null)
    setReadiness(null)
    setCredit(null)
    setConditions({})
    setConfirmed(false)
    const request = { ...scope, salesReturnId: selectedId }
    void invoke<SalesReturnDraftRecord>(SALES_RETURN_METHODS.GET, request)
      .then(result => {
        if (!active) return
        if (!result || result.id !== selectedId ||
          result.legalEntityId !== scope.legalEntityId ||
          result.branchId !== scope.branchId ||
          !Array.isArray(result.lines) || result.lines.length !== result.expectedLineCount)
          throw new Error('INVALID_RESPONSE')
        setDetailState({ key: detailKey, record: result, loading: false, error: null })
        setMustRefresh(false)
      }).catch((cause: unknown) => {
        if (active) setDetailState({ key: detailKey, record: null,
          loading: false, error: salesReturnErrorCode(cause) })
      })
    return () => { active = false }
  }, [branch.id, branch.legalEntityId, access, selectedId, revision, detailKey])

  const refresh = (): void => {
    if (inFlight.current) return
    setRevision(value => value + 1)
    setError(null)
  }

  function selectReturn(id: string): void {
    if (inFlight.current || retry) return
    setSelectedId(id)
    setPosted(null)
    setError(null)
    setMustRefresh(false)
  }

  async function read<T>(request: () => Promise<T>, apply: (result: T) => void): Promise<void> {
    if (inFlight.current || mustRefresh) return
    inFlight.current = true
    setBusy(true)
    setError(null)
    try {
      const result = await request()
      if (mounted.current) apply(result)
    } catch (cause: unknown) {
      if (mounted.current) setError(salesReturnErrorCode(cause))
    } finally {
      inFlight.current = false
      if (mounted.current) setBusy(false)
    }
  }

  function inspect(): void {
    if (!detail || detail.status !== 'DRAFT' || retry || mustRefresh ||
      !can(P.MANAGE) || detail.lines.some(line => line.inspected || !conditions[line.id]) ||
      !window.confirm(t('confirm'))) return
    const lines: SalesReturnInspectionLineInput[] = detail.lines.map(line => {
      const condition = conditions[line.id]
      return {
        salesReturnLineId: line.id, condition,
        disposition: condition === 'GOOD' ? 'RESTOCK' : 'QUARANTINE',
        inspectionReference: `INSPECT-${line.id}`
      }
    })
    void read(async () => {
      try {
        const result = await invoke<SalesReturnInspectionResult>(
          SALES_RETURN_INSPECTION_METHODS.INSPECT,
          { ...scope, salesReturnId: detail.id, expectedVersion: detail.version, lines })
        if (result.salesReturnId !== detail.id || result.version !== detail.version + 1 ||
          result.stockPosted || result.status !== 'DRAFT') throw new Error('INVALID_RESPONSE')
        return result
      } catch (cause: unknown) {
        if (mounted.current) setMustRefresh(true)
        throw cause
      }
    }, () => { setRevision(value => value + 1) })
  }

  function previewStock(): void {
    if (!detail || detail.status !== 'DRAFT' || retry ||
      !can(P.STOCK) || !can(P.INVENTORY_MOVEMENTS_VIEW)) return
    void read(() => invoke<SalesReturnStockPreviewResult>(
      SALES_RETURN_INSPECTION_METHODS.STOCK_PREVIEW,
      { ...scope, salesReturnId: detail.id, expectedVersion: detail.version }), result => {
      if (result.salesReturnId !== detail.id || result.version !== detail.version ||
        result.canPostNow || !result.isPreviewOnly) {
        setError('INVALID_RESPONSE')
        return
      }
      setStock(result)
    })
  }

  function inspectRefund(): void {
    if (!detail || retry || !can(P.REFUND) || !can(P.INVENTORY_MOVEMENTS_VIEW)) return
    void read(() => invoke<SalesReturnReadinessResult>(
      SALES_RETURN_READINESS_METHODS.INSPECT,
      { ...scope, salesReturnId: detail.id }), result => {
      if (result.salesReturnId !== detail.id || result.version !== detail.version ||
        result.canRefundNow || result.actualRefundPostingEnabled ||
        result.financialPostingPerformed) {
        setError('INVALID_RESPONSE')
        return
      }
      setReadiness(result)
    })
  }

  function previewCredit(): void {
    if (!detail || detail.status !== 'DRAFT' || !canPost || retry) return
    const request = { ...scope, salesReturnId: detail.id }
    setConfirmed(false)
    setCredit(null)
    void read(() => invoke<unknown>(SALES_RETURN_POSTING_METHODS.PREVIEW, request), response => {
      if (!isMatchingReturnCreditPreview(response, request) ||
        response.version !== detail.version) {
        setError('INVALID_RESPONSE')
        return
      }
      setCredit(response)
    })
  }

  async function postReturn(): Promise<void> {
    if (inFlight.current || !canPost) return
    const request: SalesReturnPostingRequest | null = retry ?? (
      detail && detail.status === 'DRAFT' && credit?.canPost && credit.fingerprint &&
      confirmed && detail.id === credit.salesReturnId && detail.version === credit.version ?
        { ...scope, salesReturnId: detail.id, version: credit.version,
          fingerprint: credit.fingerprint, confirmed: true } : null)
    if (!request) return
    inFlight.current = true
    setBusy(true)
    setError(null)
    setRetry(request)
    setConfirmed(false)
    try {
      const response: unknown = await invoke(SALES_RETURN_POSTING_METHODS.POST, request)
      if (!isMatchingSalesReturnPostingResult(response, request) ||
        response.version !== request.version + 1) throw new Error('INVALID_RESPONSE')
      if (!mounted.current) return
      setPosted(response)
      setRetry(null)
      setCredit(null)
      setStock(null)
      setReadiness(null)
      setRevision(value => value + 1)
    } catch (cause: unknown) {
      if (mounted.current) setError(salesReturnErrorCode(cause))
    } finally {
      inFlight.current = false
      if (mounted.current) setBusy(false)
    }
  }

  const blockerText = (value: string): string => t(`blockerMessages.${value}`, {
    defaultValue: t('unknownBlocker')
  })
  const blockers = (values: readonly string[]): React.JSX.Element =>
    values.length ? <ul className="list-disc space-y-1 ps-5 text-sm">
      {values.map((value, index) => <li key={`${value}:${index}`}>{blockerText(value)}</li>)}
    </ul> : <p className="text-sm text-content-secondary">{t('noBlockers')}</p>
  const errorMessage = (code: string): string => t(`errors.${code}`, {
    defaultValue: t('error')
  })

  return <div className="space-y-3 pb-5">
    {!access ? <p role="alert">{t('permission')}</p> : <>
      {error && <p role="alert" className="rounded-app-md border border-danger/40 p-3 text-sm text-danger">
        {errorMessage(error)}
      </p>}
      {mustRefresh && <div role="alert" className={card}>
        <p className="text-sm">{t('refreshRequired')}</p>
        <button type="button" className={button} disabled={busy} onClick={refresh}>
          {t('reloadDetail')}
        </button>
      </div>}
      {busy && <p role="status" aria-live="polite" className="text-sm">{t('busy')}</p>}
      {posted && <div role="status" className={card}>
        <p>{t('postedSuccess')}</p>
        <bdi dir="ltr" className="font-medium">{posted.journalCode}</bdi>
      </div>}
      {retry && <div role="alert" className={card}>
        <p className="text-sm">{t('postingPending')}</p>
        <button type="button" className={button} disabled={busy || !canPost}
          onClick={() => void postReturn()}>{t('retryPosting')}</button>
      </div>}
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <section className={card}>
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-2">
            <h2 className="font-semibold">{t('list')}</h2>
            <button type="button" className={button} disabled={busy}
              onClick={refresh}>{t('reload')}</button>
          </header>
          {listLoading ? <p role="status" className="text-sm">{t('busy')}</p> :
            list.error ? <p role="alert" className="text-sm text-danger">
              {errorMessage(list.error)}
            </p> : !items.length ? <p className="text-sm text-content-secondary">
              {t('empty')}
            </p> : <UiTable density="compact" label={t('list')}>
<UiTableHead><tr><UiTh>{t('list')}</UiTh><UiTh>{t('status')}</UiTh><UiTh align="end">{i18n.language.startsWith('en')?'Amount':i18n.language.startsWith('ps')?'مبلغ':'مبلغ'}</UiTh></tr></UiTableHead>
<tbody>{items.map(item=><tr key={item.id} data-selected={selectedId===item.id}><UiTd><button type="button" className="mb-pro-row-button" aria-pressed={selectedId===item.id} disabled={busy||!!retry} onClick={()=>selectReturn(item.id)}><bdi>{item.returnCode}</bdi></button></UiTd><UiTd>{item.status==='DRAFT'?t('statusDraft'):t('statusPosted')}</UiTd><UiTd numeric><bdi dir="ltr" className="mb-pro-number">{money(item.totalAmountMinor,item.currencyCode)}</bdi></UiTd></tr>)}</tbody></UiTable>}
          <div className="flex items-center justify-between gap-2 text-sm">
            <button type="button" className={button} disabled={busy || !!retry || page <= 1}
              onClick={() => { setSelectedId(''); setPage(value => Math.max(1, value - 1)) }}>
              {t('previous')}
            </button>
            <span>{t('page')} {page} / {Math.max(1, Math.ceil(total / 20))}</span>
            <button type="button" className={button}
              disabled={busy || !!retry || listLoading || page * 20 >= total}
              onClick={() => { setSelectedId(''); setPage(value => value + 1) }}>
              {t('next')}
            </button>
          </div>
        </section>
        {can(P.MANAGE) && <div className="space-y-2">
          <p className="text-xs text-content-secondary">{t('singleReturnRule')}</p>
          <fieldset disabled={busy || !!retry}>
            <SalesReturnCreateForm scope={scope} onCreated={created => {
              setPage(1)
              setSelectedId(created.id)
              setPosted(null)
              setCredit(null)
              setRevision(value => value + 1)
            }} />
          </fieldset>
        </div>}
        {selectedId && detailLoading && <p role="status" className={card}>
          {t('loadingDetail')}
        </p>}
        {selectedId && detailState.key === detailKey && detailState.error &&
          <p role="alert" className="text-sm text-danger">
            {errorMessage(detailState.error)}
          </p>}
        {detail && <section className={`${card} xl:col-span-2`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">{detail.returnCode}</h2>
              {detail.status==="POSTED"&&<div className="flex gap-1"><PrintButton source={{...scope,documentType:"trade-returns.sales",documentId:detail.id}} disabled={busy}/><PartyEvidencePicker key={detail.id} scope={scope} kind="SALES_RETURN" documentId={detail.id} canWrite={can(P.MANAGE)} disabled={busy}/></div>}
              <p className="text-xs text-content-secondary">{detail.customerName} ·
                {detail.status === 'DRAFT' ? t('statusDraft') : t('statusPosted')}
              </p>
            </div>
            <button className={button} type="button" disabled={busy || !!retry}
              onClick={refresh}>{t('reloadDetail')}</button>
          </div>
          <p className="text-sm">{i18n.language.startsWith('en')?'Amount':i18n.language.startsWith('ps')?'مبلغ':'مبلغ'}: <bdi dir="ltr">
            {money(detail.totalAmountMinor,detail.currencyCode)}
          </bdi></p>
          <UiTable density="compact" bounded label={t('quantity')}>
<UiTableHead><tr><UiTh>{i18n.language.startsWith('en')?'Product':i18n.language.startsWith('ps')?'توکی':'محصول'}</UiTh><UiTh align="end">{t('quantity')}</UiTh><UiTh align="end">{i18n.language.startsWith('en')?'Amount':i18n.language.startsWith('ps')?'مبلغ':'مبلغ'}</UiTh><UiTh>{t('condition')}</UiTh></tr></UiTableHead>
<tbody>{detail.lines.map(line=><tr key={line.id}><UiTd><UiCellText value={line.productName}/></UiTd><UiTd numeric><bdi dir="ltr" className="mb-pro-number">{formatDisplayScaled(line.returnedQuantityScaled,line.quantityScale)}</bdi> <span>{line.unitName}</span></UiTd><UiTd numeric><bdi dir="ltr" className="mb-pro-number">{money(line.lineTotalMinor,line.currencyCode)}</bdi></UiTd><UiTd>{line.inspected?t('inspectedLine'):t('awaitInspection')}{detail.status === 'DRAFT' && !line.inspected && can(P.MANAGE) &&
                <label className="block text-sm">{t('condition')}
                  <select className={control} value={conditions[line.id] ?? ''}
                    disabled={busy || !!retry || mustRefresh}
                    onChange={event => setConditions(previous => ({ ...previous,
                      [line.id]: event.target.value as Condition }))}>
                    <option value="">{t('condition')}</option>
                    <option value="GOOD">{t('good')}</option>
                    <option value="OPENED">{t('opened')}</option>
                    <option value="DAMAGED">{t('damaged')}</option>
                    <option value="DEFECTIVE">{t('defective')}</option>
                    <option value="EXPIRED">{t('expired')}</option>
                  </select>
                </label>}</UiTd></tr>)}</tbody></UiTable>
          <div className="flex flex-wrap gap-2">
            {detail.status === 'DRAFT' && !detail.lines.some(line => line.inspected) && can(P.MANAGE) &&
              <button type="button" className={button}
                disabled={busy || !!retry || mustRefresh ||
                  detail.lines.some(line => line.inspected || !conditions[line.id])}
                onClick={inspect}>{t('inspect')}</button>}
            {detail.status === 'DRAFT' && can(P.STOCK) && can(P.INVENTORY_MOVEMENTS_VIEW) &&
              <button type="button" className={button} disabled={busy || !!retry || mustRefresh}
                onClick={previewStock}>{t('stockPreview')}</button>}
            {detail.status === 'DRAFT' && canPost &&
              <button type="button" className={button} disabled={busy || !!retry || mustRefresh}
                onClick={previewCredit}>{t('creditPreview')}</button>}
            {detail.status === 'DRAFT' && can(P.REFUND) && can(P.INVENTORY_MOVEMENTS_VIEW) &&
              <button type="button" className={button} disabled={busy || !!retry || mustRefresh}
                onClick={inspectRefund}>{t('refundReadiness')}</button>}
          </div>
          {credit && credit.salesReturnId === detail.id && credit.version === detail.version &&
            <div role="status" className="space-y-3 rounded-app-md border border-line p-3">
              <h3 className="font-semibold">{t('creditPreview')}</h3>
              <p className="text-xs text-content-secondary">{t('creditPreviewOnly')}</p>
              {([
                [t('returnValue'), credit.creditMinor, credit.minorUnits, credit.currencyCode],
                [t('costValue'), credit.costMinor, credit.costMinorUnits??credit.minorUnits, credit.costCurrencyCode??credit.currencyCode],
                [t('outstandingAfter'), credit.outstandingAfterMinor, credit.minorUnits, credit.currencyCode],
                [t('customerCredit'), credit.customerCreditAfterMinor, credit.minorUnits, credit.currencyCode]
              ] as const).map(([label, value, scale, currency]) => <p className="text-sm" key={label}>
                {label}: <bdi dir="ltr">{formatDisplayScaled(value, scale)} {currency}</bdi>
              </p>)}
              {blockers(credit.blockers)}
              {credit.canPost && !retry && <div className="min-w-0 mb-pro-surface space-y-2.5">
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1" checked={confirmed} disabled={busy || mustRefresh}
                    onChange={event => setConfirmed(event.target.checked)} />
                  <span>{t('confirmActual')}</span>
                </label>
                <button type="button" className={button} disabled={busy || !confirmed || mustRefresh}
                  onClick={() => void postReturn()}>{t('postReturn')}</button>
              </div>}
            </div>}
          {stock && stock.salesReturnId === detail.id && stock.version === detail.version &&
            <div role="status" className="space-y-2 rounded-app-md border border-line p-3">
              <h3 className="font-semibold">{t('stockPreview')}</h3>
              <p className="text-sm">{t('count')}: {stock.postedLineCount} / {stock.expectedLineCount}</p>
              {blockers(stock.blockers)}
              <p className="text-xs text-content-secondary">{t('noStock')}</p>
            </div>}
          {readiness && readiness.salesReturnId === detail.id && readiness.version === detail.version &&
            <div role="status" className="space-y-2 rounded-app-md border border-line p-3">
              <h3 className="font-semibold">{t('refundReadiness')}</h3>
              <p className="text-sm">{t('receipts')}: <bdi dir="ltr">
                {money(readiness.availableOriginalReceiptMinor,readiness.currencyCode)}
              </bdi></p>
              <p className="text-sm">{t('refund')}: <bdi dir="ltr">
                {money(readiness.postedRefundMinor,readiness.currencyCode)}
              </bdi></p>
              {blockers(readiness.blockers)}
              <p className="text-xs text-content-secondary">{t('noRefund')}</p>
            </div>}
          <p className="text-xs text-content-secondary">{t('noCashRefund')}</p>
        </section>}
      </div>
    </>}
  </div>
}

export default function SalesReturnsWorkspace(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  const [branchId, setBranchId] = useState<string | null>(null)
  const [locked,setLocked]=useState(false)
  const { t } = useTranslation('salesReturns')
  useEffect(() => {
    ensureSalesReturnTranslations()
    setReady(true)
  }, [])
  if (!ready) return null
  return <WorkspaceLayout>{({ auth, workspace }) => {
    const branches = workspace.branches.filter(branch => branch.id===workspace.device.branchId && branch.legalEntityId===workspace.device.legalEntityId && permitted(workspace, branch, P.VIEW))
    const branch = branches.find(item => item.id === branchId) ??
      branches.find(item => item.id === workspace.activeBranchId) ?? branches[0] ?? null
    return <main className="mx-auto max-w-[1600px] space-y-3 pb-5">
      <ReturnTabs context={workspace} active="sales" locked={locked}/>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="tracking-tight text-xl font-semibold">{t('title')}</h1>
          <p className="text-content-secondary">{t('subtitle')}</p>
        </div>
        {branch && <label className="text-sm">{t('branch')}
          <select className={control} value={branch.id} disabled={locked}
            onChange={event => setBranchId(event.target.value)}>
            {branches.map(item => <option key={item.id} value={item.id}>
              {item.code} · {item.name}
            </option>)}
          </select>
        </label>}
      </header>
      {!branch ? <p role="alert">{t('permission')}</p> :
        <ReturnBranch
          key={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}:${branch.legalEntityId}:${branch.id}`}
          branch={branch} context={workspace} onLock={setLocked} identityKey={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}`} />}
    </main>
  }}</WorkspaceLayout>
}
