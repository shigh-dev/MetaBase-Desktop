// src/renderer/src/features/pricing/hooks/usePricing.ts

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'

import { isOpeningCurrencyConfig, type OpeningCurrencyConfig } from '../../../../../shared/contracts/inventory-opening-fx'
import { isInventoryRecord, isInventoryUuid } from '../../../../../shared/contracts/inventory-validation'
import { PRICING_METHODS, isCreateCurrencyRequest, isCurrencyRatesRequest, isSetCurrencyRateRequest } from '../../../../../shared/contracts/pricing'

import type {
  CreateCurrencyRequest,
  SetCurrencyRateRequest,
  CurrencyGetRequest,
  CurrencyListRequest,
  CurrencyListResult,
  CurrencyRecord
} from '../../../../../shared/contracts/pricing'

import { isCurrencyReference } from '../../../../../shared/contracts/currency-reference'

function cleanQuery(request: CurrencyListRequest): CurrencyListRequest {
  return {
    page: request.page,
    pageSize: request.pageSize,
    ...(request.search !== undefined ? { search: request.search.trim() } : {}),
    ...(request.status !== undefined ? { status: request.status } : {})
  }
}

export const pricingApi = {
  currencies: {
    async rates(legalEntityId: string): Promise<OpeningCurrencyConfig> {
      const request = { legalEntityId }
      if (!isCurrencyRatesRequest(request)) throw new Error('INVALID_PAYLOAD')
      const result = await window.api.rpc.invoke<unknown>(PRICING_METHODS.CURRENCIES_RATES, request)
      if (!isOpeningCurrencyConfig(result)) throw new Error('INVALID_RPC_RESPONSE')
      return result
    },

    async setRate(request: SetCurrencyRateRequest): Promise<void> {
      if (!isSetCurrencyRateRequest(request)) throw new Error('INVALID_PAYLOAD')
      const result = await window.api.rpc.invoke<unknown>(PRICING_METHODS.CURRENCIES_SET_RATE, request)
      if (!isInventoryRecord(result) || !isInventoryUuid(result.id) || typeof result.changed !== 'boolean' ||
        result.legalEntityId !== request.legalEntityId || result.currencyCode !== request.currencyCode ||
        result.functionalCurrencyCode !== request.functionalCurrencyCode ||
        result.previousRateId !== request.previousRateId || result.rate !== request.rate)
        throw new Error('INVALID_RPC_RESPONSE')
    },

    async create(request: CreateCurrencyRequest): Promise<CurrencyRecord> {
      if (!isCreateCurrencyRequest(request)) throw new Error('INVALID_PAYLOAD')
      const result = await window.api.rpc.invoke<CurrencyRecord>(PRICING_METHODS.CURRENCIES_CREATE, request)
      if (!isCurrencyReference(result) || result.code !== request.code || result.minorUnits !== request.minorUnits ||
        result.name !== request.name.normalize('NFKC').trim() ||
        result.nativeName !== (request.nativeName?.normalize('NFKC').trim() ?? null) ||
        result.symbol !== (request.symbol?.normalize('NFKC').trim() ?? null) || result.status !== 'ACTIVE' ||
        !result.isCustom || result.isIso4217 || result.version !== 1) throw new Error('INVALID_REQUEST')
      return result
    },

    async list(request: CurrencyListRequest): Promise<CurrencyListResult> {
      const query = cleanQuery(request)

      const result = await window.api.rpc.invoke<CurrencyListResult>(
        PRICING_METHODS.CURRENCIES_LIST,
        query
      )

      if (
        !result ||
        !Array.isArray(result.items) ||
        result.page !== query.page ||
        result.pageSize !== query.pageSize ||
        !Number.isSafeInteger(result.total) ||
        result.total < 0 ||
        result.items.length > query.pageSize ||
        !result.items.every(
          (row) =>
            isCurrencyReference(row) &&
            (!query.status || query.status === 'ALL' || row.status === query.status)
        ) ||
        new Set(result.items.map((row) => row.code)).size !== result.items.length
      ) {
        throw new Error('INVALID_REQUEST')
      }

      return result
    },

    async get(request: CurrencyGetRequest): Promise<CurrencyRecord | null> {
      const result = await window.api.rpc.invoke<CurrencyRecord | null>(
        PRICING_METHODS.CURRENCIES_GET,
        request
      )

      if (
        result !== null &&
        (!isCurrencyReference(result) || result.code !== request.currencyCode)
      ) {
        throw new Error('INVALID_REQUEST')
      }

      return result
    }
  }
} as const

