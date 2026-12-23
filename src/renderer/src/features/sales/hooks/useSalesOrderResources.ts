// src/renderer/src/features/sales/hooks/useSalesOrderResources.ts
import { SALES_RPC_ERROR_CODES } from '../../../../../shared/contracts/rpc'
import { useCallback, useEffect, useRef, useState } from 'react'
import { SALES_ORDER_METHODS } from
  '../../../../../shared/contracts/sales/sales-orders'
import { SALES_ORDER_LIFECYCLE_METHODS } from
  '../../../../../shared/contracts/sales/sales-orders/sales-order-lifecycle'
import { SALES_ORDER_RESERVATION_METHODS } from
  '../../../../../shared/contracts/sales/sales-orders/sales-order-reservations'
import { SALES_INTEGRITY_METHODS } from
  '../../../../../shared/contracts/sales/sales-integrity/sales-integrity'
import type { SalesOrderRecord, SalesOrderSummary, SalesOrderListRequest,
  SalesOrderListResult, SalesOrderIdRequest, CreateSalesOrderRequest,
  ReplaceDraftSalesOrderRequest } from
  '../../../../../shared/contracts/sales/sales-orders'
import type { SalesOrderLifecycleScope, SalesOrderLifecycleReadiness,
  CancelDraftSalesOrderRequest } from
  '../../../../../shared/contracts/sales/sales-orders/sales-order-lifecycle'
import type { SalesOrderReservationReadinessRequest,
  SalesOrderReservationReadiness } from
  '../../../../../shared/contracts/sales/sales-orders/sales-order-reservations'
import type { SalesIntegrityRequest, SalesIntegrityReport } from
  '../../../../../shared/contracts/sales/sales-integrity/sales-integrity'

export interface SalesBranchScope {
  readonly legalEntityId: string
  readonly branchId: string
}

export const salesUiButton = 'min-h-10 rounded-xl border border-line px-3 py-2 text-sm font-semibold text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
export const salesUiControl = 'min-h-10 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
export const salesUiCard = 'rounded-2xl border border-line bg-surface p-4'

function invoke<T>(method: string, request: unknown): Promise<T> {
  return window.api.rpc.invoke<T>(method, request)
}

export const salesOrderApi = {
  list: (q: SalesOrderListRequest): Promise<SalesOrderListResult> => invoke(SALES_ORDER_METHODS.LIST, q),
  get: (q: SalesOrderIdRequest): Promise<SalesOrderRecord | null> => invoke(SALES_ORDER_METHODS.GET, q),
  create: (q: CreateSalesOrderRequest): Promise<SalesOrderRecord> => invoke(SALES_ORDER_METHODS.CREATE, q),
  replaceDraft: (q: ReplaceDraftSalesOrderRequest): Promise<SalesOrderRecord> => invoke(SALES_ORDER_METHODS.REPLACE_DRAFT, q),
  lifecycle: (q: SalesOrderLifecycleScope): Promise<SalesOrderLifecycleReadiness> => invoke(SALES_ORDER_LIFECYCLE_METHODS.READINESS, q),
  cancelDraft: (q: CancelDraftSalesOrderRequest): Promise<SalesOrderSummary> => invoke(SALES_ORDER_LIFECYCLE_METHODS.CANCEL_DRAFT, q),
  reservationReadiness: (q: SalesOrderReservationReadinessRequest): Promise<SalesOrderReservationReadiness> => invoke(SALES_ORDER_RESERVATION_METHODS.READINESS, q),
  integrity: (q: SalesIntegrityRequest): Promise<SalesIntegrityReport> => invoke(SALES_INTEGRITY_METHODS.INSPECT_ORDER, q)
} as const

const rpcCodes = [...SALES_RPC_ERROR_CODES,'INVALID_REQUEST', 'INVALID_PAYLOAD', 'ACCESS_DENIED',
  'AUTH_REQUIRED', 'CONFLICT', 'BUSY', 'RATE_LIMITED', 'LICENSE_UNAVAILABLE',
  'METHOD_NOT_FOUND', 'UNAVAILABLE', 'INTERNAL_ERROR', 'SETUP_REQUIRED'] as const

export function salesErrorKey(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : null
  const message = error instanceof Error ? error.message : ''
  if (message === 'INVALID_RESPONSE') return 'errors.invalidResponse'
  if (message === 'INVALID_FORM') return 'errors.invalidForm'
  for (const value of rpcCodes) {
    if (code === value || message === value || message.includes(`[${value}]`)) {
      return `errors.${value}`
    }
  }
  return 'errors.INTERNAL_ERROR'
}

export function formatSalesScaled(value: string | null | undefined, scale: number): string {
  if (value === null || value === undefined || !/^-?(?:0|[1-9][0-9]*)$/.test(value) ||
    !Number.isSafeInteger(scale) || scale < 0 || scale > 18) return '—'
  const negative = value.startsWith('-')
  const digits = negative ? value.slice(1) : value
  if (scale === 0) return `${negative ? '-' : ''}${digits}`
  const padded = digits.padStart(scale + 1, '0')
  const fraction = padded.slice(-scale).replace(/0+$/, '')
  return `${negative ? '-' : ''}${padded.slice(0, -scale)}${fraction ? `.${fraction}` : ''}`
}

