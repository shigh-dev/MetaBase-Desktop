// src/renderer/src/features/parties/hooks/useParties.ts

import { useCallback, useEffect, useRef, useState } from 'react'

import type { Dispatch, SetStateAction } from 'react'

import { PARTIES_METHODS, isPartyRecord, isPartyListResult } from '../../../../../shared/contracts/parties'

import type {
  CreatePartyRequest,
  PartyIdRequest,
  PartyListRequest,
  PartyListResult,
  PartyRecord,
  PartyStatusRequest,
  UpdatePartyRequest
} from '../../../../../shared/contracts/parties'

function checkedRecord(value: unknown, expectedId?: string): PartyRecord {
  if (!isPartyRecord(value) || (expectedId !== undefined && value.id !== expectedId)) {
    throw new Error('INVALID_REQUEST')
  }
  return value
}

export const partiesApi = {
  async list(request: PartyListRequest): Promise<PartyListResult> {
    const result = await window.api.rpc.invoke<unknown>(
      PARTIES_METHODS.LIST,
      Object.fromEntries(Object.entries(request).filter(([, value]) => value !== undefined))
    )
    if (!isPartyListResult(result, request)) throw new Error('INVALID_REQUEST')
    return result
  },

  async get(request: PartyIdRequest): Promise<PartyRecord | null> {
    const result = await window.api.rpc.invoke<unknown>(PARTIES_METHODS.GET, request)
    return result === null ? null : checkedRecord(result, request.partyId)
  },

  async create(request: CreatePartyRequest): Promise<PartyRecord> {
    return checkedRecord(await window.api.rpc.invoke<unknown>(PARTIES_METHODS.CREATE, request))
  },

  async update(request: UpdatePartyRequest): Promise<PartyRecord> {
    return checkedRecord(await window.api.rpc.invoke<unknown>(PARTIES_METHODS.UPDATE, request), request.partyId)
  },

  async changeStatus(request: PartyStatusRequest): Promise<PartyRecord> {
    return checkedRecord(await window.api.rpc.invoke<unknown>(PARTIES_METHODS.STATUS, request), request.partyId)
  }
} as const

export function isPartySecurityTopic(topic: string): boolean {
  return topic === '*' || topic === 'auth' || topic === 'permissions' || topic === 'license'
}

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

  const epoch = useRef(0)
  const currentKey = useRef(key)
  currentKey.current = key
  const pendingRefresh = useRef<ReturnType<typeof setTimeout> | null>(null)

  const refresh = useCallback((): void => {
    if (pendingRefresh.current !== null) clearTimeout(pendingRefresh.current)
    pendingRefresh.current = setTimeout(() => {
      pendingRefresh.current = null
      epoch.current += 1
      setRevision((previous) => previous + 1)
    }, 80)
  }, [])

  useEffect(() => {
    const unsubscribe = window.api.businessEvents.subscribe(({ topics }) => {
      if (topics.some(isPartySecurityTopic)) {
        if (pendingRefresh.current !== null) clearTimeout(pendingRefresh.current)
        pendingRefresh.current = null
        epoch.current += 1
        setSnapshot(null)
        setRevision((previous) => previous + 1)
      } else if (topics.some(topic=>['parties','accounting','payments','sales','purchasing','sales-returns','purchase-returns','refunds'].includes(topic))) {
        refresh()
      }
    })
    return () => {
      unsubscribe()
      epoch.current += 1
      if (pendingRefresh.current !== null) clearTimeout(pendingRefresh.current)
      pendingRefresh.current = null
    }
  }, [identityKey, refresh])

  useEffect(() => {
    let cancelled = false
    const expectedEpoch = epoch.current
    const current = (): boolean => !cancelled && expectedEpoch === epoch.current && currentKey.current === key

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
        if (!current()) return

        const identity: unknown = JSON.parse(identityKey)
        if (Array.isArray(identity) && typeof identity[0] === 'string' &&
            result.items.some((item) => item.tenantId !== identity[0])) {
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
      })
      .catch((caught: unknown) => {
        if (!current()) return

        const errorCode = extractErrorCode(caught)

        const mustClear =
          errorCode === 'ACCESS_DENIED' ||
          errorCode === 'AUTH_REQUIRED' ||
          errorCode === 'SETUP_REQUIRED' ||
          errorCode === 'INVALID_REQUEST' || errorCode === 'INVALID_PAYLOAD'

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
  }, [identityKey, key, query, revision])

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
  const alive = useRef(false)
  const generation = useRef(0)

  useEffect(() => {
    alive.current = true
    const unsubscribe = window.api.businessEvents.subscribe(({ topics }) => {
      if (topics.some(isPartySecurityTopic)) {
        generation.current += 1
        setError(null)
      }
    })
    return () => { alive.current = false; generation.current += 1; unsubscribe() }
  }, [])

  const completed = useRef(onCompleted)

  completed.current = onCompleted

  const [saving, setSaving] = useState(false)

  const [error, setError] = useState<string | null>(null)

  const clearError = useCallback((): void => {
    setError(null)
  }, [])

  const execute = useCallback(async <T>(operation: () => Promise<T>): Promise<T> => {
    if (!alive.current || busy.current) {
      throw new Error('BUSY')
    }

    busy.current = true
    const expected = generation.current

    setSaving(true)
    setError(null)

    try {
      const result = await operation()

      if (!alive.current || expected !== generation.current) throw new Error('AUTH_REQUIRED')
      completed.current?.()

      return result
    } catch (caught: unknown) {
      if (alive.current && expected === generation.current) setError(partiesErrorKey(caught))
      throw caught
    } finally {
      busy.current = false
      if (alive.current) setSaving(false)
    }
  }, [])

  return {
    saving,
    error,
    clearError,
    execute
  }
}
