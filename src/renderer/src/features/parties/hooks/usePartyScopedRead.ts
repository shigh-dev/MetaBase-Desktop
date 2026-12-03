// src/renderer/src/features/parties/hooks/usePartyScopedRead.ts

import { useEffect, useRef, useState } from 'react'

import { isPartySecurityTopic, partiesErrorKey } from './useParties'

interface Snapshot<T> {
  readonly key: string
  readonly value: T | null
  readonly loaded: boolean
  readonly pending: boolean
  readonly error: string | null
}

export function isPartyAccessFailure(key: string): boolean {
  return [
    'errors.ACCESS_DENIED',
    'errors.AUTH_REQUIRED',
    'errors.SETUP_REQUIRED',
    'errors.INVALID_REQUEST',
    'errors.INVALID_PAYLOAD'
  ].includes(key)
}

export function usePartyScopedRead<T>(
  scope: string,
  method: string,
  payload: object | null,
  validate: (value: unknown) => value is T,
  delay = 0
) {
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null)

  const [revision, setRevision] = useState(0)

  const payloadKey = payload === null ? null : JSON.stringify(payload)

  const key = JSON.stringify([scope, method, payloadKey])

  const keyRef = useRef(key)
  keyRef.current = key

  const generation = useRef(0)
  const pendingRefresh = useRef<ReturnType<typeof setTimeout> | null>(null)
  const validator = useRef(validate)
  validator.current = validate

  useEffect(() => {
    if (payloadKey === null) {
      setSnapshot(null)
      return
    }

    let cancelled = false
    const expected = generation.current
    const current = (): boolean => !cancelled && keyRef.current === key && generation.current === expected

    const accept = validator.current

    setSnapshot((previous) =>
      previous?.key === key && previous.loaded
        ? {
            ...previous,
            pending: true,
            error: null
          }
        : {
            key,
            value: null,
            loaded: false,
            pending: true,
            error: null
          }
    )

    async function load(): Promise<void> {
      try {
        if (!current()) return

        const result = await window.api.rpc.invoke<unknown>(
          method,
          JSON.parse(payloadKey as string)
        )

        if (!current()) return

        if (!accept(result)) {
          throw new Error('INVALID_REQUEST')
        }

        setSnapshot({
          key,
          value: result,
          loaded: true,
          pending: false,
          error: null
        })
      } catch (caught: unknown) {
        if (!current()) return

        const error = partiesErrorKey(caught)

        setSnapshot((previous) => {
          const keep = !isPartyAccessFailure(error) && previous?.key === key && previous.loaded

          return {
            key,
            value: keep ? previous.value : null,
            loaded: Boolean(keep),
            pending: false,
            error
          }
        })
      }
    }

    const timer = window.setTimeout(() => void load(), Math.max(0, delay))

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [key, method, payloadKey, revision, delay])

  useEffect(() => {
    if (payloadKey === null) return
    const unsubscribe = window.api.businessEvents.subscribe(({ topics }) => {
      if (topics.some(isPartySecurityTopic)) {
        if (pendingRefresh.current !== null) clearTimeout(pendingRefresh.current)
        pendingRefresh.current = null
        generation.current += 1
        setSnapshot(null)
        setRevision((value) => value + 1)
      } else if (topics.includes('parties')) {
        if (pendingRefresh.current !== null) clearTimeout(pendingRefresh.current)
        pendingRefresh.current = setTimeout(() => {
          pendingRefresh.current = null
          generation.current += 1
          setRevision((value) => value + 1)
        }, 80)
      }
    })
    return () => {
      unsubscribe()
      if (pendingRefresh.current !== null) clearTimeout(pendingRefresh.current)
      pendingRefresh.current = null
    }
  }, [key, payloadKey])

  const current = payloadKey !== null && snapshot?.key === key ? snapshot : null

  function refresh(): void {
    if (keyRef.current !== key || payloadKey === null) return
    if (pendingRefresh.current !== null) clearTimeout(pendingRefresh.current)
    pendingRefresh.current = null
    generation.current += 1
    setSnapshot((previous) =>
      previous?.key === key
        ? {
            ...previous,
            pending: true,
            error: null
          }
        : previous
    )

    setRevision((value) => value + 1)
  }

  function acceptValue(value: T): void {
    if (keyRef.current !== key || payloadKey === null) return

    if (!validator.current(value)) {
      return
    }

    generation.current += 1
    setSnapshot({
      key,
      value,
      loaded: true,
      pending: false,
      error: null
    })
  }

  function clear(): void {
    if (keyRef.current !== key) return
    generation.current += 1
    if (pendingRefresh.current !== null) clearTimeout(pendingRefresh.current)
    pendingRefresh.current = null
    setSnapshot(null)
  }

  return {
    value: current?.value ?? null,

    loading: payloadKey !== null && (current === null || (current.pending && !current.loaded)),

    refreshing: current?.pending === true && current.loaded,

    error: current?.error ?? null,
    refresh,
    acceptValue,
    clear
  }
}

export function usePartyScopedAction(scope: string) {
  const alive = useRef(false)

  const scopeRef = useRef(scope)
  scopeRef.current = scope

  const lock = useRef(false)
  const actionEpoch = useRef(0)

  const [saving, setSaving] = useState(false)

  const [error, setError] = useState<string | null>(null)

  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    alive.current = true
    const unsubscribe = window.api.businessEvents.subscribe(({ topics }) => {
      if (topics.some(isPartySecurityTopic)) {
        actionEpoch.current += 1
        setError(null)
        setNotice(null)
      }
    })
    return () => {
      alive.current = false
      actionEpoch.current += 1
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    actionEpoch.current += 1
    setError(null)
    setNotice(null)
  }, [scope])

  function clearFeedback(): void {
    setError(null)
    setNotice(null)
  }

  async function execute<T>(
    operation: () => Promise<T>,
    validate: (value: unknown) => value is T,
    onSuccess: (value: T) => void,
    successKey: string,
    onFailure?: (key: string) => void
  ): Promise<boolean> {
    if (!alive.current || lock.current || scopeRef.current !== scope) return false

    const expected = scope
    const expectedEpoch = actionEpoch.current

    lock.current = true

    setSaving(true)
    clearFeedback()

    const current = (): boolean => alive.current && scopeRef.current === expected && actionEpoch.current === expectedEpoch

    try {
      const value = await operation()

      if (!current()) {
        return false
      }

      if (!validate(value)) {
        throw new Error('INVALID_REQUEST')
      }

      onSuccess(value)

      setNotice(successKey)

      return true
    } catch (caught: unknown) {
      if (current()) {
        const key = partiesErrorKey(caught)

        setError(key)
        onFailure?.(key)
      }

      return false
    } finally {
      lock.current = false

      if (alive.current) setSaving(false)
    }
  }

  return {
    saving,
    error,
    notice,
    setError,
    setNotice,
    clearFeedback,
    execute
  }
}
