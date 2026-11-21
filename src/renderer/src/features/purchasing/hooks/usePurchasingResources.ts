// src\renderer\src\features\purchasing\hooks\usePurchasingResources.ts
import { useCallback, useEffect, useRef, useState } from 'react'
import { PURCHASE_ORDER_METHODS } from '../../../../../shared/contracts/purchase-orders'
import { PURCHASE_ORDER_LIFECYCLE_METHODS } from '../../../../../shared/contracts/purchase-order-lifecycle-requests'
import { GOODS_RECEIPT_DRAFT_METHODS } from '../../../../../shared/contracts/goods-receipt-drafts'
import { GOODS_RECEIPT_INSPECTION_METHODS } from '../../../../../shared/contracts/goods-receipt-inspections'
import { GOODS_RECEIPT_POST_METHODS } from '../../../../../shared/contracts/goods-receipt-posting'
import { PURCHASE_INVOICE_METHODS } from '../../../../../shared/contracts/purchase-invoices'
import { PURCHASING_FINANCIAL_INTEGRITY_METHODS } from '../../../../../shared/contracts/purchasing-financial-integrity'
import type { CreatePurchaseOrderRequest, ReplaceDraftPurchaseOrderRequest, PurchaseOrderListRequest, PurchaseOrderListResult, PurchaseOrderIdRequest, PurchaseOrderRecord } from '../../../../../shared/contracts/purchase-orders'
import type { PurchaseOrderTransitionRequest } from '../../../../../shared/contracts/purchase-order-lifecycle-requests'
import type { GoodsReceiptDraftIdRequest, GoodsReceiptDraftListRequest, GoodsReceiptDraftListResult, CreateGoodsReceiptDraftRequest, GoodsReceiptDraftRecord } from '../../../../../shared/contracts/goods-receipt-drafts'
import type { InspectGoodsReceiptRequest, InspectedGoodsReceiptResult } from '../../../../../shared/contracts/goods-receipt-inspections'
import type { PostGoodsReceiptRequest, PostedGoodsReceiptResult } from '../../../../../shared/contracts/goods-receipt-posting'
import type { CreatePurchaseInvoiceFromReceiptRequest, PurchaseInvoiceIdRequest, PurchaseInvoiceListRequest, PurchaseInvoiceListResult, PurchaseInvoiceRecord } from '../../../../../shared/contracts/purchase-invoices'
import type { PurchaseInvoiceIntegrityRequest, PurchaseInvoiceIntegrityResult } from '../../../../../shared/contracts/purchasing-financial-integrity'

export interface PurchasingBranchScope {
  readonly legalEntityId: string
  readonly branchId: string
}

export interface PurchasingPanelProps {
  readonly identityKey: string
  readonly scope: PurchasingBranchScope | null
  readonly canView: boolean
  readonly revision?: number
}

export const purchasingUiButton = 'min-h-10 rounded-xl border border-line px-3 py-2 text-sm font-semibold text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
export const purchasingUiControl = 'min-h-10 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
export const purchasingUiCard = 'rounded-2xl border border-line bg-surface p-4'

const rpcErrors = ['INVALID_REQUEST', 'INVALID_PAYLOAD', 'ACCESS_DENIED', 'AUTH_REQUIRED',
  'CONFLICT', 'BUSY', 'RATE_LIMITED', 'LICENSE_UNAVAILABLE', 'METHOD_NOT_FOUND',
  'UNAVAILABLE', 'INTERNAL_ERROR', 'SETUP_REQUIRED'] as const

export function purchasingErrorKey(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : null
  const message = error instanceof Error ? error.message : ''
  if (message === 'INVALID_RESPONSE') return 'errors.invalidResponse'
  if (message === 'INVALID_FORM') return 'errors.invalidForm'
  for (const item of rpcErrors) {
    if (code === item || message === item || message.includes(`[${item}]`)) return `errors.${item}`
  }
  return 'errors.INTERNAL_ERROR'
}