const knownErrors: Readonly<Record<string, string>> = {
  AUTH_REQUIRED: 'errors.accessDenied',
  ACCESS_DENIED: 'errors.accessDenied',
  SETUP_REQUIRED: 'errors.accessDenied',
  INVALID_REQUEST: 'errors.invalidRequest',
  INVALID_PAYLOAD: 'errors.invalidRequest',
  INVALID_RPC_REQUEST: 'errors.invalidRequest',
  INVALID_RPC_RESPONSE: 'errors.invalidRequest',
  CONFLICT: 'errors.conflict',
  NOT_FOUND: 'errors.notFound',
  LICENSE_REQUIRED: 'errors.licenseUnavailable',
  LICENSE_UNAVAILABLE: 'errors.licenseUnavailable',
  MONEY_SCALE_INVALID: 'errors.precisionExceeded',
  MONEY_DECIMAL_PRECISION_EXCEEDED: 'errors.precisionExceeded',
  MONEY_DECIMAL_INVALID: 'errors.invalidAmount',
  MONEY_INTEGER_INVALID: 'errors.invalidAmount',
  MONEY_PRICE_OR_QUANTITY_INVALID: 'errors.invalidAmount',
  MONEY_INT64_OUT_OF_RANGE: 'errors.int64Overflow',
  MONEY_DIVISION_BY_ZERO: 'errors.divisionByZero',
  PRODUCT_INVALID_REQUEST: 'errors.invalidRequest',
  PRODUCT_NOT_FOUND: 'errors.productInvalid',
  PRODUCT_VARIANT_NOT_FOUND: 'errors.productInvalid',
  PRODUCT_UNIT_NOT_FOUND: 'errors.unitInvalid',
  PRODUCT_UNIT_INVALID: 'errors.unitInvalid',
  PRODUCT_VERSION_CONFLICT: 'errors.conflict',
  PRODUCT_REFERENCE_CONFLICT: 'errors.conflict',
  RATE_LIMITED: 'errors.busy',
  BUSY: 'errors.busy',
  UNAVAILABLE: 'errors.unavailable',
  INTERNAL_ERROR: 'errors.unknown'
}

export function pricingErrorKey(error: unknown): string {
  if (!error || typeof error !== 'object') {
    return 'errors.unknown'
  }

  const candidate = error as {
    code?: unknown
    message?: unknown
  }

  if (typeof candidate.code === 'string' && Object.hasOwn(knownErrors, candidate.code)) {
    return knownErrors[candidate.code]
  }

  if (typeof candidate.message === 'string') {
    for (const code of Object.keys(knownErrors)) {
      if (new RegExp(`\\b${code}\\b`).test(candidate.message)) {
        return knownErrors[code]
      }
    }
  }

  return 'errors.unknown'
}

