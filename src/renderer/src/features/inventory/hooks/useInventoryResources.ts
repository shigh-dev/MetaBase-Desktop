// src/renderer/src/features/inventory/hooks/useInventoryResources.ts
import { useCallback, useEffect, useRef, useState } from 'react'
import { ALL_BUSINESS_TOPICS, isBusinessInvalidation } from '../../../../../shared/contracts/business-events/business-events'
import type { InventoryPagedResult, InventoryWarehouseScope } from '../../../../../shared/contracts/inventory-validation'
import { STOCK_MOVEMENT_METHODS } from '../../../../../shared/contracts/stock-movements'
import { STOCK_BALANCE_METHODS } from '../../../../../shared/contracts/stock-balances'
import { STOCK_TRACKING_METHODS } from '../../../../../shared/contracts/stock-tracking'
import { STOCK_RESERVATION_METHODS } from '../../../../../shared/contracts/stock-reservations'
import { STOCK_ADJUSTMENT_METHODS, STOCK_COUNT_METHODS } from '../../../../../shared/contracts/stock-adjustments-counts'
import { INVENTORY_COUNT_WORKFLOW_METHODS } from '../../../../../shared/contracts/inventory-count-workflow'
import { INVENTORY_TRANSFER_METHODS } from '../../../../../shared/contracts/inventory-transfers'
import { INVENTORY_INTEGRITY_METHODS } from '../../../../../shared/contracts/inventory-integrity'
import type { StockMovementListRequest, StockMovementListResult, StockMovementRecord } from '../../../../../shared/contracts/stock-movements'
import type { StockBalanceListRequest, StockBalanceListResult, StockBalanceRecord } from '../../../../../shared/contracts/stock-balances'
import type { StockLotListRequest, StockLotListResult, StockLotRecord, SerialNumberListRequest, SerialNumberListResult, SerialNumberRecord } from '../../../../../shared/contracts/stock-tracking'
import type { StockReservationListRequest, StockReservationListResult, StockReservationRecord, StockAllocationListRequest, StockAllocationListResult } from '../../../../../shared/contracts/stock-reservations'
import type { StockAdjustmentListRequest, StockAdjustmentListResult, StockAdjustmentRecord, StockCountListRequest, StockCountListResult, StockCountRecord, StockCountLineListRequest, StockCountLineListResult } from '../../../../../shared/contracts/stock-adjustments-counts'
import type { InventoryCountCreateRequest, InventoryCountMeasureRequest, InventoryCountReviewRequest, InventoryCountVersionRequest } from '../../../../../shared/contracts/inventory-count-workflow'
import type { InventoryTransferListRequest, InventoryTransferListResult, InventoryTransferRecord, InventoryTransferLineListRequest, InventoryTransferLineListResult, InventoryTransferCreateRequest, InventoryTransferAddLineRequest, InventoryTransferVersionRequest, InventoryTransferShipRequest, InventoryTransferReceiveRequest, InventoryTransferLineRecord } from '../../../../../shared/contracts/inventory-transfers'
import type { InventoryTransferSource, InventoryTransferPreview, InventoryTransferOptionsRequest, InventoryTransferOption, InventoryTransferOptionsResult, InventoryLocalTransferRequest, InventoryLocalReceiveRequest } from '../../../../../shared/contracts/inventory-transfers'
import type { InventoryIntegrityRequest, InventoryIntegrityResult } from '../../../../../shared/contracts/inventory-integrity'

export type InventoryScope = InventoryWarehouseScope
export interface InventoryPanelProps {
  readonly identityKey: string
  readonly scope: InventoryScope | null
  readonly canView: boolean
  readonly revision?: number
}

const errorCodes = ['INVALID_REQUEST', 'INVALID_PAYLOAD', 'ACCESS_DENIED', 'AUTH_REQUIRED',
  'PRODUCT_OPENING_CURRENCY_INVALID', 'PRODUCT_OPENING_COST_INVALID', 'PRODUCT_OPENING_PERIOD_REQUIRED', 'PRODUCT_OPENING_ACCOUNTS_REQUIRED', 'CONFLICT', 'BUSY', 'RATE_LIMITED', 'LICENSE_UNAVAILABLE', 'METHOD_NOT_FOUND',
  'UNAVAILABLE', 'INTERNAL_ERROR', 'SETUP_REQUIRED'] as const
