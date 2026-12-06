// src/renderer/src/features/sales/hooks/useSalesDocumentResources.ts
import { useCallback, useEffect, useState } from 'react'
import { SALES_DELIVERY_METHODS } from
  '../../../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import { SALES_DELIVERY_POSTING_METHODS } from
  '../../../../../shared/contracts/sales/sales-deliveries/sales-delivery-posting'
import { SALES_INVOICE_METHODS, isSalesInvoiceSourceResult } from
  '../../../../../shared/contracts/sales/sales-invoices/sales-invoices'
import { SALES_INVOICE_READINESS_METHODS } from
  '../../../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'
import type { SalesDeliveryListRequest, SalesDeliveryListResult,
  SalesDeliveryRecord, SalesDeliveryIdRequest, CreateSalesDeliveryDraftRequest } from
  '../../../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import type { PostSalesDeliveryRequest, PostSalesDeliveryResult } from
  '../../../../../shared/contracts/sales/sales-deliveries/sales-delivery-posting'
import type { SalesInvoiceListRequest, SalesInvoiceListResult,
  SalesInvoiceRecord, SalesInvoiceIdRequest, CreateSalesInvoiceDraftRequest, SalesInvoiceSourceRequest, SalesInvoiceSourceResult } from
  '../../../../../shared/contracts/sales/sales-invoices/sales-invoices'
import type { SalesInvoiceReadinessRequest, SalesInvoiceReadinessReport } from
  '../../../../../shared/contracts/sales/sales-invoices/sales-invoice-readiness'
import { salesErrorKey } from './useSalesOrderResources'

import { isSalesDeliverySourceResult } from '../../../../../shared/contracts/sales/sales-deliveries/sales-deliveries'
import type { SalesDeliverySourceRequest, SalesDeliverySourceResult } from '../../../../../shared/contracts/sales/sales-deliveries/sales-deliveries'

function invoke<T>(method: string, input: unknown): Promise<T> {
  return window.api.rpc.invoke<T>(method, input)
}

export const salesDocumentApi = {
  deliveries: {
    sources: async (q: SalesDeliverySourceRequest): Promise<SalesDeliverySourceResult> => {
      const result = await invoke<unknown>(SALES_DELIVERY_METHODS.SOURCES, q)
      if (!isSalesDeliverySourceResult(result, q)) throw new Error('INVALID_RESPONSE')
      return result
    },
    list: (q: SalesDeliveryListRequest): Promise<SalesDeliveryListResult> =>
      invoke(SALES_DELIVERY_METHODS.LIST, q),
    get: (q: SalesDeliveryIdRequest): Promise<SalesDeliveryRecord | null> =>
      invoke(SALES_DELIVERY_METHODS.GET, q),
    create: (q: CreateSalesDeliveryDraftRequest): Promise<SalesDeliveryRecord> =>
      invoke(SALES_DELIVERY_METHODS.CREATE_DRAFT, q),
    post: (q: PostSalesDeliveryRequest): Promise<PostSalesDeliveryResult> =>
      invoke(SALES_DELIVERY_POSTING_METHODS.POST, q)
  },
  invoices: {
    sources: async (q: SalesInvoiceSourceRequest): Promise<SalesInvoiceSourceResult> => {
      const result = await invoke<unknown>(SALES_INVOICE_METHODS.SOURCES, q)
      if (!isSalesInvoiceSourceResult(result, q)) throw new Error('INVALID_RESPONSE')
      return result
    },
    list: (q: SalesInvoiceListRequest): Promise<SalesInvoiceListResult> =>
      invoke(SALES_INVOICE_METHODS.LIST, q),
    get: (q: SalesInvoiceIdRequest): Promise<SalesInvoiceRecord | null> =>
      invoke(SALES_INVOICE_METHODS.GET, q),
    create: (q: CreateSalesInvoiceDraftRequest): Promise<SalesInvoiceRecord> =>
      invoke(SALES_INVOICE_METHODS.CREATE_DRAFT, q),
    readiness: (q: SalesInvoiceReadinessRequest): Promise<SalesInvoiceReadinessReport> =>
      invoke(SALES_INVOICE_READINESS_METHODS.INSPECT, q)
  }
} as const

interface DocumentScope { readonly legalEntityId: string; readonly branchId: string }
interface DocumentSummary extends DocumentScope { readonly id: string; readonly version: number }
interface PageResult<T> { readonly items: readonly T[]; readonly page: number;
  readonly pageSize: number; readonly total: number }

