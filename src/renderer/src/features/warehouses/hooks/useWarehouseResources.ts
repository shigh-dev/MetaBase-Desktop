import { useCallback, useEffect, useRef, useState } from 'react'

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
  'INVALID_REQUEST', 'INVALID_PAYLOAD', 'METHOD_NOT_FOUND',
  'ACCESS_DENIED', 'AUTH_REQUIRED', 'SETUP_REQUIRED',
  'CONFLICT', 'RATE_LIMITED', 'BUSY', 'UNAVAILABLE',
  'LICENSE_UNAVAILABLE', 'INTERNAL_ERROR'
] as const

export function warehouseErrorKey(error: unknown): string {
  const rawCode = typeof error === 'object' && error !== null && 'code' in error
    ? error.code : null
  const message = error instanceof Error ? error.message : ''
  for (const code of knownErrors) {
    if (rawCode === code || message === code || message.includes(`[${code}]`)) {
      return `errors.${code}`
    }
  }
  return 'errors.INTERNAL_ERROR'
}

export function warehouseRpc<T>(method: string, request: unknown): Promise<T> {
  return window.api.rpc.invoke<T>(method, request)
}

function isValidPage<T extends { readonly id: string; readonly version: number }>(
  response: WarehousePageResult<T>,
  request: WarehouseQueryBase,
  verify: (record: T) => boolean
): boolean {
  return response !== null && typeof response === 'object' &&
    Array.isArray(response.items) &&
    Number.isSafeInteger(response.total) && response.total >= 0 &&
    response.page === request.page && response.pageSize === request.pageSize &&
    response.items.length <= request.pageSize &&
    response.items.every((record) =>
      record !== null && typeof record === 'object' &&
      typeof record.id === 'string' && record.id.length > 0 &&
      Number.isSafeInteger(record.version) && record.version >= 1 &&
      verify(record))
}

export function useWarehousePage<
  T extends { readonly id: string; readonly version: number },
  Q extends WarehouseQueryBase
>(
  identityKey: string,
  request: Q | null,
  fetchPage: (query: Q) => Promise<WarehousePageResult<T>>,
  verifyRecord: (row: T, query: Q) => boolean,
  revision = 0
): WarehousePageState<T> {
  const [snapshot, setSnapshot] = useState<{
    readonly key: string
    readonly items: readonly T[]
    readonly total: number
    readonly error: string | null
    readonly loading: boolean
  }>({ key: '', items: [], total: 0, error: null, loading: false })
  const [generation, setGeneration] = useState(0)
  const refresh = useCallback(() => setGeneration((v) => v + 1), [])
  const queryKey = request ? JSON.stringify(request) : ''
  const key = `${identityKey}:${queryKey}:${revision}:${generation}`
  const fetchRef = useRef(fetchPage)
  const verifyRef = useRef(verifyRecord)
  fetchRef.current = fetchPage
  verifyRef.current = verifyRecord

  useEffect(() => {
    if (!queryKey) return
    let active = true
    const query = JSON.parse(queryKey) as Q
    setSnapshot({ key, items: [], total: 0, error: null, loading: true })
    void fetchRef.current(query).then((result) => {
      if (!active) return
      if (!isValidPage(result, query, (row) => verifyRef.current(row, query))) {
        throw new Error('INVALID_WAREHOUSE_PAGE_RESPONSE')
      }
      setSnapshot({ key, items: result.items, total: result.total, error: null, loading: false })
    }).catch((error: unknown) => {
      if (active) {
        setSnapshot({ key, items: [], total: 0, error: warehouseErrorKey(error), loading: false })
      }
    })
    return () => { active = false }
  }, [key, queryKey])

  if (!request) return { items: [], total: 0, loading: false, error: null, refresh }
  if (snapshot.key !== key) {
    return { items: [], total: 0, loading: true, error: null, refresh }
  }
  return {
    items: snapshot.items,
    total: snapshot.total,
    loading: snapshot.loading,
    error: snapshot.error,
    refresh
  }
}

export function useWarehouseDetail<T extends { readonly id: string }>(
  identityKey: string,
  resourceId: string | null,
  fetchRecord: (id: string) => Promise<T | null>,
  verifyRecord: (record: T) => boolean,
  revision = 0
): WarehouseDetailState<T> {
  const [snapshot, setSnapshot] = useState<{
    readonly key: string
    readonly record: T | null
    readonly error: string | null
    readonly loading: boolean
  }>({ key: '', record: null, error: null, loading: false })
  const [generation, setGeneration] = useState(0)
  const refresh = useCallback(() => setGeneration((v) => v + 1), [])
  const key = `${identityKey}:${resourceId ?? ''}:${revision}:${generation}`
  const fetchRef = useRef(fetchRecord)
  const verifyRef = useRef(verifyRecord)
  fetchRef.current = fetchRecord
  verifyRef.current = verifyRecord

  useEffect(() => {
    if (!resourceId) return
    let active = true
    setSnapshot({ key, record: null, loading: true, error: null })
    void fetchRef.current(resourceId).then((record) => {
      if (!active) return
      if (record && (record.id !== resourceId || !verifyRef.current(record))) {
        throw new Error('INVALID_WAREHOUSE_DETAIL_RESPONSE')
      }
      setSnapshot({ key, record, error: record ? null : 'errors.NOT_FOUND', loading: false })
    }).catch((error: unknown) => {
      if (active) {
        setSnapshot({ key, record: null, error: warehouseErrorKey(error), loading: false })
      }
    })
    return () => { active = false }
  }, [key, resourceId])

  if (!resourceId) return { record: null, loading: false, error: null, refresh }
  if (snapshot.key !== key) return { record: null, loading: true, error: null, refresh }
  return { record: snapshot.record, loading: snapshot.loading, error: snapshot.error, refresh }
}

export function useWarehouseMutation(onSuccess?: () => void): WarehouseMutationState {
  const busy = useRef(false)
  const callbackRef = useRef(onSuccess)
  callbackRef.current = onSuccess
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const clearError = useCallback(() => setError(null), [])
  const execute = useCallback(async <T,>(operation: () => Promise<T>): Promise<T> => {
    if (busy.current) throw new Error('BUSY')
    busy.current = true
    setSaving(true)
    setError(null)
    try {
      const result = await operation()
      callbackRef.current?.()
      return result
    } catch (caught: unknown) {
      setError(warehouseErrorKey(caught))
      throw caught
    } finally {
      busy.current = false
      setSaving(false)
    }
  }, [])
  return { saving, error, clearError, execute }
}
