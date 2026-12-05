// src/renderer/src/features/warehouses/hooks/useWarehouseResources.ts
import { useCallback, useEffect, useRef, useState } from 'react'
import { ALL_BUSINESS_TOPICS } from '../../../../../shared/contracts/business-events/business-events'

const SECURITY_TOPICS = new Set([ALL_BUSINESS_TOPICS, 'auth', 'permissions', 'license'])
const WAREHOUSE_TOPICS = new Set(['warehouses', 'inventory', 'settings', 'branches', 'organization'])

export interface WarehousePageResult<T> {
  readonly items: readonly T[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
}

export interface WarehousePageState<T> {
  readonly items: readonly T[]
  readonly total: number
  readonly loading: boolean
  readonly error: string | null
  readonly refresh: () => void
}

export interface WarehouseDetailState<T> {
  readonly record: T | null
  readonly loading: boolean
  readonly error: string | null
  readonly refresh: () => void
}

export interface WarehouseMutationState {
  readonly saving: boolean
  readonly error: string | null
  readonly clearError: () => void

  readonly execute: <T>(operation: () => Promise<T>) => Promise<T>
}

export interface WarehouseQueryBase {
  readonly page: number
  readonly pageSize: number
}

const knownErrors = [
  'INVALID_REQUEST',
  'INVALID_PAYLOAD',
  'METHOD_NOT_FOUND',
  'ACCESS_DENIED',
  'AUTH_REQUIRED',
  'SETUP_REQUIRED',
  'CONFLICT',
  'RATE_LIMITED',
  'BUSY',
  'UNAVAILABLE',
  'LICENSE_UNAVAILABLE',
  'INTERNAL_ERROR',
  'NOT_FOUND'
] as const

export function warehouseErrorKey(error: unknown): string {
  const raw = typeof error === 'object' && error !== null && 'code' in error ? error.code : null

  const message = error instanceof Error ? error.message : ''

  for (const code of knownErrors) {
    if (raw === code || message === code || message.includes(`[${code}]`)) {
      return `errors.${code}`
    }
  }

  return 'errors.INTERNAL_ERROR'
}

export function warehouseRpc<T>(method: string, request: unknown): Promise<T> {
  return window.api.rpc.invoke<T>(method, request)
}

function isValidPage<
  T extends {
    readonly id: string
    readonly version: number
  }
>(
  response: WarehousePageResult<T>,
  request: WarehouseQueryBase,
  verify: (row: T) => boolean
): boolean {
  return (
    response !== null &&
    typeof response === 'object' &&
    Array.isArray(response.items) &&
    Number.isSafeInteger(response.total) &&
    response.total >= 0 &&
    response.page === request.page &&
    response.pageSize === request.pageSize &&
    response.items.length <= request.pageSize &&
    response.items.length <= response.total &&
    response.items.every(
      (row) =>
        row !== null &&
        typeof row === 'object' &&
        typeof row.id === 'string' &&
        row.id.length > 0 &&
        Number.isSafeInteger(row.version) &&
        row.version >= 1 &&
        verify(row)
    ) &&
    new Set(response.items.map((row) => row.id)).size === response.items.length
  )
}

interface ReadSnapshot<T> {
  readonly scopeKey: string
  readonly requestKey: string
  readonly value: T
  readonly error: string | null
  readonly loading: boolean
}

function useScopedRead<T>(
  scopeKey: string | null,
  load: () => Promise<T>,
  empty: T,
  revision: number
) {
  const [snapshot, setSnapshot] = useState<ReadSnapshot<T> | null>(null)

  const [generation, setGeneration] = useState(0)

  const epoch = useRef(0)
  const refresh = useCallback(() => {
    epoch.current++
    setGeneration((n) => n + 1)
  }, [])

  useEffect(() => {
    if (scopeKey === null) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const unsubscribe = window.api?.businessEvents?.subscribe(({ topics }) => {
      if (topics.some((topic) => SECURITY_TOPICS.has(topic))) {
        if (timer !== undefined) clearTimeout(timer)
        timer = undefined
        setSnapshot(null)
        refresh()
      } else if (topics.some((topic) => WAREHOUSE_TOPICS.has(topic))) {
        epoch.current++
        if (timer === undefined) {
          timer = setTimeout(() => {
            timer = undefined
            refresh()
          }, 100)
        }
      }
    })
    return () => {
      if (timer !== undefined) clearTimeout(timer)
      unsubscribe?.()
    }
  }, [scopeKey, refresh])

  const requestKey = JSON.stringify([scopeKey, revision, generation])

  const loader = useRef(load)

  const emptyRef = useRef(empty)

  loader.current = load
  emptyRef.current = empty

  useEffect(() => {
    if (scopeKey === null) {
      setSnapshot(null)
      return
    }

    let active = true
    const startedAt = epoch.current

    const fallback = emptyRef.current

    const run = loader.current

    setSnapshot((old) => ({
      scopeKey,
      requestKey,

      value: old?.scopeKey === scopeKey && !old.error ? old.value : fallback,

      loading: true,
      error: null
    }))

    void Promise.resolve()
      .then(run)
      .then((value) => {
        if (active && startedAt === epoch.current) {
          setSnapshot({
            scopeKey,
            requestKey,
            value,
            error: null,
            loading: false
          })
        }
      })
      .catch((error: unknown) => {
        if (active && startedAt === epoch.current) {
          setSnapshot({
            scopeKey,
            requestKey,
            value: fallback,

            error: warehouseErrorKey(error),

            loading: false
          })
        }
      })

    return () => {
      active = false
    }
  }, [scopeKey, requestKey])

  const same = scopeKey !== null && snapshot?.scopeKey === scopeKey

  return {
    value: same && !snapshot.error ? snapshot.value : empty,

    error: same && snapshot.requestKey === requestKey ? snapshot.error : null,

    loading: scopeKey !== null && (!same || snapshot.requestKey !== requestKey || snapshot.loading),

    refresh
  }
}

export function useWarehousePage<
  T extends {
    readonly id: string
    readonly version: number
  },
  Q extends WarehouseQueryBase
>(
  identityKey: string,
  request: Q | null,

  fetchPage: (query: Q) => Promise<WarehousePageResult<T>>,

  verifyRecord: (row: T, query: Q) => boolean,

  revision = 0
): WarehousePageState<T> {
  const scopeKey = request === null ? null : JSON.stringify([identityKey, request])

  const result = useScopedRead(
    scopeKey,

    async () => {
      if (!request) {
        throw new Error('INVALID_REQUEST')
      }

      const response = await fetchPage(request)

      if (
        !isValidPage(
          response,
          request,

          (row) =>
            (!('tenantId' in row) || row.tenantId === identityKey.split(':')[0]) &&
            verifyRecord(row, request)
        )
      ) {
        throw new Error('INTERNAL_ERROR')
      }

      return {
        items: response.items,
        total: response.total
      }
    },

    {
      items: [] as readonly T[],
      total: 0
    },

    revision
  )

  return {
    ...result.value,
    loading: result.loading,
    error: result.error,
    refresh: result.refresh
  }
}

export function useWarehouseDetail<
  T extends {
    readonly id: string
  }
>(
  identityKey: string,
  resourceId: string | null,

  fetchRecord: (id: string) => Promise<T | null>,

  verifyRecord: (record: T) => boolean,

  revision = 0
): WarehouseDetailState<T> {
  const result = useScopedRead<T | null>(
    resourceId === null ? null : JSON.stringify([identityKey, resourceId]),

    async () => {
      if (!resourceId) {
        throw new Error('INVALID_REQUEST')
      }

      const row = await fetchRecord(resourceId)

      if (!row) {
        throw new Error('NOT_FOUND')
      }

      if (row.id !== resourceId ||
          ('tenantId' in row && row.tenantId !== identityKey.split(':')[0]) ||
          !verifyRecord(row)) {
        throw new Error('INTERNAL_ERROR')
      }

      return row
    },

    null,
    revision
  )

  return {
    record: result.value,
    loading: result.loading,
    error: result.error,
    refresh: result.refresh
  }
}

export function useWarehouseMutation(onSuccess?: () => void): WarehouseMutationState {
  const busy = useRef(false)

  const mounted = useRef(false)

  const callback = useRef(onSuccess)

  callback.current = onSuccess

  const [saving, setSaving] = useState(false)

  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  const clearError = useCallback(() => setError(null), [])

  const execute = useCallback(async <T>(operation: () => Promise<T>): Promise<T> => {
    if (busy.current) {
      throw new Error('BUSY')
    }

    busy.current = true

    setSaving(true)
    setError(null)

    try {
      const result = await operation()

      if (mounted.current) {
        callback.current?.()
      }

      return result
    } catch (caught: unknown) {
      if (mounted.current) {
        setError(warehouseErrorKey(caught))
      }

      throw caught
    } finally {
      busy.current = false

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
