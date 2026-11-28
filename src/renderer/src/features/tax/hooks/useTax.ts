// src/renderer/src/features/tax/hooks/useTax.ts
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { TAX_METHODS, isTaxCategoryId } from '../../../../../shared/contracts/tax'
import type {
  ChangeTaxCategoryStatusRequest,
  ChangeTaxExemptionStatusRequest,
  ChangeTaxRateStatusRequest,
  ChangeTaxRuleStatusRequest,
  CreateTaxCategoryRequest,
  CreateTaxExemptionRequest,
  CreateTaxRateRequest,
  CreateTaxRuleRequest,
  TaxCalculateRequest,
  TaxCalculateResult,
  TaxCategoryIdRequest,
  TaxCategoryListRequest,
  TaxCategoryListResult,
  TaxCategoryRecord,
  TaxExemptionDetailRecord,
  TaxExemptionListRequest,
  TaxExemptionListResult,
  TaxPageRequest,
  TaxPageResult,
  TaxRateDetailRecord,
  TaxRateListRequest,
  TaxRateListResult,
  TaxRateRuleOptionsRequest,
  TaxRateRuleOptionsResult,
  TaxRuleDetailRecord,
  TaxRuleListRequest,
  TaxRuleListResult,
  UpdateTaxCategoryRequest,
  UpdateTaxExemptionRequest,
  UpdateTaxRateRequest,
  UpdateTaxRuleRequest
} from '../../../../../shared/contracts/tax'

import { REGISTER_TAX_CATEGORY } from '../../../../../shared/contracts/tax-entry'
import type { RegisterTaxCategoryRequest } from '../../../../../shared/contracts/tax-entry'

function cleanQuery<T extends object>(query: T): T {
  return Object.fromEntries(
    Object.entries(query).filter(([, value]) => value !== undefined)
  ) as T
}

export const taxApi = {
  categories: {
    list: (query: TaxCategoryListRequest): Promise<TaxCategoryListResult> =>
      window.api.rpc.invoke<TaxCategoryListResult>(TAX_METHODS.CATEGORIES_LIST, cleanQuery(query)),
    get: (query: TaxCategoryIdRequest): Promise<TaxCategoryRecord | null> =>
      window.api.rpc.invoke<TaxCategoryRecord | null>(TAX_METHODS.CATEGORIES_GET, cleanQuery(query)),
    create: (values: CreateTaxCategoryRequest): Promise<TaxCategoryRecord> =>
      window.api.rpc.invoke<TaxCategoryRecord>(TAX_METHODS.CATEGORIES_CREATE, values),
    register: (values: RegisterTaxCategoryRequest): Promise<TaxCategoryRecord> =>
      window.api.rpc.invoke<TaxCategoryRecord>(REGISTER_TAX_CATEGORY, values),
    update: (values: UpdateTaxCategoryRequest): Promise<TaxCategoryRecord> =>
      window.api.rpc.invoke<TaxCategoryRecord>(TAX_METHODS.CATEGORIES_UPDATE, values),
    changeStatus: (values: ChangeTaxCategoryStatusRequest): Promise<TaxCategoryRecord> =>
      window.api.rpc.invoke<TaxCategoryRecord>(TAX_METHODS.CATEGORIES_STATUS, values)
  },
  rates: {
    list: (query: TaxRateListRequest): Promise<TaxRateListResult> =>
      window.api.rpc.invoke<TaxRateListResult>(TAX_METHODS.RATES_LIST, cleanQuery(query)),
    ruleOptions: (query: TaxRateRuleOptionsRequest): Promise<TaxRateRuleOptionsResult> =>
      window.api.rpc.invoke<TaxRateRuleOptionsResult>(TAX_METHODS.RATES_RULE_OPTIONS, cleanQuery(query)),
    create: (values: CreateTaxRateRequest): Promise<TaxRateDetailRecord> =>
      window.api.rpc.invoke<TaxRateDetailRecord>(TAX_METHODS.RATES_CREATE, values),
    update: (values: UpdateTaxRateRequest): Promise<TaxRateDetailRecord> =>
      window.api.rpc.invoke<TaxRateDetailRecord>(TAX_METHODS.RATES_UPDATE, values),
    changeStatus: (values: ChangeTaxRateStatusRequest): Promise<TaxRateDetailRecord> =>
      window.api.rpc.invoke<TaxRateDetailRecord>(TAX_METHODS.RATES_STATUS, values)
  }
} as const

