// src/renderer/src/features/pricing/hooks/useProductPriceSheet.ts

import { PRODUCT_CENTER_METHODS } from '../../../../../shared/contracts/product-center'
import { useCallback, useEffect, useRef, useState } from 'react'
import { isPriceSheetOptionsResult, isPriceSheetResult, isPriceSheetPrintRequest, PRICE_SHEET_METHODS } from '../../../../../shared/contracts/pricing/product-price-sheet'
import type { PriceSheetOptionsRequest, PriceSheetOptionsResult, PriceSheetRequest, PriceSheetResult, PriceSheetPrintRequest } from '../../../../../shared/contracts/pricing/product-price-sheet'
import { openPrintPreview } from '../../printing/printing.store'
import { pricingErrorKey } from './usePricing'

const SECURITY_TOPICS = new Set(['*', 'auth', 'permissions', 'license'])
const OPTION_TOPICS = new Set(['pricing', 'pricing.currencies', 'settings', 'branches', 'organization'])
const SHEET_TOPICS = new Set([...OPTION_TOPICS, 'products', 'catalog', 'inventory', 'warehouses', 'sales', 'purchasing', 'purchase-returns', 'sales-returns'])

interface Snapshot<T> {
  readonly key: string
  readonly value: T | null
  readonly pending: boolean
  readonly error: string | null
}

function useSheetRead<T extends { readonly refreshAt: string | null }>(key: string | null, load: () => Promise<T>, topics: ReadonlySet<string>) {
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null)
  const [revision, setRevision] = useState(0)
  const generation = useRef(0)
  const keyRef = useRef(key)
  keyRef.current = key
  const loader = useRef(load)
  loader.current = load
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const refresh = useCallback(() => {
    if (keyRef.current === null) return
    generation.current++
    setSnapshot(previous => previous?.key === keyRef.current ? { ...previous, pending: true, error: null } : previous)
    if (refreshTimer.current !== null) clearTimeout(refreshTimer.current)
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null
      setRevision(value => value + 1)
    }, 100)
  }, [])

  useEffect(() => {
    if (key === null) return
    const unsubscribe = window.api.businessEvents.subscribe(event => {
      if (event.topics.some(topic => SECURITY_TOPICS.has(topic))) {
        generation.current++
        if (refreshTimer.current !== null) clearTimeout(refreshTimer.current)
        refreshTimer.current = null
        setSnapshot(null)
        setRevision(value => value + 1)
      } else if (event.topics.some(topic => topics.has(topic))) refresh()
    })
    return () => {
      unsubscribe()
      generation.current++
      if (refreshTimer.current !== null) clearTimeout(refreshTimer.current)
      refreshTimer.current = null
    }
  }, [key, refresh, topics])

  useEffect(() => {
    if (key === null) { setSnapshot(null); return }
    const serial = ++generation.current
    let cancelled = false
    const current = () => !cancelled && keyRef.current === key && generation.current === serial
    const run = loader.current
    setSnapshot(previous => ({ key, value: previous?.key === key ? previous.value : null, pending: true, error: null }))
    void (async () => {
      try {
        const value = await run()
        if (current()) setSnapshot({ key, value, pending: false, error: null })
      } catch (error: unknown) {
        if (current()) setSnapshot({ key, value: null, pending: false, error: pricingErrorKey(error) })
      }
    })()
    return () => { cancelled = true; generation.current++ }
  }, [key, revision])

  const visible = key !== null && snapshot?.key === key ? snapshot : null
  const boundary = visible?.pending === false ? visible.value?.refreshAt ?? null : null
  useEffect(() => {
    if (!key || !boundary) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const expires = Date.parse(boundary)
    const schedule = () => {
      if (timer !== null) clearTimeout(timer)
      const remaining = expires - Date.now()
      if (remaining <= 0) {
        generation.current++
        if (refreshTimer.current !== null) clearTimeout(refreshTimer.current)
        refreshTimer.current = null
        setSnapshot(null)
        setRevision(value => value + 1)
      } else timer = setTimeout(schedule, Math.min(remaining + 10, 2_147_000_000))
    }
    schedule()
    const onVisible = () => { if (document.visibilityState === 'visible') schedule() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { if (timer !== null) clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [key, boundary])
  useEffect(() => {
    if (key === null) return
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => { document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('focus', onVisible) }
  }, [key, refresh])
  return {
    value: visible?.value ?? null,
    loading: key !== null && (visible === null || (visible.pending && visible.value === null)),
    refreshing: visible?.pending === true && visible.value !== null,
    error: visible?.error ?? null,
    refresh
  }
}

export function usePriceSheetOptions(identityKey: string, tenantId: string, request: PriceSheetOptionsRequest | null) {
  return useSheetRead<PriceSheetOptionsResult>(request ? JSON.stringify([identityKey, tenantId, request]) : null, async () => {
    if (!request) throw new Error('INVALID_REQUEST')
    const response = await window.api.rpc.invoke<unknown>(PRICE_SHEET_METHODS.LISTS, request)
    if (!isPriceSheetOptionsResult(response, request, tenantId)) throw new Error('INVALID_REQUEST')
    return response
  }, OPTION_TOPICS)
}

export function useProductPriceSheet(identityKey: string, tenantId: string, request: PriceSheetRequest | null) {
  return useSheetRead<PriceSheetResult>(request ? JSON.stringify([identityKey, tenantId, request]) : null, async () => {
    if (!request) throw new Error('INVALID_REQUEST')
    const response = await window.api.rpc.invoke<unknown>(PRODUCT_CENTER_METHODS.PRICES, request)
    if (!isPriceSheetResult(response, request, tenantId)) throw new Error('INVALID_REQUEST')
    return response
  }, SHEET_TOPICS)
}

export function printProductPriceSheet(request: PriceSheetPrintRequest): void {
  if (!isPriceSheetPrintRequest(request)) throw new Error('INVALID_REQUEST')
  openPrintPreview({documentType:'pricing.sheet',legalEntityId:request.legalEntityId,branchId:request.branchId,filters:{saleListId:request.saleListId,purchaseListId:request.purchaseListId,search:request.search,category:request.category}},{locale:request.locale,direction:request.locale==='en'?'ltr':'rtl',orientation:request.purchaseListId?'landscape':'portrait'})
}
