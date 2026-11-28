// src/renderer/src/features/pricing/hooks/usePricingRead.ts

import { useCallback, useEffect, useRef, useState } from 'react'

import { priceListErrorKey } from './usePriceLists'

export interface PricingReadPage<T> {
  readonly items: readonly T[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
}

interface Snapshot<T> {
  readonly key: string
  readonly value: T | null
  readonly loaded: boolean
  readonly pending: boolean
  readonly error: string | null
}

export function readPricingPage<T>(
  value: unknown,
  page: number,
  pageSize: number,
  validate: (row: unknown) => row is T
): PricingReadPage<T> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('INVALID_REQUEST')
  }

  const result = value as Partial<PricingReadPage<T>>

  if (
    !Array.isArray(result.items) ||
    result.items.length > pageSize ||
    typeof result.total !== 'number' ||
    !Number.isSafeInteger(result.total) ||
    result.total < 0 ||
    result.page !== page ||
    result.pageSize !== pageSize ||
    !result.items.every(validate)
  ) {
    throw new Error('INVALID_REQUEST')
  }

  return {
    items: result.items,
    total: result.total,
    page,
    pageSize
  }
}

export async function readAllPricingReferences<T extends { readonly id: string }>(
  method: string,
  productId: string,
  validate: (row: unknown) => row is T,
  current: () => boolean
): Promise<readonly T[]> {
  const rows: T[] = []
  const ids = new Set<string>()
  const pageSize = 50

  let expectedTotal: number | null = null

  for (let page = 1; page <= 100; page++) {
    if (!current()) {
      throw new Error('INVALID_REQUEST')
    }

    const result = readPricingPage(
      await window.api.rpc.invoke<unknown>(method, { productId, page, pageSize }),
      page,
      pageSize,
      validate
    )

    if (!current()) {
      throw new Error('INVALID_REQUEST')
    }

    if (result.total > 5000 || (expectedTotal !== null && result.total !== expectedTotal)) {
      throw new Error('CONFLICT')
    }

    expectedTotal = result.total

    for (const row of result.items) {
      if (ids.has(row.id)) {
        throw new Error('CONFLICT')
      }

      ids.add(row.id)
      rows.push(row)
    }

    if (rows.length > result.total) {
      throw new Error('INVALID_REQUEST')
    }

    if (rows.length === result.total) {
      return rows
    }

    if (result.items.length === 0) {
      throw new Error('INVALID_REQUEST')
    }
  }

  throw new Error('INVALID_REQUEST')
}

export function usePricingRead<T>(
  key: string | null,
  load: (current: () => boolean) => Promise<T>,
  delay = 0
) {
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null)

  const [revision, setRevision] = useState(0)

  const generation = useRef(0)

  const currentKey = useRef(key)
  currentKey.current = key

  const loader = useRef(load)
  loader.current = load

  const refresh = useCallback((): void => {
    generation.current += 1

    setSnapshot((previous) =>
      previous && previous.key === currentKey.current
        ? {
            ...previous,
            pending: true,
            error: null
          }
        : previous
    )

    setRevision((value) => value + 1)
  }, [])

  useEffect(() => {
    const serial = ++generation.current

    if (key === null) {
      setSnapshot(null)
      return
    }

    let cancelled = false

    const current = (): boolean =>
      !cancelled && generation.current === serial && currentKey.current === key

    const run = loader.current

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

    const timer = window.setTimeout(
      () => {
        void (async () => {
          try {
            if (!current()) return

            const value = await run(current)

            if (!current()) return

            setSnapshot({
              key,
              value,
              loaded: true,
              pending: false,
              error: null
            })
          } catch (caught: unknown) {
            if (!current()) return

            const error = priceListErrorKey(caught)

            const clear = [
              'errors.accessDenied',
              'errors.notFound',
              'errors.invalidRequest'
            ].includes(error)

            setSnapshot((previous) => {
              const keep = !clear && previous?.key === key && previous.loaded

              return {
                key,
                value: keep ? previous.value : null,
                loaded: Boolean(keep),
                pending: false,
                error
              }
            })
          }
        })()
      },
      Math.max(0, delay)
    )

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [key, revision, delay])

  const state = key !== null && snapshot?.key === key ? snapshot : null

  return {
    value: state?.value ?? null,

    loading: key !== null && (state === null || (state.pending && !state.loaded)),

    refreshing: state?.pending === true && state.loaded,

    error: state?.error ?? null,
    refresh
  }
}
