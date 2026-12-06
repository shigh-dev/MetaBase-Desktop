// src/renderer/src/features/purchase-returns/hooks/usePurchaseReturnResources.ts
import { useCallback, useEffect, useState } from 'react'
import { purchasingErrorKey, usePurchasingInvalidation } from '../../purchasing/hooks/usePurchasingResources'
import { isInventoryInteger, isInventoryRecord, isInventoryTimestamp, isInventoryUuid, isInventoryVersion, isPurchaseCurrency, isPurchaseNonnegativeInt64 } from '../../../../../shared/contracts/purchasing-validation'
import { PURCHASE_RETURN_DRAFT_METHODS, isPurchaseReturnListRequest, isPurchaseReturnStatus, isPurchaseReturnReason } from '../../../../../shared/contracts/purchase-returns'
import { PURCHASE_RETURN_LIFECYCLE_METHODS } from '../../../../../shared/contracts/purchase-return-lifecycle-requests'
import { PURCHASE_RETURN_LINE_READINESS_METHODS } from '../../../../../shared/contracts/purchase-return-line-readiness'
import { PURCHASE_RETURN_POSTING_METHODS } from '../../../../../shared/contracts/purchase-return-posting'
import { PURCHASE_RETURN_CREDIT_METHODS } from '../../../../../shared/contracts/purchase-return-credit-readiness'
import { PURCHASE_RETURN_INTEGRITY_METHODS } from '../../../../../shared/contracts/purchase-return-integrity'
import type { CreatePurchaseReturnDraftRequest, ReplacePurchaseReturnDraftRequest,
  PurchaseReturnIdRequest, PurchaseReturnListRequest, PurchaseReturnListResult,
  PurchaseReturnRecord, PurchaseReturnSummary, PurchaseReturnCurrencyTotal } from '../../../../../shared/contracts/purchase-returns'
import type { PurchaseReturnLifecycleRequest } from '../../../../../shared/contracts/purchase-return-lifecycle-requests'
import type { PurchaseReturnLineReadinessRequest, PurchaseReturnLineReadinessResult } from
  '../../../../../shared/contracts/purchase-return-line-readiness'
import type { PostPurchaseReturnRequest, PostPurchaseReturnResult } from
  '../../../../../shared/contracts/purchase-return-posting'
import type { PurchaseReturnCreditReadinessRequest, PurchaseReturnCreditReadinessResult, PostPurchaseReturnCreditRequest } from
  '../../../../../shared/contracts/purchase-return-credit-readiness'
import type { PurchaseReturnIntegrityRequest, PurchaseReturnIntegrityResult } from
  '../../../../../shared/contracts/purchase-return-integrity'

export { usePurchasingPage as usePurchaseReturnPage,
  usePurchasingRecord as usePurchaseReturnRecord,
  usePurchasingMutation as usePurchaseReturnMutation,
  purchasingErrorKey as purchaseReturnErrorKey,
  purchasingUiButton as purchaseReturnUiButton,
  purchasingUiControl as purchaseReturnUiControl,
  purchasingUiCard as purchaseReturnUiCard,
  formatPurchaseScaled as formatPurchaseReturnScaled } from
  '../../purchasing/hooks/usePurchasingResources'
export type { PurchasingBranchScope as PurchaseReturnScope } from
  '../../purchasing/hooks/usePurchasingResources'

function call<T>(method: string, request: unknown): Promise<T> {
  return window.api.rpc.invoke<T>(method, request)
}

export const purchaseReturnApi = {
  list: (request: PurchaseReturnListRequest): Promise<PurchaseReturnListResult> =>
    call(PURCHASE_RETURN_DRAFT_METHODS.LIST, request),
  get: (request: PurchaseReturnIdRequest): Promise<PurchaseReturnRecord | null> =>
    call(PURCHASE_RETURN_DRAFT_METHODS.GET, request),
  create: (request: CreatePurchaseReturnDraftRequest): Promise<PurchaseReturnRecord> =>
    call(PURCHASE_RETURN_DRAFT_METHODS.CREATE, request),
  replaceDraft: (request: ReplacePurchaseReturnDraftRequest): Promise<PurchaseReturnRecord> =>
    call(PURCHASE_RETURN_DRAFT_METHODS.REPLACE_DRAFT, request),
  transition: (request: PurchaseReturnLifecycleRequest): Promise<PurchaseReturnRecord> =>
    call(PURCHASE_RETURN_LIFECYCLE_METHODS.TRANSITION, request),
  lineReadiness: (request: PurchaseReturnLineReadinessRequest):
    Promise<PurchaseReturnLineReadinessResult> =>
    call(PURCHASE_RETURN_LINE_READINESS_METHODS.CHECK, request),
  post: (request: PostPurchaseReturnRequest): Promise<PostPurchaseReturnResult> =>
    call(PURCHASE_RETURN_POSTING_METHODS.POST, request),
  creditReadiness: (request: PurchaseReturnCreditReadinessRequest):
    Promise<PurchaseReturnCreditReadinessResult> =>
    call(PURCHASE_RETURN_CREDIT_METHODS.CHECK, request),
  postCredit: (request: PostPurchaseReturnCreditRequest): Promise<PurchaseReturnCreditReadinessResult> =>
    call(PURCHASE_RETURN_CREDIT_METHODS.POST, request),
  integrity: (request: PurchaseReturnIntegrityRequest): Promise<PurchaseReturnIntegrityResult> =>
    call(PURCHASE_RETURN_INTEGRITY_METHODS.CHECK, request)
} as const


const EMPTY_ITEMS: readonly PurchaseReturnSummary[] = []
const EMPTY_TOTALS: readonly PurchaseReturnCurrencyTotal[] = []
const EMPTY_UNITS: Readonly<Record<string, number>> = {}