function invoke<T>(method: string, request: unknown): Promise<T> {
  return window.api.rpc.invoke<T>(method, request)
}

export const purchasingApi = {
  orders: (q: PurchaseOrderListRequest): Promise<PurchaseOrderListResult> => invoke(PURCHASE_ORDER_METHODS.LIST, q),
  order: (q: PurchaseOrderIdRequest): Promise<PurchaseOrderRecord | null> => invoke(PURCHASE_ORDER_METHODS.GET, q),
  createOrder: (q: CreatePurchaseOrderRequest): Promise<PurchaseOrderRecord> => invoke(PURCHASE_ORDER_METHODS.CREATE, q),
  replaceDraftOrder: (q: ReplaceDraftPurchaseOrderRequest): Promise<PurchaseOrderRecord> => invoke(PURCHASE_ORDER_METHODS.REPLACE_DRAFT, q),
  transitionOrder: (q: PurchaseOrderTransitionRequest): Promise<PurchaseOrderRecord> => invoke(PURCHASE_ORDER_LIFECYCLE_METHODS.TRANSITION, q),
  receipts: (q: GoodsReceiptDraftListRequest): Promise<GoodsReceiptDraftListResult> => invoke(GOODS_RECEIPT_DRAFT_METHODS.LIST, q),
  receipt: (q: GoodsReceiptDraftIdRequest): Promise<GoodsReceiptDraftRecord | null> => invoke(GOODS_RECEIPT_DRAFT_METHODS.GET, q),
  createReceipt: (q: CreateGoodsReceiptDraftRequest): Promise<GoodsReceiptDraftRecord> => invoke(GOODS_RECEIPT_DRAFT_METHODS.CREATE, q),
  inspectReceipt: (q: InspectGoodsReceiptRequest): Promise<InspectedGoodsReceiptResult> => invoke(GOODS_RECEIPT_INSPECTION_METHODS.INSPECT, q),
  postReceipt: (q: PostGoodsReceiptRequest): Promise<PostedGoodsReceiptResult> => invoke(GOODS_RECEIPT_POST_METHODS.POST, q),
  invoices: (q: PurchaseInvoiceListRequest): Promise<PurchaseInvoiceListResult> => invoke(PURCHASE_INVOICE_METHODS.LIST, q),
  invoice: (q: PurchaseInvoiceIdRequest): Promise<PurchaseInvoiceRecord | null> => invoke(PURCHASE_INVOICE_METHODS.GET, q),
  createInvoice: (q: CreatePurchaseInvoiceFromReceiptRequest): Promise<PurchaseInvoiceRecord> => invoke(PURCHASE_INVOICE_METHODS.CREATE_FROM_RECEIPT, q),
  invoiceIntegrity: (q: PurchaseInvoiceIntegrityRequest): Promise<PurchaseInvoiceIntegrityResult> => invoke(PURCHASING_FINANCIAL_INTEGRITY_METHODS.CHECK_INVOICE, q)
} as const

export function formatPurchaseScaled(raw: string | null | undefined, scale: number): string {
  if (raw == null || !/^-?(?:0|[1-9]\d*)$/.test(raw) || !Number.isInteger(scale) || scale < 0 || scale > 18) return '—'
  const negative = raw.startsWith('-')
  const digits = negative ? raw.slice(1) : raw
  if (scale === 0) return `${negative ? '-' : ''}${digits}`
  const padded = digits.padStart(scale + 1, '0')
  const fraction = padded.slice(-scale).replace(/0+$/, '')
  return `${negative ? '-' : ''}${padded.slice(0, -scale)}${fraction ? `.${fraction}` : ''}`
}

