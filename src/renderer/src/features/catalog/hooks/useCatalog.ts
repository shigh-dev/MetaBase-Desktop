// src/renderer/src/features/catalog/hooks/useCatalog.ts

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'

import { CATALOG_METHODS } from '../../../../../shared/contracts/catalog'

import type {
  CatalogBrand,
  CatalogBrandCreateRequest,
  CatalogBrandUpdateRequest,
  CatalogCategory,
  CatalogCategoryCreateRequest,
  CatalogCategoryUpdateRequest,
  CatalogCategoryDeleteRequest,
  CatalogCategoryDeleteResult,
  CatalogCategoryDeletePreview,
  CatalogCategoryListRequest,
  CatalogCategoryStatusRequest,
  CatalogIdRequest,
  CatalogListRequest,
  CatalogListResult,
  CatalogStatusRequest,
  CatalogUnit,
  CatalogUnitCreateRequest,
  CatalogUnitListRequest,
  CatalogUnitUpdateRequest
} from '../../../../../shared/contracts/catalog'

function invoke<T>(method: string, payload: unknown): Promise<T> {
  return window.api.rpc.invoke<T>(method, payload)
}

export const catalogApi = {
  categories: {
    list(request: CatalogCategoryListRequest): Promise<CatalogListResult<CatalogCategory>> {
      return invoke(CATALOG_METHODS.CATEGORIES_LIST, request)
    },

    get(request: CatalogIdRequest): Promise<CatalogCategory> {
      return invoke(CATALOG_METHODS.CATEGORIES_GET, request)
    },

    create(request: CatalogCategoryCreateRequest): Promise<CatalogCategory> {
      return invoke(CATALOG_METHODS.CATEGORIES_CREATE, request)
    },

    update(request: CatalogCategoryUpdateRequest): Promise<CatalogCategory> {
      return invoke(CATALOG_METHODS.CATEGORIES_UPDATE, request)
    },
    async deletePreview(request: CatalogIdRequest): Promise<CatalogCategoryDeletePreview> {
      const result = await invoke<CatalogCategoryDeletePreview>(CATALOG_METHODS.CATEGORIES_DELETE_PREVIEW, request)
      if (!result || !Number.isSafeInteger(result.productCount) || result.productCount < 0 || typeof result.fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(result.fingerprint)) throw new Error('INVALID_CATALOG_RESPONSE')
      return result
    },
    delete(request: CatalogCategoryDeleteRequest): Promise<CatalogCategoryDeleteResult> {
      return invoke(CATALOG_METHODS.CATEGORIES_DELETE, request)
    },
    changeStatus(request: CatalogCategoryStatusRequest): Promise<CatalogCategory> {
      return invoke(CATALOG_METHODS.CATEGORIES_STATUS, request)
    }
  },

  brands: {
    nextCode(): Promise<string> {
      return invoke(CATALOG_METHODS.BRANDS_NEXT_CODE, null)
    },

    list(request: CatalogListRequest): Promise<CatalogListResult<CatalogBrand>> {
      return invoke(CATALOG_METHODS.BRANDS_LIST, request)
    },

    get(request: CatalogIdRequest): Promise<CatalogBrand> {
      return invoke(CATALOG_METHODS.BRANDS_GET, request)
    },

    create(request: CatalogBrandCreateRequest): Promise<CatalogBrand> {
      return invoke(CATALOG_METHODS.BRANDS_CREATE, request)
    },

    update(request: CatalogBrandUpdateRequest): Promise<CatalogBrand> {
      return invoke(CATALOG_METHODS.BRANDS_UPDATE, request)
    },

    changeStatus(request: CatalogStatusRequest): Promise<CatalogBrand> {
      return invoke(CATALOG_METHODS.BRANDS_STATUS, request)
    }
  },

  units: {
    visibility(request: import('../../../../../shared/contracts/catalog').CatalogUnitVisibilityRequest): Promise<CatalogUnit> { return invoke(CATALOG_METHODS.UNITS_VISIBILITY,request) },
    delete(request: import('../../../../../shared/contracts/catalog').CatalogUnitDeleteRequest): Promise<{id:string;deleted:true;version:number}> { return invoke(CATALOG_METHODS.UNITS_DELETE,request) },
    list(request: CatalogUnitListRequest): Promise<CatalogListResult<CatalogUnit>> {
      return invoke(CATALOG_METHODS.UNITS_LIST, request)
    },

    get(request: CatalogIdRequest): Promise<CatalogUnit> {
      return invoke(CATALOG_METHODS.UNITS_GET, request)
    },

    create(request: CatalogUnitCreateRequest): Promise<CatalogUnit> {
      return invoke(CATALOG_METHODS.UNITS_CREATE, request)
    },

    update(request: CatalogUnitUpdateRequest): Promise<CatalogUnit> {
      return invoke(CATALOG_METHODS.UNITS_UPDATE, request)
    },

    changeStatus(request: CatalogStatusRequest): Promise<CatalogUnit> {
      return invoke(CATALOG_METHODS.UNITS_STATUS, request)
    }
  }
} as const