export const taxOperations = {
  rules: {
    list: (query: TaxRuleListRequest): Promise<TaxRuleListResult> =>
      window.api.rpc.invoke<TaxRuleListResult>(TAX_METHODS.RULES_LIST, cleanQuery(query)),
    create: (values: CreateTaxRuleRequest): Promise<TaxRuleDetailRecord> =>
      window.api.rpc.invoke<TaxRuleDetailRecord>(TAX_METHODS.RULES_CREATE, values),
    update: (values: UpdateTaxRuleRequest): Promise<TaxRuleDetailRecord> =>
      window.api.rpc.invoke<TaxRuleDetailRecord>(TAX_METHODS.RULES_UPDATE, values),
    changeStatus: (values: ChangeTaxRuleStatusRequest): Promise<TaxRuleDetailRecord> =>
      window.api.rpc.invoke<TaxRuleDetailRecord>(TAX_METHODS.RULES_STATUS, values)
  },
  exemptions: {
    list: (query: TaxExemptionListRequest): Promise<TaxExemptionListResult> =>
      window.api.rpc.invoke<TaxExemptionListResult>(TAX_METHODS.EXEMPTIONS_LIST, cleanQuery(query)),
    create: (values: CreateTaxExemptionRequest): Promise<TaxExemptionDetailRecord> =>
      window.api.rpc.invoke<TaxExemptionDetailRecord>(TAX_METHODS.EXEMPTIONS_CREATE, values),
    update: (values: UpdateTaxExemptionRequest): Promise<TaxExemptionDetailRecord> =>
      window.api.rpc.invoke<TaxExemptionDetailRecord>(TAX_METHODS.EXEMPTIONS_UPDATE, values),
    changeStatus: (values: ChangeTaxExemptionStatusRequest): Promise<TaxExemptionDetailRecord> =>
      window.api.rpc.invoke<TaxExemptionDetailRecord>(TAX_METHODS.EXEMPTIONS_STATUS, values)
  },
  calculate: (values: TaxCalculateRequest): Promise<TaxCalculateResult> =>
    window.api.rpc.invoke<TaxCalculateResult>(TAX_METHODS.CALCULATE, values)
} as const

export function taxErrorKey(error: unknown): string {
  const candidate = error as { code?: unknown; message?: unknown } | null
  const message = [
    typeof candidate?.code === 'string' ? candidate.code : '',
    typeof candidate?.message === 'string' ? candidate.message : ''
  ].join(' ')

  if (/ACCESS_DENIED|AUTH_REQUIRED|AUTH_EXPIRED|SETUP_REQUIRED|LICENSE_/.test(message)) return 'errors.accessDenied'
  if (/INVALID_TAX_RESPONSE/.test(message)) return 'errors.invalidRequest'
  if (/INVALID_PAYLOAD|VALIDATION_ERROR/.test(message)) return 'errors.invalidPayload'
  if (/NOT_FOUND/.test(message)) return 'errors.notFound'
  if (/INVALID_REQUEST|CONFLICT|P2002|P2025|P2034/.test(message)) return 'errors.conflict'

  return 'errors.unknown'
}

interface ScopedRecord {
  readonly id: string
  readonly tenantId: string
  readonly version: number
}

export function isScopedTaxRecord(
  value: unknown,
  tenantId: string
): value is ScopedRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false

  const row = value as Partial<ScopedRecord>

  return row.tenantId === tenantId &&
    isTaxCategoryId(row.id) &&
    typeof row.version === 'number' &&
    Number.isSafeInteger(row.version) &&
    row.version > 0
}

