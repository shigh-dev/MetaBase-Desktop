import { useCallback, useEffect, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { TAX_METHODS } from '../../../../../shared/contracts/tax'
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

export const taxApi = {
  categories: {
    list: (query: TaxCategoryListRequest): Promise<TaxCategoryListResult> =>
      window.api.rpc.invoke<TaxCategoryListResult>(TAX_METHODS.CATEGORIES_LIST, query),
    get: (query: TaxCategoryIdRequest): Promise<TaxCategoryRecord | null> =>
      window.api.rpc.invoke<TaxCategoryRecord | null>(TAX_METHODS.CATEGORIES_GET, query),
    create: (values: CreateTaxCategoryRequest): Promise<TaxCategoryRecord> =>
      window.api.rpc.invoke<TaxCategoryRecord>(TAX_METHODS.CATEGORIES_CREATE, values),
    update: (values: UpdateTaxCategoryRequest): Promise<TaxCategoryRecord> =>
      window.api.rpc.invoke<TaxCategoryRecord>(TAX_METHODS.CATEGORIES_UPDATE, values),
    changeStatus: (values: ChangeTaxCategoryStatusRequest): Promise<TaxCategoryRecord> =>
      window.api.rpc.invoke<TaxCategoryRecord>(TAX_METHODS.CATEGORIES_STATUS, values)
  },
  rates: {
    list: (query: TaxRateListRequest): Promise<TaxRateListResult> =>
      window.api.rpc.invoke<TaxRateListResult>(TAX_METHODS.RATES_LIST, query),
    ruleOptions: (query: TaxRateRuleOptionsRequest): Promise<TaxRateRuleOptionsResult> =>
      window.api.rpc.invoke<TaxRateRuleOptionsResult>(TAX_METHODS.RATES_RULE_OPTIONS, query),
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
      window.api.rpc.invoke<TaxRuleListResult>(TAX_METHODS.RULES_LIST, query),
    create: (values: CreateTaxRuleRequest): Promise<TaxRuleDetailRecord> =>
      window.api.rpc.invoke<TaxRuleDetailRecord>(TAX_METHODS.RULES_CREATE, values),
    update: (values: UpdateTaxRuleRequest): Promise<TaxRuleDetailRecord> =>
      window.api.rpc.invoke<TaxRuleDetailRecord>(TAX_METHODS.RULES_UPDATE, values),
    changeStatus: (values: ChangeTaxRuleStatusRequest): Promise<TaxRuleDetailRecord> =>
      window.api.rpc.invoke<TaxRuleDetailRecord>(TAX_METHODS.RULES_STATUS, values)
  },
  exemptions: {
    list: (query: TaxExemptionListRequest): Promise<TaxExemptionListResult> =>
      window.api.rpc.invoke<TaxExemptionListResult>(TAX_METHODS.EXEMPTIONS_LIST, query),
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
  const message = error instanceof Error ? error.message : String(error)

  if (/ACCESS_DENIED|AUTH_REQUIRED|AUTH_EXPIRED|SETUP_REQUIRED|LICENSE_/.test(message)) {
    return 'errors.accessDenied'
  }

  if (/INVALID_PAYLOAD|VALIDATION_ERROR/.test(message)) {
    return 'errors.invalidPayload'
  }

  if (/INVALID_REQUEST|VERSION_CONFLICT|P2002|P2025|P2034/.test(message)) {
    return 'errors.conflict'
  }

  return 'errors.unknown'
}

export interface TaxQueryState<T, Q> {
  readonly items: readonly T[]
  readonly total: number
  readonly query: Q
  readonly setQuery: Dispatch<SetStateAction<Q>>
  readonly loading: boolean
  readonly error: string | null
  readonly refresh: () => void
}

function usePagedTax<T, Q extends TaxPageRequest>(
  identityKey: string,
  initialQuery: Q,
  load: (query: Q) => Promise<TaxPageResult<T>>
): TaxQueryState<T, Q> {
  const [query, setQuery] = useState<Q>(() => initialQuery)
  const [items, setItems] = useState<readonly T[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)

  const refresh = useCallback((): void => {
    setRevision((current) => current + 1)
  }, [])

  useEffect(() => {
    let active = true

    setItems([])
    setTotal(0)
    setLoading(true)
    setError(null)

    const request = async (): Promise<void> => {
      try {
        const result = await load(query)

        if (!active) {
          return
        }

        if (
          !Array.isArray(result.items) ||
          !Number.isSafeInteger(result.total) ||
          result.total < 0 ||
          result.page !== query.page ||
          result.pageSize !== query.pageSize
        ) {
          throw new Error('INVALID_TAX_RESPONSE')
        }

        setItems(result.items)
        setTotal(result.total)
      } catch (caught: unknown) {
        if (active) {
          setItems([])
          setTotal(0)
          setError(taxErrorKey(caught))
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    void request()

    return () => {
      active = false
    }
  }, [identityKey, query, revision, load])

  return {
    items,
    total,
    query,
    setQuery,
    loading,
    error,
    refresh
  }
}

export function useTaxCategories(
  identityKey: string,
  pageSize = 25
): TaxQueryState<TaxCategoryRecord, TaxCategoryListRequest> {
  return usePagedTax<TaxCategoryRecord, TaxCategoryListRequest>(
    identityKey,
    { page: 1, pageSize, search: '', status: 'ALL' },
    taxApi.categories.list
  )
}

export function useTaxRates(
  identityKey: string,
  pageSize = 25
): TaxQueryState<TaxRateDetailRecord, TaxRateListRequest> {
  return usePagedTax<TaxRateDetailRecord, TaxRateListRequest>(
    identityKey,
    { page: 1, pageSize, search: '', status: 'ALL' },
    taxApi.rates.list
  )
}

export function useTaxRules(
  identityKey: string,
  pageSize = 25
): TaxQueryState<TaxRuleDetailRecord, TaxRuleListRequest> {
  return usePagedTax<TaxRuleDetailRecord, TaxRuleListRequest>(
    identityKey,
    { page: 1, pageSize, search: '', status: 'ALL' },
    taxOperations.rules.list
  )
}

export function useTaxExemptions(
  identityKey: string,
  pageSize = 25
): TaxQueryState<TaxExemptionDetailRecord, TaxExemptionListRequest> {
  return usePagedTax<TaxExemptionDetailRecord, TaxExemptionListRequest>(
    identityKey,
    { page: 1, pageSize, search: '', status: 'ALL' },
    taxOperations.exemptions.list
  )
}