const ERROR_CODES: Record<string, string> = {
  CATALOG_INVALID_REQUEST: 'errors.invalidRequest',
  INVALID_PAYLOAD: 'errors.invalidRequest',
  INVALID_RPC_REQUEST: 'errors.invalidRequest',
  INVALID_REQUEST: 'errors.invalidRequest',
  CONFLICT: 'errors.conflict',
  CATALOG_DUPLICATE_VALUE: 'errors.duplicate',
  CATALOG_CONCURRENT_MODIFICATION: 'errors.conflict',
  CATALOG_VERSION_CONFLICT: 'errors.conflict',
  CATALOG_CATEGORY_DELETE_IN_USE: 'errors.categoryDeleteInUse',
  CATALOG_CATEGORY_ACTIVE_PRODUCTS: 'errors.categoryActiveProducts',
  CATALOG_CATEGORY_PRODUCT_DEPENDENCIES: 'errors.categoryProductDependencies',
  CATALOG_CATEGORY_DELETE_CHANGED: 'errors.categoryDeleteChanged',
  CATALOG_CATEGORY_PRODUCT_PERMISSION: 'errors.categoryProductPermission',
  CATALOG_CATEGORY_DELETE_REQUIRES_ARCHIVE: 'errors.categoryDeleteRequiresArchive',
  CATALOG_CATEGORY_PROTECTED: 'protectedCannotEdit',
  CATALOG_CATEGORY_RESTORE_REQUIRED: 'errors.categoryRestoreRequired',
  AUTH_REQUIRED: 'errors.accessDenied',
  CATALOG_OPERATION_BUSY: 'errors.categoryBusy',
  BUSY: 'errors.categoryBusy',
  RATE_LIMITED: 'errors.categoryBusy',
  CATALOG_CATEGORY_NOT_FOUND: 'errors.categoryNotFound',
  CATALOG_CATEGORY_LOCKED_OR_CONFLICT: 'errors.categoryLocked',
  CATALOG_CATEGORY_PARENT_INACTIVE: 'errors.parentInactive',
  CATALOG_CATEGORY_CYCLE_OR_DEPTH: 'errors.categoryCycle',
  CATALOG_CATEGORY_DEPTH_EXCEEDED: 'errors.categoryDepth',
  CATALOG_CATEGORY_TREE_CONFLICT: 'errors.categoryTreeConflict',
  CATALOG_CATEGORY_IN_USE: 'errors.categoryInUse',
  CATALOG_BRAND_NOT_FOUND: 'errors.brandNotFound',
  CATALOG_BRAND_LOCKED_OR_CONFLICT: 'errors.brandLocked',
  CATALOG_BRAND_IN_USE: 'errors.brandInUse',
  CATALOG_UNIT_NOT_FOUND: 'errors.unitNotFound',
  CATALOG_UNIT_READ_ONLY: 'errors.unitReadOnly',
  CATALOG_UNIT_IN_USE: 'errors.unitInUse',
  CATALOG_GLOBAL_UNIT_CODE_RESERVED: 'errors.globalCodeReserved',
  ACCESS_DENIED: 'errors.accessDenied'
}

export function catalogErrorKey(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : ''

  for (const [code, key] of Object.entries(ERROR_CODES)) {
    if (
      message === code ||
      message.split(/[^A-Z0-9_]+/).includes(code)
    ) {
      return key
    }
  }

  return 'errors.unknown'
}

