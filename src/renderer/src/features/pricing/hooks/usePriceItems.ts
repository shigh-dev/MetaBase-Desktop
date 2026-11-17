// src/renderer/src/features/pricing/hooks/usePriceItems.ts
// All server amounts remain decimal strings of scaled integers across IPC.

import { useCallback, useEffect, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { PRICING_METHODS } from '../../../../../shared/contracts/pricing'
import type {
  PriceListItemRecord, PriceListItemListRequest, PriceListItemListResult,
  CreatePriceListItemRequest, UpdatePriceListItemRequest,
  ChangePriceListItemStatusRequest
} from '../../../../../shared/contracts/pricing'
import {
  isMoneyScale, isNonNegativeScaledIntegerString, isPlainDecimalString
} from '../../../../../shared/contracts/money'
import { pricingErrorKey } from './usePricing'

export const priceItemsApi = {
  list(request: PriceListItemListRequest): Promise<PriceListItemListResult> {
    return window.api.rpc.invoke<PriceListItemListResult>(PRICING_METHODS.ITEMS_LIST, request)
  },
  create(request: CreatePriceListItemRequest): Promise<PriceListItemRecord> {
    return window.api.rpc.invoke<PriceListItemRecord>(PRICING_METHODS.ITEMS_CREATE, request)
  },
  update(request: UpdatePriceListItemRequest): Promise<PriceListItemRecord> {
    return window.api.rpc.invoke<PriceListItemRecord>(PRICING_METHODS.ITEMS_UPDATE, request)
  },
  changeStatus(request: ChangePriceListItemStatusRequest): Promise<PriceListItemRecord> {
    return window.api.rpc.invoke<PriceListItemRecord>(PRICING_METHODS.ITEMS_STATUS, request)
  }
} as const

export function scaledToDecimal(value: string, scale: number): string {
  if (!isMoneyScale(scale) || !/^-?\d+$/.test(value)) return '—'
  const negative = value.startsWith('-')
  const digits = negative ? value.slice(1) : value
  const padded = digits.padStart(scale + 1, '0')
  if (scale === 0) return `${negative ? '-' : ''}${padded}`
  const fraction = padded.slice(-scale).replace(/0+$/, '')
  return `${negative ? '-' : ''}${padded.slice(0, -scale)}${fraction ? `.${fraction}` : ''}`
}

export function decimalToScaled(value: string, scale: number): string | null {
  if (!isMoneyScale(scale)) return null
  const input = value.trim()
  if (!isPlainDecimalString(input) || input.startsWith('-')) return null
  const [whole, fraction = ''] = input.split('.')
  if (fraction.length > scale) return null
  const result = BigInt(whole) * 10n ** BigInt(scale) +
    BigInt(fraction.padEnd(scale, '0') || '0')
  const serialized = result.toString()
  return isNonNegativeScaledIntegerString(serialized) ? serialized : null
}

export interface PriceItemsState {
  readonly items: readonly PriceListItemRecord[]
  readonly total: number
  readonly query: PriceListItemListRequest
  readonly loading: boolean
  readonly error: string | null
  readonly setQuery: Dispatch<SetStateAction<PriceListItemListRequest>>
  readonly refresh: () => void
}

/** Mount with a stable (tenantId, userId, priceListId) component key. */
export function usePriceItems(
  identityKey: string, initial: PriceListItemListRequest
): PriceItemsState {
  const [query, setQuery] = useState<PriceListItemListRequest>(() => ({ ...initial }))
  const [items, setItems] = useState<readonly PriceListItemRecord[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision((current) => current + 1), [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    // Never display another identity's cached pricing data.
    setItems([])
    setTotal(0)
    void priceItemsApi.list(query).then((result) => {
      if (cancelled) return
      if (!result || !Array.isArray(result.items) ||
          !Number.isSafeInteger(result.total) || result.total < 0 ||
          result.page !== query.page || result.pageSize !== query.pageSize) {
        throw new Error('PRICING_RESPONSE_INVALID')
      }
      setItems(result.items)
      setTotal(result.total)
    }).catch((caught: unknown) => {
      if (!cancelled) {
        setError(pricingErrorKey(caught))
        setItems([])
        setTotal(0)
      }
    }).finally(() => { if (!cancelled) setLoading(false) })

    return () => { cancelled = true }
  }, [identityKey, query, revision])

  return { items, total, query, loading, error, setQuery, refresh }
}
