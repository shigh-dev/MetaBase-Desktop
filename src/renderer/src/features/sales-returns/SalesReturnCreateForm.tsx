import { formatDisplayScaled } from '../../lib/number-format'
// src/renderer/src/features/sales-returns/SalesReturnCreateForm.tsx
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  SALES_RETURN_SOURCE_METHODS, isMatchingReturnSourcePage,
  isMatchingReturnSourceDetail, parseReturnQuantity
} from '../../../../shared/contracts/sales/sales-returns/sales-return-sources'
import type {
  ReturnBranchScope, SalesReturnSourceDetail, SalesReturnSourcePage
} from '../../../../shared/contracts/sales/sales-returns/sales-return-sources'
import {
  SALES_RETURN_METHODS, SALES_RETURN_REASONS, isSalesReturnCreateRequest
} from '../../../../shared/contracts/sales/sales-returns/sales-returns'
import type {
  SalesReturnCreateRequest, SalesReturnDraftRecord, SalesReturnReasonCode,
  SalesReturnLineDraftInput
} from '../../../../shared/contracts/sales/sales-returns/sales-returns'
import {
  salesUiButton, salesUiCard, salesUiControl
} from '../sales/hooks/useSalesOrderResources'

const knownErrors = new Set([
  'INVALID_FORM', 'INVALID_RESPONSE', 'INVALID_REQUEST', 'INVALID_PAYLOAD',
  'ACCESS_DENIED', 'AUTH_REQUIRED', 'CONFLICT', 'UNAVAILABLE',
  'LICENSE_UNAVAILABLE', 'BUSY', 'RATE_LIMITED', 'SETUP_REQUIRED',
  'METHOD_NOT_FOUND', 'INTERNAL_ERROR'
])

export function salesReturnErrorCode(error: unknown): string {
  const value = error && typeof error === 'object' && 'code' in error
    ? error.code : null
  const message = error instanceof Error ? error.message : ''
  const detected = typeof value === 'string' ? value :
    /^[A-Z_]{3,80}$/.test(message) ? message :
      message.match(/\[([A-Z_]{3,80})\]/)?.[1]
  return typeof detected === 'string' && knownErrors.has(detected) ?
    detected : 'INTERNAL_ERROR'
}

interface ListState {
  readonly key: string
  readonly value: SalesReturnSourcePage | null
  readonly loading: boolean
  readonly error: string | null
}

interface DetailState {
  readonly key: string
  readonly value: SalesReturnSourceDetail | null
  readonly loading: boolean
  readonly error: string | null
}