export interface CatalogListState<T, Q extends CatalogListRequest> {
  readonly items: readonly T[]
  readonly total: number
  readonly query: Q
  readonly loading: boolean
  readonly error: string | null
  readonly setQuery: Dispatch<SetStateAction<Q>>
  readonly refresh: () => void
}

export function useCatalogList<T, Q extends CatalogListRequest>(
  method: string,
  initialQuery: Q,
  identityKey: string
): CatalogListState<T, Q> {
  const [query, setQuery] = useState<Q>(() => initialQuery)
  const [items, setItems] = useState<readonly T[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)

  const identityRef = useRef(identityKey)

  const refresh = useCallback((): void => {
    setRevision((current) => current + 1)
  }, [])

  useEffect(() => {
    if (identityRef.current !== identityKey) {
      identityRef.current = identityKey
      setItems([])
      setTotal(0)
    }

    let cancelled = false

    setLoading(true)
    setError(null)

    void (async (): Promise<void> => {
      try {
        const result = await invoke<CatalogListResult<T>>(method, query)

        if (cancelled) return

        if (
          !result ||
          !Array.isArray(result.items) ||
          !Number.isSafeInteger(result.total) ||
          result.total < 0 ||
          result.page !== query.page ||
          result.pageSize !== query.pageSize
        ) {
          throw new Error('INVALID_CATALOG_RESPONSE')
        }

        setItems(result.items)
        setTotal(result.total)
      } catch (caught: unknown) {
        if (cancelled) return

        setItems([])
        setTotal(0)
        setError(catalogErrorKey(caught))
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [method, query, identityKey, revision])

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

export interface CatalogMutationState {
  readonly saving: boolean
  readonly error: string | null
  readonly clearError: () => void
  readonly execute: <T>(operation: () => Promise<T>) => Promise<T>
}

export function useCatalogMutation(onCompleted: () => void): CatalogMutationState {
  const busyRef = useRef(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const clearError = useCallback((): void => {
    setError(null)
  }, [])

  const execute = useCallback(
    async <T,>(operation: () => Promise<T>): Promise<T> => {
      if (busyRef.current) {
        throw new Error('CATALOG_OPERATION_BUSY')
      }

      busyRef.current = true
      setSaving(true)
      setError(null)

      try {
        const result = await operation()

        onCompleted()

        return result
      } catch (caught: unknown) {
        setError(catalogErrorKey(caught))
        throw caught
      } finally {
        busyRef.current = false
        setSaving(false)
      }
    },
    [onCompleted]
  )

  return {
    saving,
    error,
    clearError,
    execute
  }
}

export const CATALOG_DEFAULT_PAGE_SIZE = 25

export const CATALOG_DEFAULT_QUERY: CatalogListRequest = {
  page: 1,
  pageSize: CATALOG_DEFAULT_PAGE_SIZE,
  search: '',
  status: 'ACTIVE'
}

export function useCatalogCodePreview(
  kind: 'brands',
  enabled: boolean,
  identityKey: string
) {
  const [state, setState] = useState<{
    code: string | null
    error: string | null
  }>({
    code: null,
    error: null
  })

  const [revision, setRevision] = useState(0)

  const retry = useCallback(() => {
    setRevision((current) => current + 1)
  }, [])

  useEffect(() => {
    let cancelled = false

    setState({ code: null, error: null })

    if (enabled) {
      void catalogApi[kind]
        .nextCode()
        .then((code) => {
          if (cancelled) return

          if (
            typeof code !== 'string' ||
            !/^BRD-[0-9]{6,36}$/.test(code)
          ) {
            throw new Error('INVALID_CATALOG_RESPONSE')
          }

          setState({
            code,
            error: null
          })
        })
        .catch((error: unknown) => {
          if (!cancelled) {
            setState({
              code: null,
              error: catalogErrorKey(error)
            })
          }
        })
    }

    return () => {
      cancelled = true
    }
  }, [kind, enabled, identityKey, revision])

  return {
    ...state,
    retry
  }
}
function validCategoryRow(row: CatalogCategory): boolean {
  return !!row && typeof row.id === 'string' && typeof row.name === 'string' && typeof row.code === 'string' &&
    (row.description === null || typeof row.description === 'string') &&
    (row.descriptionNeedsReview === undefined || typeof row.descriptionNeedsReview === 'boolean') &&
    (row.status === 'ACTIVE' || row.status === 'INACTIVE' || row.status === 'ARCHIVED') &&
    Number.isSafeInteger(row.version) && row.version > 0 &&
    Number.isSafeInteger(row.productCount) && row.productCount >= 0 &&
    Number.isSafeInteger(row.childCount) && row.childCount >= 0 &&
    typeof row.isFeatured === 'boolean' && typeof row.isSystemProtected === 'boolean' &&
    typeof row.createdAt === 'string' && typeof row.updatedAt === 'string'
}

interface CategorySnapshot {
  identityKey: string
  query: CatalogCategoryListRequest
  result: CatalogListResult<CatalogCategory> | null
  revision: number
  error: string | null
}

export function useCategoryList(
  pageSize: number,
  identityKey: string
): CatalogListState<CatalogCategory, CatalogCategoryListRequest> {
  const [query, setQuery] = useState<CatalogCategoryListRequest>(() => ({
    page: 1, pageSize, search: '', status: 'ALL'
  }))
  const [revision, setRevision] = useState(0)
  const [snapshot, setSnapshot] = useState<CategorySnapshot | null>(null)
  const securityEpoch = useRef(0)
  const pendingRefresh = useRef<ReturnType<typeof setTimeout> | null>(null)
  const refresh = useCallback(() => {
    if (pendingRefresh.current !== null) {
      clearTimeout(pendingRefresh.current)
      pendingRefresh.current = null
    }
    setRevision((current) => current + 1)
  }, [])
  const scheduleRefresh = useCallback(() => {
    if (pendingRefresh.current !== null) clearTimeout(pendingRefresh.current)
    pendingRefresh.current = setTimeout(() => {
      pendingRefresh.current = null
      refresh()
    }, 80)
  }, [refresh])

  useEffect(() => {
    const unsubscribe = window.api.businessEvents.subscribe((event) => {
      if (event.topics.some((topic) => topic === '*' || topic === 'auth' || topic === 'permissions' || topic === 'license')) {
        securityEpoch.current += 1
        setSnapshot(null)
        refresh()
      } else if (event.topics.some((topic) => topic === 'catalog' || topic === 'products')) {
        scheduleRefresh()
      }
    })
    return () => {
      unsubscribe()
      if (pendingRefresh.current !== null) {
        clearTimeout(pendingRefresh.current)
        pendingRefresh.current = null
      }
    }
  }, [identityKey, refresh, scheduleRefresh])

  useEffect(() => {
    setQuery((current) => current.pageSize === pageSize ? current : { ...current, page: 1, pageSize })
  }, [pageSize])

  useEffect(() => {
    let cancelled = false
    const epoch = securityEpoch.current
    void catalogApi.categories.list(query).then((result) => {
      if (cancelled || epoch !== securityEpoch.current) return
      if (!result || !Array.isArray(result.items) || !Number.isSafeInteger(result.total) ||
          result.total < 0 || result.page !== query.page || result.pageSize !== query.pageSize ||
          result.items.length > query.pageSize || !result.items.every(validCategoryRow)) {
        throw new Error('INVALID_CATALOG_RESPONSE')
      }
      const lastPage = Math.max(1, Math.ceil(result.total / query.pageSize))
      if (query.page > lastPage) {
        setQuery((current) => current === query ? { ...current, page: lastPage } : current)
        return
      }
      setSnapshot({ identityKey, query, result, revision, error: null })
    }).catch((error: unknown) => {
      if (!cancelled && epoch === securityEpoch.current) {
        setSnapshot({ identityKey, query, result: null, revision, error: catalogErrorKey(error) })
      }
    })
    return () => { cancelled = true }
  }, [identityKey, query, revision])

  const current = snapshot?.identityKey === identityKey && snapshot.query === query ? snapshot : null
  return {
    items: current?.result?.items ?? [],
    total: current?.result?.total ?? 0,
    query,
    loading: current?.revision !== revision,
    error: current?.revision === revision ? current.error : null,
    setQuery,
    refresh
  }
}
