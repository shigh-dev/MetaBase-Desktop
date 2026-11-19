import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import {
  PARTIES_METHODS
} from '../../../../../shared/contracts/parties'
import type {
  CreatePartyRequest,
  PartyIdRequest,
  PartyListRequest,
  PartyListResult,
  PartyRecord,
  PartyStatusRequest,
  UpdatePartyRequest
} from '../../../../../shared/contracts/parties'

export const partiesApi = {
  list(request: PartyListRequest): Promise<PartyListResult> {
    return window.api.rpc.invoke<PartyListResult>(PARTIES_METHODS.LIST, request)
  },
  get(request: PartyIdRequest): Promise<PartyRecord | null> {
    return window.api.rpc.invoke<PartyRecord | null>(PARTIES_METHODS.GET, request)
  },
  create(request: CreatePartyRequest): Promise<PartyRecord> {
    return window.api.rpc.invoke<PartyRecord>(PARTIES_METHODS.CREATE, request)
  },
  update(request: UpdatePartyRequest): Promise<PartyRecord> {
    return window.api.rpc.invoke<PartyRecord>(PARTIES_METHODS.UPDATE, request)
  },
  changeStatus(request: PartyStatusRequest): Promise<PartyRecord> {
    return window.api.rpc.invoke<PartyRecord>(PARTIES_METHODS.STATUS, request)
  }
} as const

export const DEFAULT_PARTY_QUERY: PartyListRequest = {
  page: 1,
  pageSize: 25,
  search: '',
  type: 'ALL',
  status: 'ALL'
}

const RPC_ERRORS = new Set([
  'INVALID_REQUEST', 'METHOD_NOT_FOUND', 'INVALID_PAYLOAD',
  'ACCESS_DENIED', 'AUTH_REQUIRED', 'SETUP_REQUIRED', 'CONFLICT',
  'RATE_LIMITED', 'BUSY', 'UNAVAILABLE', 'INTERNAL_ERROR'
])

export function partiesErrorKey(error: unknown): string {
  const code = (() => {
    if (typeof error === 'object' && error !== null && 'code' in error) {
      const candidate = error.code
      if (typeof candidate === 'string' && RPC_ERRORS.has(candidate)) return candidate
    }
    if (error instanceof Error) {
      for (const candidate of RPC_ERRORS) {
        if (error.message === candidate || error.message.includes(candidate)) return candidate
      }
    }
    return 'INTERNAL_ERROR'
  })()
  return `errors.${code}`
}

function validListResult(value: PartyListResult, query: PartyListRequest): boolean {
  return value !== null && typeof value === 'object' &&
    Array.isArray(value.items) &&
    value.items.every((item) =>
      item !== null && typeof item === 'object' &&
      typeof item.id === 'string' &&
      typeof item.code === 'string' &&
      typeof item.displayName === 'string' &&
      Number.isSafeInteger(item.version)
    ) &&
    Number.isSafeInteger(value.total) && value.total >= 0 &&
    value.page === query.page && value.pageSize === query.pageSize
}

export interface PartiesListState {
  readonly items: readonly PartyRecord[]
  readonly total: number
  readonly query: PartyListRequest
  readonly loading: boolean
  readonly error: string | null
  readonly setQuery: Dispatch<SetStateAction<PartyListRequest>>
  readonly refresh: () => void
}

export function useParties(
  identityKey: string,
  initialQuery: PartyListRequest = DEFAULT_PARTY_QUERY
): PartiesListState {
  const [query, setQuery] = useState<PartyListRequest>(() => ({ ...initialQuery }))
  const [items, setItems] = useState<readonly PartyRecord[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)

  const refresh = useCallback(() => setRevision((previous) => previous + 1), [])

  useEffect(() => {
    let cancelled = false
    setItems([])
    setTotal(0)
    setError(null)
    setLoading(true)

    void partiesApi.list(query).then((result) => {
      if (cancelled) return
      if (!validListResult(result, query)) throw new Error('INVALID_PARTIES_RESPONSE')
      setItems(result.items)
      setTotal(result.total)
    }).catch((caught: unknown) => {
      if (!cancelled) {
        setItems([])
        setTotal(0)
        setError(partiesErrorKey(caught))
      }
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })

    return () => { cancelled = true }
  }, [identityKey, query, revision])

  return { items, total, query, loading, error, setQuery, refresh }
}

export interface PartyMutationState {
  readonly saving: boolean
  readonly error: string | null
  readonly clearError: () => void
  readonly execute: <T>(operation: () => Promise<T>) => Promise<T>
}

export function usePartyMutation(onCompleted?: () => void): PartyMutationState {
  const busy = useRef(false)
  const completed = useRef(onCompleted)
  completed.current = onCompleted
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const clearError = useCallback(() => setError(null), [])
  const execute = useCallback(async <T,>(operation: () => Promise<T>): Promise<T> => {
    if (busy.current) throw new Error('PARTY_MUTATION_BUSY')
    busy.current = true
    setSaving(true)
    setError(null)
    try {
      const result = await operation()
      completed.current?.()
      return result
    } catch (caught: unknown) {
      setError(partiesErrorKey(caught))
      throw caught
    } finally {
      busy.current = false
      setSaving(false)
    }
  }, [])

  return { saving, error, clearError, execute }
}
