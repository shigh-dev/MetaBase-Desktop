// src/renderer/src/features/parties/hooks/usePartyScopedRead.ts

import { useEffect, useRef, useState } from 'react'

import { partiesErrorKey } from './useParties'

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
    'errors.INVALID_REQUEST'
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

  const validator = useRef(validate)
  validator.current = validate

  useEffect(() => {
    if (payloadKey === null) {
      setSnapshot(null)
      return
    }

    let cancelled = false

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
        if (cancelled || keyRef.current !== key) return

        const result = await window.api.rpc.invoke<unknown>(
          method,
          JSON.parse(payloadKey as string)
        )

        if (cancelled || keyRef.current !== key) return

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
        if (cancelled || keyRef.current !== key) return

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

  const current = payloadKey !== null && snapshot?.key === key ? snapshot : null

  function refresh(): void {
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

    setSnapshot({
      key,
      value,
      loaded: true,
      pending: false,
      error: null
    })
  }

  function clear(): void {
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

  const [saving, setSaving] = useState(false)

  const [error, setError] = useState<string | null>(null)

  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    alive.current = true

    return () => {
      alive.current = false
    }
  }, [])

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

    lock.current = true

    setSaving(true)
    clearFeedback()

    const current = (): boolean => alive.current && scopeRef.current === expected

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

      if (current()) {
        setSaving(false)
      }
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
