// src/renderer/src/features/pricing/hooks/usePriceLists.ts

import { useCallback, useEffect, useRef, useState } from 'react'

import type { Dispatch, SetStateAction } from 'react'

import {
  PRICING_METHODS,
  PRICE_LIST_TYPES,
  PRICE_LIST_STATUSES
} from '../../../../../shared/contracts/pricing'

import type {
  ChangePriceListStatusRequest,
  DeletePriceListRequest,
  DeletePriceListResult,
  CreatePriceListRequest,
  PriceListIdRequest,
  PriceListListRequest,
  PriceListListResult,
  PriceListRecord,
  UpdatePriceListRequest
} from '../../../../../shared/contracts/pricing'

import { isDeletePriceListResult, isCustomPriceListType } from '../../../../../shared/contracts/pricing'
import { REGISTER_PRICE_LIST } from '../../../../../shared/contracts/price-list-registration'

import type { RegisterPriceListRequest } from '../../../../../shared/contracts/price-list-registration'

import { pricingErrorKey } from './usePricing'
import { isMoneyScale } from '../../../../../shared/contracts/money'

function cleanQuery(request: PriceListListRequest): PriceListListRequest {
  return {
    page: request.page,
    pageSize: request.pageSize,

    ...(request.search !== undefined ? { search: request.search } : {}),

    ...(request.type !== undefined ? { type: request.type } : {}),

    ...(request.status !== undefined ? { status: request.status } : {}),

    ...(request.currencyCode !== undefined ? { currencyCode: request.currencyCode } : {}),

    ...(request.legalEntityId !== undefined ? { legalEntityId: request.legalEntityId } : {})
  }
}

export function priceListErrorKey(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const value = error as {
      code?: unknown
      message?: unknown
    }

    if (
      value.code === 'CONFLICT' ||
      (typeof value.message === 'string' && /\bCONFLICT\b/.test(value.message))
    ) {
      return 'errors.conflict'
    }
  }

  return pricingErrorKey(error)
}

export const priceListsApi = {
  list(request: PriceListListRequest): Promise<PriceListListResult> {
    return window.api.rpc.invoke<PriceListListResult>(
      PRICING_METHODS.LISTS_LIST,
      cleanQuery(request)
    )
  },

  get(request: PriceListIdRequest): Promise<PriceListRecord | null> {
    return window.api.rpc.invoke<PriceListRecord | null>(PRICING_METHODS.LISTS_GET, request)
  },

  create(request: CreatePriceListRequest): Promise<PriceListRecord> {
    return window.api.rpc.invoke<PriceListRecord>(PRICING_METHODS.LISTS_CREATE, request)
  },

  register(request: RegisterPriceListRequest): Promise<PriceListRecord> {
    return window.api.rpc.invoke<PriceListRecord>(REGISTER_PRICE_LIST, request)
  },

  update(request: UpdatePriceListRequest): Promise<PriceListRecord> {
    return window.api.rpc.invoke<PriceListRecord>(PRICING_METHODS.LISTS_UPDATE, request)
  },

  async customTypes(): Promise<string[]> {
    const result = await window.api.rpc.invoke<unknown>(PRICING_METHODS.LISTS_CUSTOM_TYPES, {})
    if (!Array.isArray(result) || result.length > 200 || !result.every(isCustomPriceListType)) {
      throw new Error('INVALID_REQUEST')
    }
    return result
  },
  async delete(request: DeletePriceListRequest, tenantId: string): Promise<DeletePriceListResult> {
    const result = await window.api.rpc.invoke<unknown>(PRICING_METHODS.LISTS_DELETE, request)
    if (!isDeletePriceListResult(result) || result.tenantId !== tenantId ||
        result.priceListId !== request.priceListId || result.deletedItemCount !== request.itemCount) {
      throw new Error('INVALID_REQUEST')
    }
    return result
  },
  changeStatus(request: ChangePriceListStatusRequest): Promise<PriceListRecord> {
    return window.api.rpc.invoke<PriceListRecord>(PRICING_METHODS.LISTS_STATUS, request)
  }
} as const

export const DEFAULT_PRICE_LIST_QUERY: PriceListListRequest = {
  page: 1,
  pageSize: 25,
  search: '',
  status: 'ACTIVE',
  type: 'ALL'
}

interface Snapshot {
  readonly key: string
  readonly items: readonly PriceListRecord[]
  readonly total: number
  readonly loaded: boolean
  readonly pending: boolean
  readonly error: string | null
}

export interface PriceListsState {
  readonly items: readonly PriceListRecord[]
  readonly total: number
  readonly query: PriceListListRequest
  readonly loading: boolean
  readonly refreshing: boolean
  readonly error: string | null
  readonly setQuery: Dispatch<SetStateAction<PriceListListRequest>>
  readonly refresh: () => void
}