export interface PurchasingPagedResult<T> {
  readonly items: readonly T[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
  readonly totalPages: number
}

export function usePurchasingPage<T extends { readonly id: string }, Q extends { readonly page: number; readonly pageSize: number }>(
  identityKey: string, request: Q | null,
  fetcher: (q: Q) => Promise<PurchasingPagedResult<T>>,
  verify: (item: T, q: Q) => boolean, revision = 0
) {
  const [reload, setReload] = useState(0)
  const refresh = useCallback(() => setReload((value) => value + 1), [])
  const requestText = request ? JSON.stringify(request) : null
  const key = `${identityKey}:${requestText ?? 'disabled'}:${revision}:${reload}`
  const [state, setState] = useState<{ key: string; items: readonly T[]; total: number; loading: boolean; error: string | null }>({
    key: '', items: [], total: 0, loading: false, error: null
  })
  const fetchRef = useRef(fetcher)
  const verifyRef = useRef(verify)
  fetchRef.current = fetcher
  verifyRef.current = verify
  useEffect(() => {
    if (requestText === null) return
    let active = true
    const q = JSON.parse(requestText) as Q
    setState({ key, items: [], total: 0, loading: true, error: null })
    void fetchRef.current(q).then((result) => {
      if (!active) return
      if (!result || !Array.isArray(result.items) || result.page !== q.page ||
        result.pageSize !== q.pageSize || !Number.isSafeInteger(result.total) || result.total < 0 ||
        result.items.length > q.pageSize || !result.items.every((item) =>
          item !== null && typeof item.id === 'string' && verifyRef.current(item, q))) {
        throw new Error('INVALID_RESPONSE')
      }
      setState({ key, items: result.items, total: result.total, loading: false, error: null })
    }).catch((error: unknown) => {
      if (active) setState({ key, items: [], total: 0, loading: false, error: purchasingErrorKey(error) })
    })
    return () => { active = false }
  }, [key, requestText])
  if (request === null) return { items: [] as readonly T[], total: 0, loading: false, error: null, refresh }
  if (state.key !== key) return { items: [] as readonly T[], total: 0, loading: true, error: null, refresh }
  return { items: state.items, total: state.total, loading: state.loading, error: state.error, refresh }
}

export function usePurchasingRecord<T extends { readonly id: string }, Q>(
  identityKey: string, request: Q | null,
  fetcher: (q: Q) => Promise<T | null>, verify: (item: T, q: Q) => boolean, revision = 0
) {
  const [reload, setReload] = useState(0)
  const refresh = useCallback(() => setReload((value) => value + 1), [])
  const requestText = request ? JSON.stringify(request) : null
  const key = `${identityKey}:${requestText ?? 'disabled'}:${revision}:${reload}`
  const [state, setState] = useState<{ key: string; record: T | null; loading: boolean; error: string | null }>({
    key: '', record: null, loading: false, error: null
  })
  const fetchRef = useRef(fetcher)
  const verifyRef = useRef(verify)
  fetchRef.current = fetcher
  verifyRef.current = verify
  useEffect(() => {
    if (requestText === null) return
    let active = true
    const q = JSON.parse(requestText) as Q
    setState({ key, record: null, loading: true, error: null })
    void fetchRef.current(q).then((record) => {
      if (!active) return
      if (record !== null && (!record || typeof record.id !== 'string' || !verifyRef.current(record, q))) {
        throw new Error('INVALID_RESPONSE')
      }
      setState({ key, record, loading: false, error: null })
    }).catch((error: unknown) => {
      if (active) setState({ key, record: null, loading: false, error: purchasingErrorKey(error) })
    })
    return () => { active = false }
  }, [key, requestText])
  if (request === null) return { record: null, loading: false, error: null, refresh }
  if (state.key !== key) return { record: null, loading: true, error: null, refresh }
  return { record: state.record, loading: state.loading, error: state.error, refresh }
}

export function usePurchasingMutation() {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busy = useRef(false)
  const clearError = useCallback(() => setError(null), [])
  const execute = useCallback(async <T,>(work: () => Promise<T>): Promise<T> => {
    if (busy.current) throw new Error('BUSY')
    busy.current = true
    setSaving(true)
    setError(null)
    try { return await work() }
    catch (failure: unknown) { setError(purchasingErrorKey(failure)); throw failure }
    finally { busy.current = false; setSaving(false) }
  }, [])
  return { saving, error, clearError, execute }
}