export function inventoryErrorKey(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : null
  const message = error instanceof Error ? error.message : ''
  if (message === 'INVALID_RESPONSE') return 'errors.invalidResponse'
  if (message === 'INVALID_FORM') return 'errors.invalidForm'
  for (const value of errorCodes) {
    if (code === value || message === value || message.includes(`[${value}]`)) return `errors.${value}`
  }
  return 'errors.INTERNAL_ERROR'
}

export function inventoryRpc<T>(method: string, payload: unknown): Promise<T> {
  return window.api.rpc.invoke<T>(method, payload)
}

export const inventoryApi = {
  movements: (q: StockMovementListRequest): Promise<StockMovementListResult> => inventoryRpc(STOCK_MOVEMENT_METHODS.LIST, q),
  movement: (movementId: string): Promise<StockMovementRecord | null> => inventoryRpc(STOCK_MOVEMENT_METHODS.GET, { movementId }),
  balances: (q: StockBalanceListRequest): Promise<StockBalanceListResult> => inventoryRpc(STOCK_BALANCE_METHODS.LIST, q),
  balance: (balanceId: string): Promise<StockBalanceRecord | null> => inventoryRpc(STOCK_BALANCE_METHODS.GET, { balanceId }),
  lots: (q: StockLotListRequest): Promise<StockLotListResult> => inventoryRpc(STOCK_TRACKING_METHODS.LOT_LIST, q),
  lot: (lotId: string, scope: InventoryScope): Promise<StockLotRecord | null> => inventoryRpc(STOCK_TRACKING_METHODS.LOT_GET, { lotId, ...scope }),
  serials: (q: SerialNumberListRequest): Promise<SerialNumberListResult> => inventoryRpc(STOCK_TRACKING_METHODS.SERIAL_LIST, q),
  serial: (serialNumberId: string, scope: InventoryScope): Promise<SerialNumberRecord | null> => inventoryRpc(STOCK_TRACKING_METHODS.SERIAL_GET, { serialNumberId, ...scope }),
  reservations: (q: StockReservationListRequest): Promise<StockReservationListResult> => inventoryRpc(STOCK_RESERVATION_METHODS.LIST, q),
  reservation: (reservationId: string): Promise<StockReservationRecord | null> => inventoryRpc(STOCK_RESERVATION_METHODS.GET, { reservationId }),
  allocations: (q: StockAllocationListRequest): Promise<StockAllocationListResult> => inventoryRpc(STOCK_RESERVATION_METHODS.ALLOCATION_LIST, q),
  adjustments: (q: StockAdjustmentListRequest): Promise<StockAdjustmentListResult> => inventoryRpc(STOCK_ADJUSTMENT_METHODS.LIST, q),
  adjustment: (adjustmentId: string): Promise<StockAdjustmentRecord | null> => inventoryRpc(STOCK_ADJUSTMENT_METHODS.GET, { adjustmentId }),
  counts: (q: StockCountListRequest): Promise<StockCountListResult> => inventoryRpc(STOCK_COUNT_METHODS.LIST, q),
  count: (stockCountId: string): Promise<StockCountRecord | null> => inventoryRpc(STOCK_COUNT_METHODS.GET, { stockCountId }),
  countLines: (q: StockCountLineListRequest): Promise<StockCountLineListResult> => inventoryRpc(STOCK_COUNT_METHODS.LINES, q),
  createCount: (q: InventoryCountCreateRequest): Promise<StockCountRecord> => inventoryRpc(INVENTORY_COUNT_WORKFLOW_METHODS.CREATE, q),
  startCount: (q: InventoryCountVersionRequest): Promise<StockCountRecord> => inventoryRpc(INVENTORY_COUNT_WORKFLOW_METHODS.START, q),
  measureCount: (q: InventoryCountMeasureRequest): Promise<StockCountRecord> => inventoryRpc(INVENTORY_COUNT_WORKFLOW_METHODS.MEASURE, q),
  reviewCount: (q: InventoryCountReviewRequest): Promise<StockCountRecord> => inventoryRpc(INVENTORY_COUNT_WORKFLOW_METHODS.REVIEW, q),
  submitCount: (q: InventoryCountVersionRequest): Promise<StockCountRecord> => inventoryRpc(INVENTORY_COUNT_WORKFLOW_METHODS.SUBMIT, q),
  approveCount: (q: InventoryCountVersionRequest): Promise<StockCountRecord> => inventoryRpc(INVENTORY_COUNT_WORKFLOW_METHODS.APPROVE, q),
  postCount: (q: InventoryCountVersionRequest): Promise<StockCountRecord> => inventoryRpc(INVENTORY_COUNT_WORKFLOW_METHODS.POST, q),
  transferPreview: (q: InventoryTransferSource): Promise<InventoryTransferPreview> => inventoryRpc(INVENTORY_TRANSFER_METHODS.PREVIEW, q),
  transferOptions: async (q: InventoryTransferOptionsRequest): Promise<InventoryPagedResult<InventoryTransferOption & { readonly id: string }>> => {
    const result = await inventoryRpc<InventoryTransferOptionsResult>(INVENTORY_TRANSFER_METHODS.OPTIONS, q)
    if (!result || !Array.isArray(result.items)) throw new Error('INVALID_RESPONSE')
    return { ...result, items: result.items.map(row => ({ ...row, id: row.balanceId })) }
  },
  localTransfer: (q: InventoryLocalTransferRequest): Promise<InventoryTransferRecord> => inventoryRpc(INVENTORY_TRANSFER_METHODS.LOCAL_EXECUTE, q),
  localReceiveTransfer: (q: InventoryLocalReceiveRequest): Promise<InventoryTransferRecord> => inventoryRpc(INVENTORY_TRANSFER_METHODS.LOCAL_RECEIVE, q),
  transfers: (q: InventoryTransferListRequest): Promise<InventoryTransferListResult> => inventoryRpc(INVENTORY_TRANSFER_METHODS.LIST, q),
  transfer: (transferId: string): Promise<InventoryTransferRecord | null> => inventoryRpc(INVENTORY_TRANSFER_METHODS.GET, { transferId }),
  transferLines: (q: InventoryTransferLineListRequest): Promise<InventoryTransferLineListResult> => inventoryRpc(INVENTORY_TRANSFER_METHODS.LINES, q),
  createTransfer: (q: InventoryTransferCreateRequest): Promise<InventoryTransferRecord> => inventoryRpc(INVENTORY_TRANSFER_METHODS.CREATE, q),
  addTransferLine: (q: InventoryTransferAddLineRequest): Promise<InventoryTransferLineRecord> => inventoryRpc(INVENTORY_TRANSFER_METHODS.ADD_LINE, q),
  submitTransfer: (q: InventoryTransferVersionRequest): Promise<InventoryTransferRecord> => inventoryRpc(INVENTORY_TRANSFER_METHODS.SUBMIT, q),
  approveTransfer: (q: InventoryTransferVersionRequest): Promise<InventoryTransferRecord> => inventoryRpc(INVENTORY_TRANSFER_METHODS.APPROVE, q),
  shipTransfer: (q: InventoryTransferShipRequest): Promise<InventoryTransferRecord> => inventoryRpc(INVENTORY_TRANSFER_METHODS.SHIP, q),
  receiveTransfer: (q: InventoryTransferReceiveRequest): Promise<InventoryTransferRecord> => inventoryRpc(INVENTORY_TRANSFER_METHODS.RECEIVE, q),
  integrity: (q: InventoryIntegrityRequest): Promise<InventoryIntegrityResult> => inventoryRpc(INVENTORY_INTEGRITY_METHODS.CHECK, q)
} as const