function useDocumentPage<T extends DocumentSummary, Q extends DocumentScope & {page: number; pageSize: number}>(identityKey: string,
  request: Q | null,
  loader: (q: Q) => Promise<PageResult<T>>, revision: number
) {
  const [reload, setReload] = useState(0)
  const refresh = useCallback(() => setReload((value) => value + 1), [])
  const requestText = request ? JSON.stringify(request) : ''
  const scopeKey = `${identityKey}:${requestText}`
  const key = `${scopeKey}:${revision}:${reload}`
  const [state, setState] = useState<{key: string; scopeKey: string; items: readonly T[];
    total: number; loading: boolean; error: string | null}>({
    key: '', scopeKey: '', items: [], total: 0, loading: false, error: null
  })
  useEffect(() => {
    if (!requestText) return
    let active = true
    const current = JSON.parse(requestText) as Q
    setState(previous => previous.scopeKey === scopeKey
      ? {...previous, key, loading: true, error: null}
      : {key, scopeKey, items: [], total: 0, loading: true, error: null})
    void loader(current).then((result) => {
      if (!active) return
      if (!result || !Array.isArray(result.items) || result.page !== current.page ||
          result.pageSize !== current.pageSize || !Number.isSafeInteger(result.total) ||
          result.total < 0 || result.items.length > current.pageSize ||
          result.items.some((item) => !item || !item.id ||
            item.legalEntityId !== current.legalEntityId ||
            item.branchId !== current.branchId || !Number.isSafeInteger(item.version))) {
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
  }, [key, scopeKey, requestText, loader])
  if (!request) return {items: [] as readonly T[], total: 0,
    loading: false, error: null, refresh}
  if (state.scopeKey !== scopeKey) return {items: [] as readonly T[], total: 0,
    loading: true, error: null, refresh}
  return {items: state.items, total: state.total,
    loading: state.key !== key || state.loading,
    error: state.key === key ? state.error : null, refresh}
}

export function useSalesDeliverySources(identityKey: string, request: SalesDeliverySourceRequest | null, revision = 0) {
  return useDocumentPage(identityKey, request, salesDocumentApi.deliveries.sources, revision)
}

export function useSalesDeliveryPage(identityKey: string,
  request: SalesDeliveryListRequest | null, revision = 0) {
  return useDocumentPage(identityKey, request, salesDocumentApi.deliveries.list, revision)
}
export function useSalesInvoiceSources(identityKey: string, request: SalesInvoiceSourceRequest | null, revision = 0) {
  return useDocumentPage(identityKey, request, salesDocumentApi.invoices.sources, revision)
}
export function useSalesInvoicePage(identityKey: string,
  request: SalesInvoiceListRequest | null, revision = 0) {
  return useDocumentPage(identityKey, request, salesDocumentApi.invoices.list, revision)
}

function useDocumentRecord<T extends DocumentSummary, Q extends DocumentScope>(identityKey: string,
  request: Q | null, id: string | null, revision: number,
  loader: (q: Q) => Promise<T | null>
) {
  const requestText = request && id ? JSON.stringify(request) : ''
  const key = `${identityKey}:${requestText}:${revision}`
  const [state, setState] = useState<{key: string; record: T | null;
    loading: boolean; error: string | null}>({key: '', record: null, loading: false, error: null})
  useEffect(() => {
    if (!requestText) return
    let active = true
    const q = JSON.parse(requestText) as Q
    setState({key, record: null, loading: true, error: null})
    void loader(q).then((record) => {
      if (!active) return
      if (record && (record.id !== id ||
        record.legalEntityId !== q.legalEntityId || record.branchId !== q.branchId)) {
        throw new Error('INVALID_RESPONSE')
      }
      setState({key, record, loading: false, error: null})
    }).catch((error: unknown) => {
      if (active) setState({key, record: null, loading: false, error: salesErrorKey(error)})
    })
    return () => {active = false}
  }, [key, requestText, loader, id])
  if (!requestText) return {record: null, loading: false, error: null}
  if (state.key !== key) return {record: null, loading: true, error: null}
  return {record: state.record, loading: state.loading, error: state.error}
}

export function useSalesDeliveryRecord(identityKey: string,
  scope: DocumentScope | null, id: string | null, revision = 0) {
  return useDocumentRecord(identityKey, scope && id ? {...scope, deliveryId: id} : null, id, revision,
    salesDocumentApi.deliveries.get)
}
export function useSalesInvoiceRecord(identityKey: string,
  scope: DocumentScope | null, id: string | null, revision = 0) {
  return useDocumentRecord(identityKey, scope && id ? {...scope, invoiceId: id} : null, id, revision,
    salesDocumentApi.invoices.get)
}