interface PageData<T> {
  readonly items: readonly T[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
}

export function useSalesOrderPage(
  identityKey: string, request: SalesOrderListRequest | null, revision = 0
) {
  const [reload, setReload] = useState(0)
  const refresh = useCallback(() => setReload((value) => value + 1), [])
  const requestText = request ? JSON.stringify(request) : null
  const scopeKey = `${identityKey}:${requestText ?? 'disabled'}`
  const key = `${scopeKey}:${revision}:${reload}`
  const [state, setState] = useState<{key: string; scopeKey: string; items: readonly SalesOrderSummary[];
    total: number; loading: boolean; error: string | null}>({
    key: '', scopeKey: '', items: [], total: 0, loading: false, error: null
  })
  useEffect(() => {
    if (!requestText) return
    let active = true
    const current = JSON.parse(requestText) as SalesOrderListRequest
    setState(previous => previous.scopeKey === scopeKey
      ? {...previous, key, loading: true, error: null}
      : {key, scopeKey, items: [], total: 0, loading: true, error: null})
    void salesOrderApi.list(current).then((result: PageData<SalesOrderSummary>) => {
      if (!active) return
      if (!result || !Array.isArray(result.items) || result.page !== current.page ||
        result.pageSize !== current.pageSize || !Number.isSafeInteger(result.total) ||
        result.total < 0 || result.items.length > current.pageSize ||
        result.items.some((item) => !item || typeof item.id !== 'string' ||
          item.legalEntityId !== current.legalEntityId ||
          item.branchId !== current.branchId ||
          current.status !== undefined && item.status !== current.status ||
          current.customerPartyId !== undefined && item.customerPartyId !== current.customerPartyId)) {
        throw new Error('INVALID_RESPONSE')
      }
      setState({key, scopeKey, items: result.items, total: result.total, loading: false, error: null})
    }).catch((error: unknown) => {
      if (!active) return
      setState(previous => previous.scopeKey === scopeKey
        ? { ...previous, key, loading: false, error: salesErrorKey(error) }
        : {key, scopeKey, items: [], total: 0, loading: false,
          error: salesErrorKey(error)})
    })
    return () => { active = false }
  }, [key, scopeKey, requestText])
  if (!request) return {items: [] as readonly SalesOrderSummary[], total: 0,
    loading: false, error: null, refresh}
  if (state.scopeKey !== scopeKey) return {items: [] as readonly SalesOrderSummary[], total: 0,
    loading: true, error: null, refresh}
  return {items: state.items, total: state.total,
    loading: state.key !== key || state.loading,
    error: state.key === key ? state.error : null, refresh}
}

export function useSalesOrderRecord(
  identityKey: string, request: SalesOrderIdRequest | null, revision = 0
) {
  const [reload, setReload] = useState(0)
  const refresh = useCallback(() => setReload((value) => value + 1), [])
  const requestText = request ? JSON.stringify(request) : null
  const key = `${identityKey}:${requestText ?? 'disabled'}:${revision}:${reload}`
  const [state, setState] = useState<{key: string; record: SalesOrderRecord | null;
    loading: boolean; error: string | null}>({
    key: '', record: null, loading: false, error: null
  })
  useEffect(() => {
    if (!requestText) return
    let active = true
    const current = JSON.parse(requestText) as SalesOrderIdRequest
    setState({key, record: null, loading: true, error: null})
    void salesOrderApi.get(current).then((record) => {
      if (!active) return
      if (record && (record.id !== current.orderId ||
        record.legalEntityId !== current.legalEntityId ||
        record.branchId !== current.branchId || record.status !== 'DRAFT')) {
        throw new Error('INVALID_RESPONSE')
      }
      setState({key, record, loading: false, error: null})
    }).catch((error: unknown) => {
      if (active) setState({key, record: null, loading: false, error: salesErrorKey(error)})
    })
    return () => { active = false }
  }, [key, requestText])
  if (!request) return {record: null, loading: false, error: null, refresh}
  if (state.key !== key) return {record: null, loading: true, error: null, refresh}
  return {record: state.record, loading: state.loading, error: state.error, refresh}
}

export function useSalesOrderMutation() {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef(false)
  const execute = useCallback(async <T,>(operation: () => Promise<T>): Promise<T> => {
    if (inFlight.current) throw new Error('BUSY')
    inFlight.current = true
    setSaving(true)
    setError(null)
    try { return await operation() }
    catch (reason: unknown) { setError(salesErrorKey(reason)); throw reason }
    finally { inFlight.current = false; setSaving(false) }
  }, [])
  const clearError = useCallback(() => setError(null), [])
  return {saving, error, execute, clearError}
}
