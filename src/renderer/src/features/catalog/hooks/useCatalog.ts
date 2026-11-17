// src/renderer/src/features/catalog/hooks/useCatalog.ts

import {
  useCallback,
  useEffect,
  useRef,
  useState
} from 'react'

import type {
  Dispatch,
  SetStateAction
} from 'react'

import {
  CATALOG_METHODS
} from '../../../../../shared/contracts/catalog'

import type {
  CatalogBrand,
  CatalogBrandCreateRequest,
  CatalogBrandUpdateRequest,
  CatalogCategory,
  CatalogCategoryCreateRequest,
  CatalogCategoryListRequest,
  CatalogCategoryUpdateRequest,
  CatalogIdRequest,
  CatalogListRequest,
  CatalogListResult,
  CatalogStatusRequest,
  CatalogUnit,
  CatalogUnitCreateRequest,
  CatalogUnitListRequest,
  CatalogUnitUpdateRequest
} from '../../../../../shared/contracts/catalog'

function invoke<T>(
  method: string,
  payload: unknown
): Promise<T> {
  return window.api.rpc.invoke<T>(
    method,
    payload
  )
}

export const catalogApi = {
  categories: {
    list(
      request: CatalogCategoryListRequest
    ): Promise<CatalogListResult<CatalogCategory>> {
      return invoke(
        CATALOG_METHODS.CATEGORIES_LIST,
        request
      )
    },

    get(
      request: CatalogIdRequest
    ): Promise<CatalogCategory> {
      return invoke(
        CATALOG_METHODS.CATEGORIES_GET,
        request
      )
    },

    create(
      request: CatalogCategoryCreateRequest
    ): Promise<CatalogCategory> {
      return invoke(
        CATALOG_METHODS.CATEGORIES_CREATE,
        request
      )
    },

    update(
      request: CatalogCategoryUpdateRequest
    ): Promise<CatalogCategory> {
      return invoke(
        CATALOG_METHODS.CATEGORIES_UPDATE,
        request
      )
    },

    changeStatus(
      request: CatalogStatusRequest
    ): Promise<CatalogCategory> {
      return invoke(
        CATALOG_METHODS.CATEGORIES_STATUS,
        request
      )
    }
  },

  brands: {
    list(
      request: CatalogListRequest
    ): Promise<CatalogListResult<CatalogBrand>> {
      return invoke(
        CATALOG_METHODS.BRANDS_LIST,
        request
      )
    },

    get(
      request: CatalogIdRequest
    ): Promise<CatalogBrand> {
      return invoke(
        CATALOG_METHODS.BRANDS_GET,
        request
      )
    },

    create(
      request: CatalogBrandCreateRequest
    ): Promise<CatalogBrand> {
      return invoke(
        CATALOG_METHODS.BRANDS_CREATE,
        request
      )
    },

    update(
      request: CatalogBrandUpdateRequest
    ): Promise<CatalogBrand> {
      return invoke(
        CATALOG_METHODS.BRANDS_UPDATE,
        request
      )
    },

    changeStatus(
      request: CatalogStatusRequest
    ): Promise<CatalogBrand> {
      return invoke(
        CATALOG_METHODS.BRANDS_STATUS,
        request
      )
    }
  },

  units: {
    list(
      request: CatalogUnitListRequest
    ): Promise<CatalogListResult<CatalogUnit>> {
      return invoke(
        CATALOG_METHODS.UNITS_LIST,
        request
      )
    },

    get(
      request: CatalogIdRequest
    ): Promise<CatalogUnit> {
      return invoke(
        CATALOG_METHODS.UNITS_GET,
        request
      )
    },

    create(
      request: CatalogUnitCreateRequest
    ): Promise<CatalogUnit> {
      return invoke(
        CATALOG_METHODS.UNITS_CREATE,
        request
      )
    },

    update(
      request: CatalogUnitUpdateRequest
    ): Promise<CatalogUnit> {
      return invoke(
        CATALOG_METHODS.UNITS_UPDATE,
        request
      )
    },

    changeStatus(
      request: CatalogStatusRequest
    ): Promise<CatalogUnit> {
      return invoke(
        CATALOG_METHODS.UNITS_STATUS,
        request
      )
    }
  }
} as const

const ERROR_CODES: Record<string, string> = {
  CATALOG_INVALID_REQUEST: 'errors.invalidRequest',

  CATALOG_DUPLICATE_VALUE: 'errors.duplicate',

  CATALOG_CONCURRENT_MODIFICATION: 'errors.conflict',
  CATALOG_VERSION_CONFLICT: 'errors.conflict',

  CATALOG_CATEGORY_NOT_FOUND: 'errors.categoryNotFound',
  CATALOG_CATEGORY_LOCKED_OR_CONFLICT:
    'errors.categoryLocked',
  CATALOG_CATEGORY_PARENT_INACTIVE:
    'errors.parentInactive',
  CATALOG_CATEGORY_CYCLE_OR_DEPTH:
    'errors.categoryCycle',
  CATALOG_CATEGORY_DEPTH_EXCEEDED:
    'errors.categoryDepth',
  CATALOG_CATEGORY_TREE_CONFLICT:
    'errors.categoryTreeConflict',
  CATALOG_CATEGORY_IN_USE:
    'errors.categoryInUse',

  CATALOG_BRAND_NOT_FOUND:
    'errors.brandNotFound',
  CATALOG_BRAND_LOCKED_OR_CONFLICT:
    'errors.brandLocked',
  CATALOG_BRAND_IN_USE:
    'errors.brandInUse',

  CATALOG_UNIT_NOT_FOUND:
    'errors.unitNotFound',
  CATALOG_UNIT_READ_ONLY:
    'errors.unitReadOnly',
  CATALOG_UNIT_IN_USE:
    'errors.unitInUse',
  CATALOG_GLOBAL_UNIT_CODE_RESERVED:
    'errors.globalCodeReserved',

  ACCESS_DENIED: 'errors.accessDenied'
}

export function catalogErrorKey(
  error: unknown
): string {
  const message =
    error instanceof Error
      ? error.message
      : ''

  for (const [code, key] of Object.entries(ERROR_CODES)) {
    if (
      message === code ||
      message.includes(code)
    ) {
      return key
    }
  }

  return 'errors.unknown'
}

export interface CatalogListState<
  T,
  Q extends CatalogListRequest
> {
  readonly items: readonly T[]
  readonly total: number
  readonly query: Q
  readonly loading: boolean
  readonly error: string | null
  readonly setQuery: Dispatch<SetStateAction<Q>>
  readonly refresh: () => void
}

export function useCatalogList<
  T,
  Q extends CatalogListRequest
>(
  method: string,
  initialQuery: Q,
  identityKey: string
): CatalogListState<T, Q> {
  const [query, setQuery] = useState<Q>(
    () => initialQuery
  )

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
        const result =
          await invoke<CatalogListResult<T>>(
            method,
            query
          )

        if (cancelled) {
          return
        }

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
        if (cancelled) {
          return
        }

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
  }, [
    method,
    query,
    identityKey,
    revision
  ])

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
  readonly execute: <T>(
    operation: () => Promise<T>
  ) => Promise<T>
}

export function useCatalogMutation(
  onCompleted: () => void
): CatalogMutationState {
  const busyRef = useRef(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const clearError = useCallback((): void => {
    setError(null)
  }, [])

  const execute = useCallback(
    async <T,>(
      operation: () => Promise<T>
    ): Promise<T> => {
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