export default function SalesReturnCreateForm({ scope, onCreated }: {
  readonly scope: ReturnBranchScope
  readonly onCreated: (record: SalesReturnDraftRecord) => void
}): React.JSX.Element {
  const { t } = useTranslation('salesReturns')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState({ search: '', page: 1 })
  const [sourceRevision, setSourceRevision] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const [quantities, setQuantities] = useState<Record<string, string>>({})
  const [reason, setReason] = useState<SalesReturnReasonCode>('CUSTOMER_DISSATISFACTION')
  const [pending, setPending] = useState<SalesReturnCreateRequest | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [list, setList] = useState<ListState>({ key: '', value: null, loading: false, error: null })
  const [detail, setDetail] = useState<DetailState>({ key: '', value: null, loading: false, error: null })
  const inFlight = useRef(false)
  const mounted = useRef(true)
  const scopeKey = `${scope.legalEntityId}:${scope.branchId}`
  const listKey = `${scopeKey}:${query.search}:${query.page}:${sourceRevision}`
  const detailKey = `${scopeKey}:${selectedId}`
  const listValue = list.key === listKey ? list.value : null
  const detailValue = detail.key === detailKey ? detail.value : null
  const loadingList = list.key !== listKey || list.loading
  const loadingDetail = selectedId !== '' && (detail.key !== detailKey || detail.loading)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(current => current.search === search.trim() ? current :
        { search: search.trim(), page: 1 })
    }, 250)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    let active = true
    const request = { ...scope, ...query, pageSize: 25 }
    setList({ key: listKey, value: null, loading: true, error: null })
    void window.api.rpc.invoke<unknown>(SALES_RETURN_SOURCE_METHODS.LIST, request)
      .then(response => {
        if (!active) return
        if (!isMatchingReturnSourcePage(response, request)) throw new Error('INVALID_RESPONSE')
        setList({ key: listKey, value: response, loading: false, error: null })
      })
      .catch((cause: unknown) => {
        if (active) setList({ key: listKey, value: null,
          loading: false, error: salesReturnErrorCode(cause) })
      })
    return () => { active = false }
  }, [scope.legalEntityId, scope.branchId, query.search, query.page, listKey])

  useEffect(() => {
    if (!selectedId) return
    let active = true
    const request = { ...scope, invoiceId: selectedId }
    setDetail({ key: detailKey, value: null, loading: true, error: null })
    setQuantities({})
    void window.api.rpc.invoke<unknown>(SALES_RETURN_SOURCE_METHODS.GET, request)
      .then(response => {
        if (!active) return
        if (!isMatchingReturnSourceDetail(response, request)) throw new Error('INVALID_RESPONSE')
        setDetail({ key: detailKey, value: response, loading: false, error: null })
      })
      .catch((cause: unknown) => {
        if (active) setDetail({ key: detailKey, value: null,
          loading: false, error: salesReturnErrorCode(cause) })
      })
    return () => { active = false }
  }, [scope.legalEntityId, scope.branchId, selectedId, detailKey])

  function onSearch(value: string): void {
    setSearch(value)
    setSelectedId('')
    setQuantities({})
    setError(null)
  }

  async function submit(): Promise<void> {
    if (inFlight.current) return
    let request = pending
    if (!request) {
      if (!detailValue || !selectedId || loadingDetail) {
        setError('INVALID_FORM')
        return
      }
      const lines: SalesReturnLineDraftInput[] = []
      for (const line of detailValue.lines) {
        const value = (quantities[line.id] ?? '').trim()
        if (!value) continue
        const quantity = parseReturnQuantity(value, line.quantityScale)
        if (!quantity || BigInt(quantity) > BigInt(line.remainingQuantityScaled)) {
          setError('INVALID_FORM')
          return
        }
        lines.push({ originalSalesInvoiceLineId: line.id, returnedQuantityScaled: quantity })
      }
      request = {
        ...scope, originalSalesInvoiceId: detailValue.id, reason,
        idempotencyKey: crypto.randomUUID(), lines
      }
      if (!isSalesReturnCreateRequest(request)) {
        setError('INVALID_FORM')
        return
      }
      setPending(request)
    }
    inFlight.current = true
    setSaving(true)
    setError(null)
    try {
      const response = await window.api.rpc.invoke<SalesReturnDraftRecord>(
        SALES_RETURN_METHODS.CREATE, request)
      if (!response || typeof response !== 'object' || !('status' in response) ||
        !('legalEntityId' in response) || !('branchId' in response) ||
        !('originalSalesInvoiceId' in response) || !('returnCode' in response) ||
        response.status !== 'DRAFT' || response.legalEntityId !== request.legalEntityId ||
        response.branchId !== request.branchId ||
        response.originalSalesInvoiceId !== request.originalSalesInvoiceId ||
        typeof response.returnCode !== 'string' ||
        !/^SRT-\d{6,12}$/.test(response.returnCode)) {
        throw new Error('INVALID_RESPONSE')
      }
      if (!mounted.current) return
      setPending(null)
      setSelectedId('')
      setQuantities({})
      setSourceRevision(value => value + 1)
      onCreated(response)
    } catch (cause: unknown) {
      if (!mounted.current) return
      const code = salesReturnErrorCode(cause)
      setError(code)
      if (code === 'INVALID_REQUEST' || code === 'INVALID_PAYLOAD' ||
        code === 'ACCESS_DENIED' || code === 'CONFLICT') setPending(null)
    } finally {
      inFlight.current = false
      if (mounted.current) setSaving(false)
    }
  }

  return <section className={`${salesUiCard} mb-panel mb-pro-surface min-w-0 p-3! space-y-2.5`} aria-label={t('new')}>
    <div>
      <h2 className="font-semibold">{t('new')}</h2>
      <p className="mt-1 text-xs text-content-secondary">
        {t('autoCode')} {t('draftOnly')}
      </p>
    </div>
    {error && <p role="alert" className="rounded-app-md border border-danger/40 p-3 text-sm text-danger">
      {t(`errors.${error}`, { defaultValue: t('error') })}
    </p>}
    {pending && <p role="alert" className="text-sm text-amber-600">{t('retryDraft')}</p>}
    <fieldset disabled={saving || pending !== null} className="space-y-3 disabled:opacity-60">
      <label className="block text-sm">{t('searchInvoice')}
        <input className={`${salesUiControl} rounded-app-md!`} value={search} maxLength={100}
          onChange={event => onSearch(event.target.value)} />
      </label>
      <div role="group" aria-label={t('selectInvoice')}
        className="max-h-52 space-y-1 overflow-auto rounded-app-md border border-line p-2">
        {loadingList ? <p role="status" className="text-sm">{t('loadingSources')}</p> :
          list.error ? <p role="alert" className="text-sm text-danger">
            {t(`errors.${list.error}`, { defaultValue: t('error') })}
          </p> : !listValue?.items.length ? <p className="text-sm text-content-secondary">
            {t('noSources')}
          </p> : listValue.items.map(invoice =>
            <button type="button" key={invoice.id} aria-pressed={invoice.id === selectedId}
              className={`${salesUiButton} rounded-app-md! min-h-8! py-1!  block w-full text-start`}
              onClick={() => { setSelectedId(invoice.id); setError(null) }}>
              <strong>{invoice.invoiceCode}</strong>
              <span className="ms-2 text-content-secondary">{invoice.customerName}</span>
            </button>)}
      </div>
      <div className="flex items-center justify-between gap-2 text-sm">
        <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={query.page <= 1 || loadingList}
          onClick={() => { setSelectedId(''); setQuery(current => ({ ...current,
            page: Math.max(1, current.page - 1) })) }}>{t('previous')}</button>
        <span>{t('page')} {query.page}</span>
        <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`} disabled={loadingList ||
          !listValue || query.page * 25 >= listValue.total}
          onClick={() => { setSelectedId(''); setQuery(current => ({ ...current, page: current.page + 1 })) }}>
          {t('next')}
        </button>
      </div>
      {loadingDetail && <p role="status" className="text-sm">{t('loadingInvoice')}</p>}
      {selectedId && detail.key === detailKey && detail.error &&
        <p role="alert" className="text-sm text-danger">
          {t(`errors.${detail.error}`, { defaultValue: t('error') })}
        </p>}
      {detailValue && <div className="min-w-0 mb-pro-surface space-y-2.5">
        <h3 className="font-semibold">{detailValue.invoiceCode} · {detailValue.customerName}</h3>
        {!detailValue.lines.some(line => line.remainingQuantityScaled !== '0') &&
          <p className="text-sm text-content-secondary">{t('noReturnLines')}</p>}
        {detailValue.lines.map(line => <div key={line.id}
          className="grid items-center gap-2 border-b border-line pb-3 sm:grid-cols-2">
          <div>
            <p className="font-medium">{line.productName}</p>
            <p className="text-xs text-content-secondary">{t('remaining')}: <bdi dir="ltr">
              {formatDisplayScaled(line.remainingQuantityScaled, line.quantityScale)} {line.unitName}
            </bdi></p>
          </div>
          <label className="text-sm">{t('returnQuantity')}
            <input className={`${salesUiControl} rounded-app-md!`} inputMode="decimal"
              value={quantities[line.id] ?? ''} disabled={line.remainingQuantityScaled === '0'}
              onChange={event => { setQuantities(current => ({ ...current,
                [line.id]: event.target.value })); setError(null) }} />
          </label>
        </div>)}
        <label className="block text-sm">{t('reason')}
          <select className={`${salesUiControl} rounded-app-md!`} value={reason} onChange={event => {
            const value = SALES_RETURN_REASONS.find(item => item === event.target.value)
            if (value) setReason(value)
          }}>
            {SALES_RETURN_REASONS.map(value => <option key={value} value={value}>
              {t(`reasons.${value}`)}
            </option>)}
          </select>
        </label>
      </div>}
    </fieldset>
    <button type="button" className={`${salesUiButton} rounded-app-md! min-h-8! py-1!`}
      disabled={saving || (!pending && (!detailValue || loadingDetail))}
      onClick={() => void submit()}>
      {saving ? t('busy') : pending ? t('retrySame') : t('create')}
    </button>
  </section>
}