function validTaxPage(
  value: unknown,
  request: TaxPageRequest,
  tenantId: string
): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false

  const page = value as Partial<TaxPageResult<unknown>>
  const items = page.items

  return Array.isArray(items) &&
    items.length <= request.pageSize &&
    typeof page.total === 'number' &&
    Number.isSafeInteger(page.total) &&
    page.total >= 0 &&
    page.page === request.page &&
    page.pageSize === request.pageSize &&
    items.every(row => isScopedTaxRecord(row, tenantId)) &&
    new Set(items.map(row => row.id)).size === items.length
}

interface Snapshot<T> {
  readonly key: string
  readonly items: readonly T[]
  readonly total: number
  readonly loaded: boolean
  readonly pending: boolean
  readonly error: string | null
}

export interface TaxQueryState<T, Q> {
  readonly items: readonly T[]
  readonly total: number
  readonly query: Q
  readonly setQuery: Dispatch<SetStateAction<Q>>
  readonly loading: boolean
  readonly refreshing: boolean
  readonly error: string | null
  readonly refresh: () => void
}

function usePagedTax<T extends ScopedRecord, Q extends TaxPageRequest>(
  identityKey: string,
  initialQuery: Q,
  load: (query: Q) => Promise<TaxPageResult<T>>
): TaxQueryState<T, Q> {
  const [query, setQuery] = useState<Q>(() => cleanQuery(initialQuery))
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null)
  const [revision, setRevision] = useState(0)

  const tenantId = identityKey.split(':')[0]
  const payload = JSON.stringify(cleanQuery(query))
  const key = JSON.stringify([identityKey, payload])

  const currentKey = useRef(key)
  currentKey.current = key

  const generation = useRef(0)

  const refresh = useCallback((): void => {
    generation.current += 1

    setSnapshot(previous =>
      previous?.key === currentKey.current
        ? { ...previous, pending: true, error: null }
        : previous
    )

    setRevision(value => value + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    const serial = ++generation.current
    const request = JSON.parse(payload) as Q

    const current = (): boolean =>
      !cancelled &&
      currentKey.current === key &&
      generation.current === serial

    setSnapshot(previous =>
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

    void load(request).then(result => {
      if (!current()) return

      if (!validTaxPage(result, request, tenantId)) {
        throw new Error('INVALID_TAX_RESPONSE')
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
        setQuery(previous =>
          previous.page === request.page
            ? { ...previous, page: lastPage }
            : previous
        )
      }
    }).catch((caught: unknown) => {
      if (!current()) return

      const error = taxErrorKey(caught)

      const clear = [
        'errors.accessDenied',
        'errors.invalidRequest',
        'errors.notFound'
      ].includes(error)

      setSnapshot(previous => {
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

    return () => { cancelled = true }
  }, [key, payload, revision, tenantId, load])

  const state = snapshot?.key === key ? snapshot : null

  return {
    items: state?.items ?? [],
    total: state?.total ?? 0,
    query,
    setQuery,
    loading: state === null || (state.pending && !state.loaded),
    refreshing: state?.pending === true && state.loaded,
    error: state?.error ?? null,
    refresh
  }
}

export function useTaxCategories(identityKey: string, pageSize = 25) {
  return usePagedTax<TaxCategoryRecord, TaxCategoryListRequest>(
    identityKey,
    { page: 1, pageSize, search: '', status: 'ALL' },
    taxApi.categories.list
  )
}

export function useTaxRates(identityKey: string, pageSize = 25) {
  return usePagedTax<TaxRateDetailRecord, TaxRateListRequest>(
    identityKey,
    { page: 1, pageSize, search: '', status: 'ALL' },
    taxApi.rates.list
  )
}

export function useTaxRules(identityKey: string, pageSize = 25) {
  return usePagedTax<TaxRuleDetailRecord, TaxRuleListRequest>(
    identityKey,
    { page: 1, pageSize, search: '', status: 'ALL' },
    taxOperations.rules.list
  )
}

export function useTaxExemptions(identityKey: string, pageSize = 25) {
  return usePagedTax<TaxExemptionDetailRecord, TaxExemptionListRequest>(
    identityKey,
    { page: 1, pageSize, search: '', status: 'ALL' },
    taxOperations.exemptions.list
  )
}