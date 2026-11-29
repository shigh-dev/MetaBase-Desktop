// src/shared/contracts/purchase-returns.ts
import {
  hasOnlyInventoryKeys, isInventoryCode, isInventoryEventKey,
  isInventoryOptional, isInventoryPage, isInventoryPositiveInt64,
  isInventoryRecord, isInventoryText, isInventoryUuid, isInventoryVersion
} from './purchasing-validation'
import type { PurchaseCurrency } from './purchasing-validation'

export const PURCHASE_RETURN_STATUSES = [
  'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'POSTED', 'VOIDED', 'CANCELLED'
] as const
export type PurchaseReturnStatus = (typeof PURCHASE_RETURN_STATUSES)[number]

export const PURCHASE_RETURN_REASONS = [
  'DAMAGED', 'DEFECTIVE', 'EXPIRED', 'WRONG_PRODUCT', 'EXCESS_QUANTITY',
  'QUALITY_FAILURE', 'PRICE_CORRECTION', 'AGREEMENT', 'OTHER'
] as const
export type PurchaseReturnReason = (typeof PURCHASE_RETURN_REASONS)[number]

export const PURCHASE_RETURN_DISPOSITIONS = [
  'RETURN_TO_SUPPLIER', 'SCRAP', 'QUARANTINE', 'KEEP_WITH_CREDIT', 'OTHER'
] as const
export type PurchaseReturnDisposition = (typeof PURCHASE_RETURN_DISPOSITIONS)[number]

export const PURCHASE_RETURN_DRAFT_METHODS = {
  LIST: 'purchase-returns.returns.list',
  GET: 'purchase-returns.returns.get',
  CREATE: 'purchase-returns.returns.create',
  SOURCE_LIST: 'purchase-returns.returns.source-list',
  SOURCE_LINES: 'purchase-returns.returns.source-lines',
  REPLACE_DRAFT: 'purchase-returns.returns.replace-draft'
} as const

export interface PurchaseReturnLineDraft {
  readonly lineKey: string
  readonly originalPurchaseInvoiceLineId: string
  readonly returnedQuantityScaled: string
  readonly reason: PurchaseReturnReason
  readonly disposition: 'RETURN_TO_SUPPLIER'
}

export interface PurchaseReturnDraftFields {
  readonly reason: PurchaseReturnReason
  readonly description?: string | null
  readonly lines: readonly PurchaseReturnLineDraft[]
}

export interface CreatePurchaseReturnDraftRequest extends PurchaseReturnDraftFields {
  readonly legalEntityId: string
  readonly branchId: string
  readonly originalPurchaseInvoiceId: string
  readonly returnCode?: string
  readonly idempotencyKey: string
}

export interface ReplacePurchaseReturnDraftRequest extends PurchaseReturnDraftFields {
  readonly legalEntityId: string
  readonly branchId: string
  readonly returnId: string
  readonly version: number
}

export interface PurchaseReturnListRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly page: number
  readonly pageSize: number
  readonly supplierPartyId?: string
  readonly originalPurchaseInvoiceId?: string
  readonly status?: PurchaseReturnStatus
  readonly search?: string
}

export interface PurchaseReturnIdRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly returnId: string
}

export interface PurchaseReturnSummary {
  readonly id: string
  readonly returnCode: string
  readonly originalInvoiceCode?: string
  readonly supplierNameSnapshot?: string
  readonly currencyMinorUnits?: Readonly<Record<string,number>>
  readonly currencyTotals?: readonly PurchaseReturnCurrencyTotal[]
  readonly legalEntityId: string
  readonly branchId: string
  readonly supplierPartyId: string
  readonly originalPurchaseInvoiceId: string
  readonly status: PurchaseReturnStatus
  readonly reason: PurchaseReturnReason
  readonly returnDate: string
  readonly expectedLineCount: number
  readonly postedLineCount: number
  readonly version: number
  readonly createdAt: string
  readonly updatedAt: string
}

