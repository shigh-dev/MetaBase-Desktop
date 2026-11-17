// src/renderer/src/features/pricing/hooks/usePricing.ts
// Shared, typed Renderer RPC client and race-safe currency queries.

import { useCallback, useEffect, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import {
  PRICING_METHODS
} from '../../../../../shared/contracts/pricing'
import type {
  CurrencyGetRequest,
  CurrencyListRequest,
  CurrencyListResult,
  CurrencyRecord
} from '../../../../../shared/contracts/pricing'

export const pricingApi = {
  currencies: {
    list(request: CurrencyListRequest): Promise<CurrencyListResult> {
      return window.api.rpc.invoke<CurrencyListResult>(
        PRICING_METHODS.CURRENCIES_LIST,
        request
      )
    },
    get(request: CurrencyGetRequest): Promise<CurrencyRecord | null> {
      return window.api.rpc.invoke<CurrencyRecord | null>(
        PRICING_METHODS.CURRENCIES_GET,
        request
      )
    }
  }
} as const

const knownErrors: Record<string, string> = {
  AUTH_REQUIRED: 'errors.accessDenied',
  ACCESS_DENIED: 'errors.accessDenied',
  SETUP_REQUIRED: 'errors.accessDenied',
  INVALID_REQUEST: 'errors.invalidRequest',
  INVALID_PAYLOAD: 'errors.invalidRequest',
  RATE_LIMITED: 'errors.unknown',
  BUSY: 'errors.unknown',
  INTERNAL_ERROR: 'errors.unknown'
}

export function pricingErrorKey(error: unknown): string {
  if (typeof error !== 'object' || error === null) {
    return 'errors.unknown'
  }

  const candidate = error as { code?: unknown; message?: unknown }
  if (typeof candidate.code === 'string' && knownErrors[candidate.code]) {
    return knownErrors[candidate.code]
  }
  if (typeof candidate.message === 'string') {
    for (const code of Object.keys(knownErrors)) {
      if (candidate.message.includes(code)) return knownErrors[code]
    }
  }
  return 'errors.unknown'
}

export const DEFAULT_CURRENCY_QUERY: CurrencyListRequest = {
  page: 1,
  pageSize: 25,
  search: '',
  status: 'ALL'
}

export interface CurrenciesState {
  readonly items: readonly CurrencyRecord[]
  readonly total: number
  readonly query: CurrencyListRequest
  readonly loading: boolean
  readonly error: string | null
  readonly setQuery: Dispatch<SetStateAction<CurrencyListRequest>>
  readonly refresh: () => void
}

/** identityKey MUST change when the authenticated tenant/user changes. */
export function useCurrencies(
  identityKey: string,
  initialQuery: CurrencyListRequest = DEFAULT_CURRENCY_QUERY,
  enabled = true
): CurrenciesState {
  const [query, setQuery] = useState<CurrencyListRequest>(
    () => ({ ...initialQuery })
  )
  const [items, setItems] = useState<readonly CurrencyRecord[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)

  const refresh = useCallback((): void => {
    setRevision((current) => current + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    setItems([])
    setTotal(0)
    setError(null)

    if (!enabled) {
      setLoading(false)
      return () => { cancelled = true }
    }

    setLoading(true)
    void pricingApi.currencies.list(query).then((result) => {
      if (cancelled) return
      if (
        !result ||
        !Array.isArray(result.items) ||
        !Number.isSafeInteger(result.total) ||
        result.total < 0 ||
        result.page !== query.page ||
        result.pageSize !== query.pageSize
      ) {
        throw new Error('INVALID_CURRENCY_LIST_RESPONSE')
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
  }, [identityKey, query, revision, enabled])

  return {
    items,
    total,
    query,
    loading,
    error,
    setQuery,
    refresh
  }
}
