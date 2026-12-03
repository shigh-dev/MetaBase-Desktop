// src/renderer/src/features/pricing/hooks/usePriceItems.ts

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'

import { PRICING_METHODS, PRICE_LIST_ITEM_STATUSES } from '../../../../../shared/contracts/pricing'

import type {
  PriceListItemRecord,
  PriceListItemListRequest,
  PriceListItemListResult,
  CreatePriceListItemRequest,
  UpdatePriceListItemRequest,
  ChangePriceListItemStatusRequest
} from '../../../../../shared/contracts/pricing'

import {
  isMoneyScale,
  isScaledIntegerString,
  isNonNegativeScaledIntegerString
} from '../../../../../shared/contracts/money'

import {
  REGISTER_PRICE_ITEM,
  localizedPriceToScaled
} from '../../../../../shared/contracts/price-item-entry'

import type { RegisterPriceItemRequest } from '../../../../../shared/contracts/price-item-entry'

import { priceListErrorKey } from './usePriceLists'

function cleanQuery(request: PriceListItemListRequest): PriceListItemListRequest {
  return {
    priceListId: request.priceListId,
    page: request.page,
    pageSize: request.pageSize,
    ...(request.productId !== undefined ? { productId: request.productId } : {}),
    ...(request.status !== undefined ? { status: request.status } : {})
  }
}

export const priceItemsApi = {
  list(request: PriceListItemListRequest): Promise<PriceListItemListResult> {
    return window.api.rpc.invoke<PriceListItemListResult>(
      PRICING_METHODS.ITEMS_LIST,
      cleanQuery(request)
    )
  },

  create(request: CreatePriceListItemRequest): Promise<PriceListItemRecord> {
    return window.api.rpc.invoke<PriceListItemRecord>(PRICING_METHODS.ITEMS_CREATE, request)
  },

  register(request: RegisterPriceItemRequest): Promise<PriceListItemRecord> {
    return window.api.rpc.invoke<PriceListItemRecord>(REGISTER_PRICE_ITEM, request)
  },

  update(request: UpdatePriceListItemRequest): Promise<PriceListItemRecord> {
    return window.api.rpc.invoke<PriceListItemRecord>(PRICING_METHODS.ITEMS_UPDATE, request)
  },

  changeStatus(request: ChangePriceListItemStatusRequest): Promise<PriceListItemRecord> {
    return window.api.rpc.invoke<PriceListItemRecord>(PRICING_METHODS.ITEMS_STATUS, request)
  }
} as const

export function scaledToDecimal(value: string, scale: number): string {
  if (!isMoneyScale(scale) || !isScaledIntegerString(value)) {
    return '—'
  }

  const negative = value.startsWith('-')
  const digits = negative ? value.slice(1) : value
  const padded = digits.padStart(scale + 1, '0')

  if (scale === 0) {
    return `${negative ? '-' : ''}${padded}`
  }

  const fraction = padded.slice(-scale).replace(/0+$/, '')

  return `${negative ? '-' : ''}${padded.slice(0, -scale)}${fraction ? `.${fraction}` : ''}`
}

export function decimalToScaled(value: string, scale: number): string | null {
  return localizedPriceToScaled(value, scale)
}

export function isExpectedPriceItem(
  value: unknown,
  tenantId: string,
  priceListId: string
): value is PriceListItemRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }

  const row = value as Partial<PriceListItemRecord>

  return (
    row.tenantId === tenantId &&
    row.priceListId === priceListId &&
    typeof row.id === 'string' &&
    typeof row.productId === 'string' &&
    typeof row.productName === 'string' &&
    typeof row.productCode === 'string' &&
    typeof row.unitName === 'string' &&
    typeof row.currencyCode === 'string' &&
    /^[A-Z]{3}$/.test(row.currencyCode) &&
    PRICE_LIST_ITEM_STATUSES.some((status) => status === row.status) &&
    isNonNegativeScaledIntegerString(row.unitPriceScaled) &&
    isMoneyScale(row.unitPriceScale) &&
    isNonNegativeScaledIntegerString(row.minimumQuantityScaled) &&
    isMoneyScale(row.quantityScale) &&
    typeof row.version === 'number' &&
    Number.isSafeInteger(row.version) &&
    row.version > 0
  )
}

interface Snapshot {
  readonly key: string
  readonly items: readonly PriceListItemRecord[]
  readonly total: number
  readonly loaded: boolean
  readonly pending: boolean
  readonly error: string | null
}