function validTotals(value: unknown, maximum: number, minimum = 0): value is readonly PurchaseReturnCurrencyTotal[] {
  return Array.isArray(value) && value.length >= minimum && value.length <= maximum &&
    new Set(value.map(row => row?.currencyCode)).size === value.length &&
    value.every(row => isInventoryRecord(row) && isPurchaseCurrency(row.currencyCode) &&
      isPurchaseNonnegativeInt64(row.grossMinor) && isPurchaseNonnegativeInt64(row.discountMinor) &&
      isPurchaseNonnegativeInt64(row.taxMinor) && isPurchaseNonnegativeInt64(row.totalMinor) &&
      BigInt(row.discountMinor) <= BigInt(row.grossMinor) &&
      BigInt(row.grossMinor) - BigInt(row.discountMinor) + BigInt(row.taxMinor) === BigInt(row.totalMinor))
}

function validUnits(value: unknown): value is Readonly<Record<string, number>> {
  return isInventoryRecord(value) && Object.keys(value).length <= 256 &&
    Object.entries(value).every(([code, minorUnits]) => isPurchaseCurrency(code) && isInventoryInteger(minorUnits, 0, 6))
}

function validSummary(item: PurchaseReturnSummary, q: PurchaseReturnListRequest): boolean {
  return !!item && isInventoryUuid(item.id) && item.legalEntityId === q.legalEntityId && item.branchId === q.branchId &&
    isInventoryUuid(item.supplierPartyId) && isInventoryUuid(item.originalPurchaseInvoiceId) &&
    (!q.status || q.status === item.status) && (!q.supplierPartyId || q.supplierPartyId === item.supplierPartyId) &&
    (!q.originalPurchaseInvoiceId || q.originalPurchaseInvoiceId === item.originalPurchaseInvoiceId) &&
    typeof item.returnCode === 'string' && item.returnCode.length > 0 && item.returnCode.length <= 64 &&
    (item.originalInvoiceCode === undefined || typeof item.originalInvoiceCode === 'string') &&
    (item.supplierNameSnapshot === undefined || typeof item.supplierNameSnapshot === 'string') &&
    isPurchaseReturnStatus(item.status) && isPurchaseReturnReason(item.reason) && isInventoryVersion(item.version) &&
    isInventoryTimestamp(item.returnDate) && isInventoryTimestamp(item.createdAt) && isInventoryTimestamp(item.updatedAt) &&
    isInventoryInteger(item.expectedLineCount, 1, 100) && isInventoryInteger(item.postedLineCount, 0, item.expectedLineCount) &&
    (item.status !== 'POSTED' || item.postedLineCount === item.expectedLineCount) &&
    validTotals(item.currencyTotals, 2, 1) && validUnits(item.currencyMinorUnits)
}

function validReport(value: PurchaseReturnListResult, q: PurchaseReturnListRequest): boolean {
  return !!value && value.page === q.page && value.pageSize === q.pageSize &&
    Number.isSafeInteger(value.total) && value.total >= 0 &&
    value.totalPages === Math.ceil(value.total / q.pageSize) &&
    Array.isArray(value.items) && value.items.length === Math.min(q.pageSize, Math.max(0, value.total - (q.page - 1) * q.pageSize)) &&
    new Set(value.items.map(item => item?.id)).size === value.items.length &&
    value.items.every(item => validSummary(item, q)) &&
    validTotals(value.postedTotals, 128) && validUnits(value.currencyMinorUnits) &&
    (!q.status || q.status === 'POSTED' || value.postedTotals.length === 0)
}

export function usePurchaseReturnReportPage(identityKey: string, request: PurchaseReturnListRequest | null,
  revision = 0, subscribeToEvents = false) {
  const [reload, setReload] = useState(0)
  const refresh = useCallback(() => setReload(value => value + 1), [])
  const text = request ? JSON.stringify(request) : null
  const scopeKey = JSON.stringify([identityKey, text])
  const [identity, setIdentity] = useState({ scopeKey, generation: 0 })
  const generation = identity.scopeKey === scopeKey ? identity.generation : identity.generation + 1
  if (identity.scopeKey !== scopeKey) setIdentity({ scopeKey, generation })
  const key = JSON.stringify([scopeKey, generation, revision, reload])
  usePurchasingInvalidation(subscribeToEvents && request !== null, refresh)
  const [state, setState] = useState<{ key: string; result: PurchaseReturnListResult | null; error: string | null }>({ key: '', result: null, error: null })
  useEffect(() => {
    if (text === null) return
    let active = true
    const q = JSON.parse(text) as PurchaseReturnListRequest
    void Promise.resolve().then(async () => {
      if (!active) return
      if (!isPurchaseReturnListRequest(q)) throw new Error('INVALID_FORM')
      const response = await purchaseReturnApi.list(q)
      if (!active) return
      if (!validReport(response, q)) throw new Error('INVALID_RESPONSE')
      setState({ key, result: response, error: null })
    }).catch((error: unknown) => {
      if (active) setState({ key, result: null, error: purchasingErrorKey(error) })
    })
    return () => { active = false }
  }, [key, text])
  const available = request !== null && state.key === key
  const result = available ? state.result : null
  return {
    items: result?.items ?? EMPTY_ITEMS,
    total: result?.total ?? 0,
    postedTotals: result?.postedTotals ?? EMPTY_TOTALS,
    currencyMinorUnits: result?.currencyMinorUnits ?? EMPTY_UNITS,
    loading: request !== null && !available,
    error: available ? state.error : null,
    refresh
  }
}