export interface PurchaseReturnLineRecord {
  readonly id: string
  readonly lineKey: string
  readonly lineNumber: number
  readonly originalPurchaseInvoiceLineId: string
  readonly warehouseId: string | null
  readonly status: string
  readonly reason: PurchaseReturnReason
  readonly disposition: PurchaseReturnDisposition
  readonly productId: string
  readonly productVariantId: string
  readonly productNameSnapshot: string
  readonly unitId: string
  readonly unitOwnerKey: string
  readonly currencyCode: PurchaseCurrency
  readonly returnedQuantityScaled: string
  readonly returnedBaseQuantityScaled: string
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly conversionNumerator: string
  readonly conversionDenominator: string
  readonly originalUnitPriceScaled: string
  readonly returnUnitPriceScaled: string
  readonly unitPriceScale: number
  readonly grossAmountMinor: string
  readonly discountMinor: string
  readonly taxMinor: string
  readonly lineTotalMinor: string
  readonly version: number
}

export interface PurchaseReturnCurrencyTotal {
  readonly currencyCode: PurchaseCurrency
  readonly grossMinor: string
  readonly discountMinor: string
  readonly taxMinor: string
  readonly totalMinor: string
}

export interface PurchaseReturnRecord extends PurchaseReturnSummary {
  readonly description: string | null
  readonly supplierNameSnapshot: string
  readonly requiresApproval: boolean
  readonly requiresStockIssue: boolean
  readonly currencyTotals: readonly PurchaseReturnCurrencyTotal[]
  readonly lines: readonly PurchaseReturnLineRecord[]
}

export interface PurchaseReturnListResult {
  readonly items: readonly PurchaseReturnSummary[]
  readonly postedTotals?: readonly PurchaseReturnCurrencyTotal[]
  readonly currencyMinorUnits?: Readonly<Record<string,number>>
  readonly page: number
  readonly pageSize: number
  readonly total: number
  readonly totalPages: number
}

export function isPurchaseReturnStatus(input: unknown): input is PurchaseReturnStatus {
  return typeof input === 'string' && PURCHASE_RETURN_STATUSES.some((value) => value === input)
}

export function isPurchaseReturnReason(input: unknown): input is PurchaseReturnReason {
  return typeof input === 'string' && PURCHASE_RETURN_REASONS.some((value) => value === input)
}

export function isPhysicalPurchaseReturnReason(input: unknown): input is PurchaseReturnReason {
  return isPurchaseReturnReason(input) && ![
    'EXPIRED', 'PRICE_CORRECTION', 'AGREEMENT'
  ].includes(input)
}

export function isPurchaseReturnLineDraft(input: unknown): input is PurchaseReturnLineDraft {
  return isInventoryRecord(input) && hasOnlyInventoryKeys(input, [
    'lineKey', 'originalPurchaseInvoiceLineId', 'returnedQuantityScaled',
    'reason', 'disposition'
  ]) && isInventoryEventKey(input.lineKey) &&
    isInventoryUuid(input.originalPurchaseInvoiceLineId) &&
    isInventoryPositiveInt64(input.returnedQuantityScaled) &&
    isPhysicalPurchaseReturnReason(input.reason) &&
    input.disposition === 'RETURN_TO_SUPPLIER'
}

export function isPurchaseReturnDraftFields(input: unknown): input is PurchaseReturnDraftFields {
  if (!isInventoryRecord(input) || !isPhysicalPurchaseReturnReason(input.reason) ||
    !isInventoryOptional(input, 'description', (value) => value === null || isInventoryText(value, 1000)) ||
    !Array.isArray(input.lines) || input.lines.length < 1 || input.lines.length > 100 ||
    !input.lines.every(isPurchaseReturnLineDraft)) return false
  const lines = input.lines as PurchaseReturnLineDraft[]
  return new Set(lines.map((line) => line.lineKey)).size === lines.length &&
    new Set(lines.map((line) => line.originalPurchaseInvoiceLineId)).size === lines.length
}