export function useCurrencyRates(identityKey: string, legalEntityId: string | null) {
  const [revision, setRevision] = useState(0)
  const [state, setState] = useState<{
    key: string; config: OpeningCurrencyConfig | null; error: string | null
  } | null>(null)
  const refresh = useCallback(() => setRevision(n => n + 1), [])
  const key = JSON.stringify([identityKey, legalEntityId])

  useEffect(() => {
    if (!legalEntityId) return
    const unsubscribe = window.api.businessEvents.subscribe(({ topics }) => {
      if (topics.some(topic => ['*', 'auth', 'permissions', 'license', 'settings'].includes(topic))) {
        setState(null)
        refresh()
      } else if (topics.includes('pricing.currencies')) refresh()
    })
    return () => { unsubscribe() }
  }, [key, legalEntityId, refresh])

  useEffect(() => {
    if (!legalEntityId) return
    let cancelled = false
    void pricingApi.currencies.rates(legalEntityId).then(config => {
      if (!cancelled) setState({ key, config, error: null })
    }).catch((error: unknown) => {
      if (!cancelled) setState({ key, config: null, error: pricingErrorKey(error) })
    })
    return () => { cancelled = true }
  }, [key, legalEntityId, revision])

  const current = state?.key === key ? state : null
  return { config: current?.config ?? null, error: current?.error ?? null, refresh }
}

export const DEFAULT_CURRENCY_QUERY: CurrencyListRequest = {
  page: 1,
  pageSize: 25,
  search: '',
  status: 'ALL'
}

interface CurrencySnapshot {
  readonly key: string
  readonly items: readonly CurrencyRecord[]
  readonly total: number
  readonly loaded: boolean
  readonly pending: boolean
  readonly error: string | null
}

export interface CurrenciesState {
  readonly items: readonly CurrencyRecord[]
  readonly total: number
  readonly query: CurrencyListRequest
  readonly loading: boolean
  readonly refreshing: boolean
  readonly error: string | null
  readonly setQuery: Dispatch<SetStateAction<CurrencyListRequest>>
  readonly refresh: () => void
}

export function useCurrencies(
  identityKey: string,
  initialQuery: CurrencyListRequest = DEFAULT_CURRENCY_QUERY,
  enabled = true
): CurrenciesState {
  const [query, setQuery] = useState<CurrencyListRequest>(() => cleanQuery(initialQuery))

  const [snapshot, setSnapshot] = useState<CurrencySnapshot | null>(null)

  const [revision, setRevision] = useState(0)

  const requestKey = JSON.stringify(cleanQuery(query))

  const key = JSON.stringify([identityKey, enabled, requestKey])

  const keyRef = useRef(key)
  keyRef.current = key

  const generation = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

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

    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      timer.current = null
      setRevision((value) => value + 1)
    }, 100)
  }, [])

  useEffect(() => {
    if (!enabled) return
    const unsubscribe = window.api.businessEvents.subscribe(({ topics }) => {
      if (topics.some((topic) => ['*', 'auth', 'permissions', 'license'].includes(topic))) {
        if (timer.current !== null) clearTimeout(timer.current)
        timer.current = null
        generation.current += 1
        setSnapshot(null)
        setRevision((value) => value + 1)
      } else if (topics.includes('pricing.currencies')) refresh()
    })
    return () => {
      unsubscribe()
      generation.current += 1
      if (timer.current !== null) clearTimeout(timer.current)
      timer.current = null
    }
  }, [enabled, identityKey, refresh])

  useEffect(() => {
    const serial = ++generation.current

    if (!enabled) {
      setSnapshot(null)
      return
    }

    let cancelled = false

    const request = JSON.parse(requestKey) as CurrencyListRequest

    const current = (): boolean =>
      !cancelled && generation.current === serial && keyRef.current === key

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

    void pricingApi.currencies
      .list(request)
      .then((result) => {
        if (!current()) return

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
            previous.page === request.page ? { ...previous, page: lastPage } : previous
          )
        }
      })
      .catch((caught: unknown) => {
        if (!current()) return

        const error = pricingErrorKey(caught)

        const clear = [
          'errors.accessDenied',
          'errors.invalidRequest',
          'errors.notFound',
          'errors.licenseUnavailable'
        ].includes(error)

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
  }, [key, requestKey, revision, enabled])

  const current = enabled && snapshot?.key === key ? snapshot : null

  return {
    items: current?.items ?? [],
    total: current?.total ?? 0,
    query,

    loading: enabled && (current === null || (current.pending && !current.loaded)),

    refreshing: current?.pending === true && current.loaded,

    error: current?.error ?? null,
    setQuery,
    refresh
  }
}
