// src/renderer/src/features/parties/hooks/useParties.ts

import { useCallback, useEffect, useRef, useState } from 'react'

import type { Dispatch, SetStateAction } from 'react'

import { PARTIES_METHODS } from '../../../../../shared/contracts/parties'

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
    return window.api.rpc.invoke<PartyListResult>(
      PARTIES_METHODS.LIST,
      Object.fromEntries(Object.entries(request).filter(([, value]) => value !== undefined))
    )
  },

  get(request: PartyIdRequest): Promise<PartyRecord | null> {
    return window.api.rpc.invoke<PartyRecord | null>(PARTIES_METHODS.GET, request)
  },

  nextCode(): Promise<string> {
    return window.api.rpc.invoke<string>(PARTIES_METHODS.NEXT_CODE, null)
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
  status: 'ALL',
  role: 'ALL'
}

const RPC_ERRORS = new Set([
  'INVALID_REQUEST',
  'METHOD_NOT_FOUND',
  'INVALID_PAYLOAD',
  'ACCESS_DENIED',
  'AUTH_REQUIRED',
  'SETUP_REQUIRED',
  'CONFLICT',
  'RATE_LIMITED',
  'BUSY',
  'UNAVAILABLE',
  'INTERNAL_ERROR'
])

function extractErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    if ('code' in error && typeof error.code === 'string' && RPC_ERRORS.has(error.code)) {
      return error.code
    }

    if ('message' in error && typeof error.message === 'string') {
      const tokens = error.message.split(/[^A-Z0-9_]+/)

      for (const token of tokens) {
        if (RPC_ERRORS.has(token)) {
          return token
        }
      }
    }
  }

  if (typeof error === 'string' && RPC_ERRORS.has(error)) {
    return error
  }

  return 'INTERNAL_ERROR'
}

export function partiesErrorKey(error: unknown): string {
  return `errors.${extractErrorCode(error)}`
}

function validListResult(value: PartyListResult, query: PartyListRequest): boolean {
  return (
    value !== null &&
    typeof value === 'object' &&
    Array.isArray(value.items) &&
    value.items.every(
      (item) =>
        item !== null &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.code === 'string' &&
        typeof item.displayName === 'string' &&
        Number.isSafeInteger(item.version)
    ) &&
    Number.isSafeInteger(value.total) &&
    value.total >= 0 &&
    value.page === query.page &&
    value.pageSize === query.pageSize &&
    value.items.length <= query.pageSize
  )
}

export interface PartiesListState {
  readonly items: readonly PartyRecord[]
  readonly total: number
  readonly query: PartyListRequest
  readonly loading: boolean
  readonly refreshing: boolean
  readonly error: string | null

  readonly setQuery: Dispatch<SetStateAction<PartyListRequest>>

  readonly refresh: () => void
}

interface PartyListSnapshot {
  readonly key: string
  readonly items: readonly PartyRecord[]
  readonly total: number
  readonly loaded: boolean
  readonly pending: boolean
  readonly error: string | null
}

export function useParties(
  identityKey: string,
  initialQuery: PartyListRequest = DEFAULT_PARTY_QUERY
): PartiesListState {
  const [query, setQuery] = useState<PartyListRequest>(() => ({ ...initialQuery }))

  const [snapshot, setSnapshot] = useState<PartyListSnapshot | null>(null)

  const [revision, setRevision] = useState(0)

  const key = JSON.stringify([identityKey, query])

  const refresh = useCallback((): void => {
    setRevision((previous) => previous + 1)
  }, [])

  useEffect(() => {
    let cancelled = false

    setSnapshot((previous) => {
      if (previous?.key === key && previous.loaded) {
        return {
          ...previous,
          pending: true,
          error: null
        }
      }

      return {
        key,
        items: [],
        total: 0,
        loaded: false,
        pending: true,
        error: null
      }
    })

    void partiesApi
      .list(query)
      .then((result) => {
        if (cancelled) return

        if (!validListResult(result, query)) {
          throw new Error('INVALID_PARTIES_RESPONSE')
        }

        setSnapshot({
          key,
          items: result.items,
          total: result.total,
          loaded: true,
          pending: false,
          error: null
        })
      })
      .catch((caught: unknown) => {
        if (cancelled) return

        const errorCode = extractErrorCode(caught)

        const mustClear =
          errorCode === 'ACCESS_DENIED' ||
          errorCode === 'AUTH_REQUIRED' ||
          errorCode === 'SETUP_REQUIRED'

        setSnapshot((previous) => {
          const keep = !mustClear && previous?.key === key && previous.loaded

          return {
            key,

            items: keep ? previous.items : [],

            total: keep ? previous.total : 0,

            loaded: Boolean(keep),
            pending: false,
            error: partiesErrorKey(caught)
          }
        })
      })

    return () => {
      cancelled = true
    }
  }, [key, query, revision])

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

  const clearError = useCallback((): void => {
    setError(null)
  }, [])

  const execute = useCallback(async <T>(operation: () => Promise<T>): Promise<T> => {
    if (busy.current) {
      throw new Error('BUSY')
    }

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

  return {
    saving,
    error,
    clearError,
    execute
  }
}