export function isCreatePurchaseReturnDraftRequest(input: unknown): input is CreatePurchaseReturnDraftRequest {
  return isPurchaseReturnDraftFields(input) && isInventoryRecord(input) &&
    hasOnlyInventoryKeys(input, [
      'legalEntityId', 'branchId', 'originalPurchaseInvoiceId', 'returnCode',
      'idempotencyKey', 'reason', 'description', 'lines'
    ]) && isInventoryUuid(input.legalEntityId) && isInventoryUuid(input.branchId) &&
    isInventoryUuid(input.originalPurchaseInvoiceId) &&
    isInventoryOptional(input, 'returnCode', isInventoryCode) && isInventoryEventKey(input.idempotencyKey)
}

export function isReplacePurchaseReturnDraftRequest(input: unknown): input is ReplacePurchaseReturnDraftRequest {
  return isPurchaseReturnDraftFields(input) && isInventoryRecord(input) &&
    hasOnlyInventoryKeys(input, [
      'legalEntityId', 'branchId', 'returnId', 'version', 'reason', 'description', 'lines'
    ]) && isInventoryUuid(input.legalEntityId) && isInventoryUuid(input.branchId) &&
    isInventoryUuid(input.returnId) && isInventoryVersion(input.version)
}

export function isPurchaseReturnListRequest(input: unknown): input is PurchaseReturnListRequest {
  return isInventoryRecord(input) && hasOnlyInventoryKeys(input, [
    'legalEntityId', 'branchId', 'page', 'pageSize', 'supplierPartyId',
    'originalPurchaseInvoiceId', 'status', 'search'
  ]) && isInventoryUuid(input.legalEntityId) && isInventoryUuid(input.branchId) &&
    isInventoryPage(input) &&
    isInventoryOptional(input, 'supplierPartyId', isInventoryUuid) &&
    isInventoryOptional(input, 'originalPurchaseInvoiceId', isInventoryUuid) &&
    isInventoryOptional(input, 'status', isPurchaseReturnStatus) && isInventoryOptional(input,'search',v=>typeof v==='string'&&v.length<=80)
}

export function isPurchaseReturnIdRequest(input: unknown): input is PurchaseReturnIdRequest {
  return isInventoryRecord(input) && hasOnlyInventoryKeys(input, [
    'legalEntityId', 'branchId', 'returnId'
  ]) && isInventoryUuid(input.legalEntityId) && isInventoryUuid(input.branchId) &&
    isInventoryUuid(input.returnId)
}

export interface PurchaseReturnSourceListRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly page: number
  readonly pageSize: number
  readonly search: string
}
export interface PurchaseReturnSourceOption {
  readonly id: string
  readonly invoiceCode: string
  readonly supplierName: string
  readonly invoiceDate: string
}
export interface PurchaseReturnSourceListResult {
  readonly items: readonly PurchaseReturnSourceOption[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
  readonly totalPages: number
}
export interface PurchaseReturnSourceLinesRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly invoiceId: string
  readonly returnId?: string
}
export interface PurchaseReturnSourceLineOption {
  readonly id: string
  readonly productName: string
  readonly variantName: string | null
  readonly unitName: string | null
  readonly quantityScale: number
  readonly availableQuantityScaled: string
}
export interface PurchaseReturnSourceLinesResult extends PurchaseReturnSourceOption {
  readonly legalEntityId: string
  readonly branchId: string
  readonly items: readonly PurchaseReturnSourceLineOption[]
}
export function isPurchaseReturnSourceListRequest(input: unknown): input is PurchaseReturnSourceListRequest {
  return isInventoryRecord(input) && hasOnlyInventoryKeys(input, [
    'legalEntityId', 'branchId', 'page', 'pageSize', 'search'
  ]) && isInventoryUuid(input.legalEntityId) && isInventoryUuid(input.branchId) &&
    isInventoryText(input.search, 120) && isInventoryPage(input) && input.pageSize <= 25
}
export function isPurchaseReturnSourceLinesRequest(input: unknown): input is PurchaseReturnSourceLinesRequest {
  return isInventoryRecord(input) && hasOnlyInventoryKeys(input, [
    'legalEntityId', 'branchId', 'invoiceId', 'returnId'
  ]) && isInventoryUuid(input.legalEntityId) && isInventoryUuid(input.branchId) &&
    isInventoryUuid(input.invoiceId) && isInventoryOptional(input, 'returnId', isInventoryUuid)
}