export function isExpectedPriceList(value: unknown, tenantId: string): value is PriceListRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false

  const row = value as Partial<PriceListRecord>

  return (
    row.tenantId === tenantId &&
    typeof row.id === 'string' &&
    typeof row.code === 'string' &&
    typeof row.name === 'string' &&
    typeof row.currencyCode === 'string' &&
    /^[A-Z]{3}$/.test(row.currencyCode) &&
    PRICE_LIST_TYPES.some((type) => type === row.type) &&
    (row.customTypeName === null || row.customTypeName === undefined ||
      (row.type === 'OTHER' && isCustomPriceListType(row.customTypeName))) &&
    PRICE_LIST_STATUSES.some((status) => status === row.status) &&
    typeof row.version === 'number' &&
    Number.isSafeInteger(row.version) &&
    row.version > 0 &&
    typeof row.itemCount === 'number' &&
    Number.isSafeInteger(row.itemCount) &&
    row.itemCount >= 0 &&
    isMoneyScale(row.unitPriceScale) &&
    (row.legalEntityId === null || typeof row.legalEntityId === 'string') &&
    typeof row.isSystemProtected === 'boolean' &&
    typeof row.isDefault === 'boolean'
  )
}

export function usePriceLists(
  identityKey: string,
  initialQuery: PriceListListRequest = DEFAULT_PRICE_LIST_QUERY,
  tenantId = identityKey.split(':')[0]
): PriceListsState {
  const [query, setQuery] = useState<PriceListListRequest>(() => ({
    ...initialQuery
  }))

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
      previous?.key === keyRef.current
        ? {
            ...previous,
            pending: true,
            error: null
          }
        : previous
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

    const currentGeneration = ++generation.current

    const request = JSON.parse(requestKey) as PriceListListRequest

    const isCurrent = (): boolean =>
      !cancelled && keyRef.current === key && generation.current === currentGeneration

    setSnapshot((previous) =>
      previous?.key === key && previous.loaded
        ? {
            ...previous,
            pending: true,
            error: null
          }
        : {
            key,
            items: [],
            total: 0,
            loaded: false,
            pending: true,
            error: null
          }
    )

    void priceListsApi
      .list(request)
      .then((result) => {
        if (!isCurrent()) return

        if (
          !result ||
          !Array.isArray(result.items) ||
          result.items.length > request.pageSize ||
          !Number.isSafeInteger(result.total) ||
          result.total < 0 ||
          result.page !== request.page ||
          result.pageSize !== request.pageSize ||
          !result.items.every((item) => isExpectedPriceList(item, tenantId) &&
            (!request.currencyCode || item.currencyCode === request.currencyCode) &&
            (!request.type || request.type === 'ALL' || item.type === request.type) &&
            (!request.status || request.status === 'ALL' || item.status === request.status) &&
            (request.legalEntityId === undefined || item.legalEntityId === request.legalEntityId)) ||
          new Set(result.items.map(item => item.id)).size !== result.items.length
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

        const lastPage = Math.max(1, Math.ceil(result.total / request.pageSize))

        if (request.page > lastPage) {
          setQuery((previous) =>
            previous.page === request.page
              ? {
                  ...previous,
                  page: lastPage
                }
              : previous
          )
        }
      })
      .catch((caught: unknown) => {
        if (!isCurrent()) return

        const error = priceListErrorKey(caught)

        const clear = error === 'errors.accessDenied' || error === 'errors.invalidRequest'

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

export interface PriceListMutationState {
  readonly saving: boolean
  readonly error: string | null
  readonly clearError: () => void
  readonly execute: <T>(operation: () => Promise<T>) => Promise<T>
}

export function usePriceListMutation(onCompleted?: () => void): PriceListMutationState {
  const busyRef = useRef(false)
  const mounted = useRef(false)

  const callbackRef = useRef(onCompleted)
  callbackRef.current = onCompleted

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  const clearError = useCallback((): void => {
    setError(null)
  }, [])

  const execute = useCallback(async <T>(operation: () => Promise<T>): Promise<T> => {
    if (busyRef.current) {
      throw new Error('BUSY')
    }

    busyRef.current = true

    setSaving(true)
    setError(null)

    try {
      const result = await operation()

      if (mounted.current) {
        callbackRef.current?.()
      }

      return result
    } catch (caught: unknown) {
      if (mounted.current) {
        setError(priceListErrorKey(caught))
      }

      throw caught
    } finally {
      busyRef.current = false

      if (mounted.current) {
        setSaving(false)
      }
    }
  }, [])

  return {
    saving,
    error,
    clearError,
    execute
  }
}