export function inventoryFormatScaled(raw: string | null | undefined, scale: number): string {
  if (raw === null || raw === undefined) return '—'
  if (!/^-?(?:0|[1-9]\d*)$/.test(raw) || !Number.isInteger(scale) || scale < 0 || scale > 18) return '—'
  const negative = raw.startsWith('-')
  const digits = negative ? raw.slice(1) : raw
  if (scale === 0) return `${negative ? '-' : ''}${digits}`
  const padded = digits.padStart(scale + 1, '0')
  const dec = padded.slice(-scale).replace(/0+$/, '')
  return `${negative ? '-' : ''}${padded.slice(0, -scale)}${dec ? '.' + dec : ''}`
}

export interface InventoryPageState<T> {
  readonly items: readonly T[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
  readonly loading: boolean
  readonly error: string | null
  readonly refresh: () => void
}

export function useInventoryPage<T extends { readonly id: string }, Q extends { readonly page: number; readonly pageSize: number }>(
  identityKey: string,
  request: Q | null,
  fetcher: (request: Q) => Promise<InventoryPagedResult<T>>,
  verify: (record: T, request: Q) => boolean,
  revision = 0,
  retainWhileLoading = false
): InventoryPageState<T> {
  const [refreshCount, setRefreshCount] = useState(0)
  const epoch = useRef(0)
  const refresh = useCallback(() => {
    epoch.current += 1
    setRefreshCount(n => n + 1)
  }, [])
  const queryKey = request === null ? null : JSON.stringify(request)
  const scopeKey = queryKey === null ? null : JSON.stringify([identityKey, queryKey])
  const key = JSON.stringify([scopeKey, revision, refreshCount])
  const [snapshot, setSnapshot] = useState<{
    scopeKey: string; key: string; items: readonly T[]; total: number; error: string | null
  } | null>(null)
  const fetchRef = useRef(fetcher)
  const verifyRef = useRef(verify)
  const currentKey = useRef(key)
  fetchRef.current = fetcher
  verifyRef.current = verify
  currentKey.current = key
  useEffect(() => {
    if (scopeKey === null) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = window.api?.businessEvents?.subscribe(event => {
      if (!isBusinessInvalidation(event)) return
      if (event.topics.some(topic => topic === ALL_BUSINESS_TOPICS ||
        topic === 'auth' || topic === 'permissions' || topic === 'license')) {
        if (timer !== undefined) clearTimeout(timer)
        timer = undefined
        setSnapshot(null)
        refresh()
        return
      }
      if (!event.topics.some(topic => topic === 'inventory' || topic === 'products' ||
        topic === 'warehouses' || topic === 'catalog')) return
      if (timer === undefined) {
        timer = setTimeout(() => {
          timer = undefined
          refresh()
        }, 120)
      }
    })
    return () => {
      if (timer !== undefined) clearTimeout(timer)
      stop?.()
    }
  }, [scopeKey, revision, refreshCount, refresh])

  useEffect(() => {
    if (queryKey === null || scopeKey === null) {
      setSnapshot(null)
      return
    }
    let active = true
    const readEpoch = epoch.current
    const currentRequest = JSON.parse(queryKey) as Q
    const fetch = fetchRef.current
    const check = verifyRef.current
    const current = () => active && currentKey.current === key && epoch.current === readEpoch
    void Promise.resolve().then(async () => {
      if (!current()) return
      const result = await fetch(currentRequest)
      if (!current()) return
      if (!result || !Array.isArray(result.items) || !Number.isSafeInteger(result.total) || result.total < 0 ||
        result.page !== currentRequest.page || result.pageSize !== currentRequest.pageSize ||
        result.totalPages !== Math.ceil(result.total / currentRequest.pageSize) ||
        result.items.length !== Math.min(currentRequest.pageSize,
          Math.max(0, result.total - (currentRequest.page - 1) * currentRequest.pageSize)) ||
        !result.items.every((item) => !!item && typeof item.id === 'string' && !!item.id &&
          (!('tenantId' in item) || item.tenantId === identityKey.split(':')[0]) && check(item, currentRequest)) ||
        new Set(result.items.map((item) => item.id)).size !== result.items.length) {
        throw new Error('INVALID_RESPONSE')
      }
      setSnapshot({ scopeKey, key, items: result.items, total: result.total, error: null })
    }).catch((error: unknown) => {
      if (current()) {
        setSnapshot({ scopeKey, key, items: [], total: 0, error: inventoryErrorKey(error) })
      }
    })
    return () => { active = false }
  }, [key, queryKey, scopeKey, identityKey])
  if (request === null) return { items: [], total: 0, page: 1, pageSize: 25, loading: false, error: null, refresh }
  const same = snapshot !== null && snapshot.scopeKey === scopeKey
  const ready = same && snapshot.key === key
  const visible = same && !snapshot.error && (ready || retainWhileLoading)
  return {
    items: visible ? snapshot.items : [], total: visible ? snapshot.total : 0,
    page: request.page, pageSize: request.pageSize, loading: !ready,
    error: ready ? snapshot.error : null, refresh
  }
}

export function useInventoryMutation() {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busyRef = useRef(false)
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const clearError = useCallback(() => setError(null), [])
  const execute = useCallback(async <T,>(operation: () => Promise<T>): Promise<T> => {
    if (busyRef.current) throw new Error('BUSY')
    busyRef.current = true
    setSaving(true)
    setError(null)
    try { return await operation() } catch (failure: unknown) { if (mounted.current) setError(inventoryErrorKey(failure)); throw failure }
    finally { busyRef.current = false; if (mounted.current) setSaving(false) }
  }, [])
  return { saving, error, clearError, execute }
}

export const inventoryUiControl = 'min-h-10 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-content focus-visible:outline-2 focus-visible:outline-brand'
export const inventoryUiButton = 'min-h-10 rounded-xl border border-line px-3 py-2 text-sm font-semibold text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