export interface PriceItemsState {
  readonly items: readonly PriceListItemRecord[]
  readonly total: number
  readonly query: PriceListItemListRequest
  readonly loading: boolean
  readonly refreshing: boolean
  readonly error: string | null
  readonly setQuery: Dispatch<SetStateAction<PriceListItemListRequest>>
  readonly refresh: () => void
}

export function usePriceItems(
  identityKey: string,
  initial: PriceListItemListRequest,
  tenantId = identityKey.split(':')[0]
): PriceItemsState {
  const [query, setQuery] = useState<PriceListItemListRequest>(() => cleanQuery(initial))

  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [revision, setRevision] = useState(0)

  const requestKey = JSON.stringify(cleanQuery(query))
  const key = JSON.stringify([identityKey, tenantId, requestKey])

  const keyRef = useRef(key)
  keyRef.current = key

  const generation = useRef(0)
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const refresh = useCallback((): void => {
    generation.current += 1

    setSnapshot((previous) =>
      previous?.key === keyRef.current ? { ...previous, pending: true, error: null } : previous
    )

    if (refreshTimer.current !== null) clearTimeout(refreshTimer.current)
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null
      setRevision(value => value + 1)
    }, 80)
  }, [])

  useEffect(() => {
    const unsubscribe = window.api.businessEvents.subscribe(({ topics }) => {
      if (topics.some(topic => ['*', 'auth', 'permissions', 'license'].includes(topic))) {
        if (refreshTimer.current !== null) clearTimeout(refreshTimer.current)
        refreshTimer.current = null
        generation.current += 1
        setSnapshot(null)
        setRevision(value => value + 1)
      } else if (topics.includes('pricing') || topics.includes('pricing.currencies')) refresh()
    })
    return () => {
      unsubscribe()
      generation.current += 1
      if (refreshTimer.current !== null) clearTimeout(refreshTimer.current)
      refreshTimer.current = null
    }
  }, [identityKey, tenantId, refresh])

  useEffect(() => {
    let cancelled = false

    const request = JSON.parse(requestKey) as PriceListItemListRequest
    const currentGeneration = ++generation.current

    const current = (): boolean =>
      !cancelled && generation.current === currentGeneration && keyRef.current === key

    setSnapshot((previous) =>
      previous?.key === key && previous.loaded
        ? { ...previous, pending: true, error: null }
        : {
            key,
            items: [],
            total: 0,
            loaded: false,
            pending: true,
            error: null
          }
    )

    void priceItemsApi
      .list(request)
      .then((result) => {
        if (!current()) return

        if (
          !result ||
          !Array.isArray(result.items) ||
          result.items.length > request.pageSize ||
          !Number.isSafeInteger(result.total) ||
          result.total < 0 ||
          result.page !== request.page ||
          result.pageSize !== request.pageSize ||
          !result.items.every((row) => isExpectedPriceItem(row, tenantId, request.priceListId) &&
            (!request.productId || row.productId === request.productId) &&
            (!request.status || request.status === 'ALL' || row.status === request.status)) ||
          new Set(result.items.map(row => row.id)).size !== result.items.length
        ) {
          throw new Error('INVALID_REQUEST')
        }

        setSnapshot({
          key,
          items: result.items,
          total: result.total,
          loaded: true,
          pending: false,
          error: null
        })

        const pages = Math.max(1, Math.ceil(result.total / request.pageSize))

        if (request.page > pages) {
          setQuery((previous) =>
            previous.page === request.page && previous.priceListId === request.priceListId
              ? { ...previous, page: pages }
              : previous
          )
        }
      })
      .catch((caught: unknown) => {
        if (!current()) return

        const error = priceListErrorKey(caught)

        const clear =
          error === 'errors.accessDenied' ||
          error === 'errors.invalidRequest' ||
          error === 'errors.notFound'

        setSnapshot((previous) => {
          const keep = !clear && previous?.key === key && previous.loaded

          return {
            key,
            items: keep ? previous.items : [],
            total: keep ? previous.total : 0,
            loaded: Boolean(keep),
            pending: false,
            error
          }
        })
      })

    return () => {
      cancelled = true
    }
  }, [key, requestKey, revision, tenantId])

  const current = snapshot?.key === key ? snapshot : null

  return {
    items: current?.items ?? [],
    total: current?.total ?? 0,
    query,
    loading: current === null || (current.pending && !current.loaded),
    refreshing: current?.pending === true && current.loaded,
    error: current?.error ?? null,
    setQuery,
    refresh
  }
}
