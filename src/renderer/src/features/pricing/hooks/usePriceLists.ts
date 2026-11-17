// src/renderer/src/features/pricing/hooks/usePriceLists.ts
// Typed PriceList RPC client; query and mutations remain tenant/session scoped.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { PRICING_METHODS } from '../../../../../shared/contracts/pricing'
import type {
  ChangePriceListStatusRequest,
  CreatePriceListRequest,
  PriceListIdRequest,
  PriceListListRequest,
  PriceListListResult,
  PriceListRecord,
  UpdatePriceListRequest
} from '../../../../../shared/contracts/pricing'
import { pricingErrorKey } from './usePricing'

export const priceListsApi = {
  list(request: PriceListListRequest): Promise<PriceListListResult> {
    return window.api.rpc.invoke<PriceListListResult>(
      PRICING_METHODS.LISTS_LIST, request
    )
  },
  get(request: PriceListIdRequest): Promise<PriceListRecord | null> {
    return window.api.rpc.invoke<PriceListRecord | null>(
      PRICING_METHODS.LISTS_GET, request
    )
  },
  create(request: CreatePriceListRequest): Promise<PriceListRecord> {
    return window.api.rpc.invoke<PriceListRecord>(
      PRICING_METHODS.LISTS_CREATE, request
    )
  },
  update(request: UpdatePriceListRequest): Promise<PriceListRecord> {
    return window.api.rpc.invoke<PriceListRecord>(
      PRICING_METHODS.LISTS_UPDATE, request
    )
  },
  changeStatus(request: ChangePriceListStatusRequest): Promise<PriceListRecord> {
    return window.api.rpc.invoke<PriceListRecord>(
      PRICING_METHODS.LISTS_STATUS, request
    )
  }
} as const

export const DEFAULT_PRICE_LIST_QUERY: PriceListListRequest = {
  page: 1,
  pageSize: 25,
  search: '',
  status: 'ALL',
  type: 'ALL'
}

export interface PriceListsState {
  readonly items: readonly PriceListRecord[]
  readonly total: number
  readonly query: PriceListListRequest
  readonly loading: boolean
  readonly error: string | null
  readonly setQuery: Dispatch<SetStateAction<PriceListListRequest>>
  readonly refresh: () => void
}

/** The caller must remount this hook when the authenticated identity changes. */
export function usePriceLists(
  identityKey: string,
  initialQuery: PriceListListRequest = DEFAULT_PRICE_LIST_QUERY
): PriceListsState {
  const [query, setQuery] = useState<PriceListListRequest>(() => ({ ...initialQuery }))
  const [items, setItems] = useState<readonly PriceListRecord[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)

  const refresh = useCallback(() => setRevision((value) => value + 1), [])

  useEffect(() => {
    let cancelled = false
    setItems([])
    setTotal(0)
    setError(null)
    setLoading(true)

    void priceListsApi.list(query).then((result) => {
      if (cancelled) return
      if (
        !result || !Array.isArray(result.items) ||
        !Number.isSafeInteger(result.total) || result.total < 0 ||
        result.page !== query.page || result.pageSize !== query.pageSize
      ) {
        throw new Error('INVALID_PRICE_LIST_RESPONSE')
      }
      setItems(result.items)
      setTotal(result.total)
    }).catch((caught: unknown) => {
      if (!cancelled) {
        setItems([])
        setTotal(0)
        setError(pricingErrorKey(caught))
      }
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })

    return () => { cancelled = true }
  }, [identityKey, query, revision])

  return { items, total, query, loading, error, setQuery, refresh }
}

export interface PriceListMutationState {
  readonly saving: boolean
  readonly error: string | null
  readonly clearError: () => void
  readonly execute: <T>(operation: () => Promise<T>) => Promise<T>
}

export function usePriceListMutation(onCompleted?: () => void): PriceListMutationState {
  const busyRef = useRef(false)
  const callbackRef = useRef(onCompleted)
  callbackRef.current = onCompleted

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const clearError = useCallback(() => setError(null), [])

  const execute = useCallback(async <T,>(operation: () => Promise<T>): Promise<T> => {
    if (busyRef.current) throw new Error('PRICING_MUTATION_BUSY')
    busyRef.current = true
    setSaving(true)
    setError(null)
    try {
      const result = await operation()
      callbackRef.current?.()
      return result
    } catch (caught: unknown) {
      setError(pricingErrorKey(caught))
      throw caught
    } finally {
      busyRef.current = false
      setSaving(false)
    }
  }, [])

  return { saving, error, clearError, execute }
}
