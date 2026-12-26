// src/shared/contracts/purchase-invoices.ts
import {
  hasOnlyInventoryKeys, isInventoryCode, isInventoryEventKey,
  isInventoryOptional, isInventoryPage, isInventoryRecord,
  isInventoryText, isInventoryTimestamp, isInventoryUuid, isInventoryVersion, isPurchaseCurrency,
  isPurchaseNonnegativeInt64, isInventoryInteger
} from './purchasing-validation'
import type { PurchaseCurrency } from './purchasing-validation'

import { isInvoiceLabor, laborAmount } from './invoice-labor'
import type { InvoiceLabor } from './invoice-labor'

export const PURCHASE_INVOICE_METHODS = {
  LIST: 'purchasing.invoices.list',
  GET: 'purchasing.invoices.get',
  CREATE_FROM_RECEIPT: 'purchasing.invoices.create-from-receipt',
  CONFIRM_LOCAL: 'purchasing.invoices.confirm-local',
  POST: 'purchasing.invoices.post',
  ACCOUNTING_SETUP: 'purchasing.invoices.accounting-setup',
  PRICING_PREVIEW: 'purchasing.invoices.pricing-preview'
} as const

export const PURCHASE_INVOICE_STATUSES = [
  'DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'POSTED', 'VOIDED', 'CANCELLED'
] as const
export type PurchaseInvoiceStatus = (typeof PURCHASE_INVOICE_STATUSES)[number]

export interface CreatePurchaseInvoiceFromReceiptRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly goodsReceiptId: string
  readonly invoiceCode?: string
  readonly idempotencyKey: string
  readonly discountBasisPoints?: number
  readonly labor?: InvoiceLabor
  readonly expectedPricingFingerprint?: string
  readonly supplierInvoiceNumber?: string | null
  readonly supplierInvoiceDate?: string | null
  readonly description?: string | null
}

export const PURCHASE_INVOICE_SEARCH_MAX_LENGTH = 100

export function isPurchaseInvoiceSearch(value: unknown): value is string {
  return typeof value === 'string' && (value === '' || isInventoryText(value, PURCHASE_INVOICE_SEARCH_MAX_LENGTH))
}

export interface PurchaseInvoiceListRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly page: number
  readonly pageSize: number
  readonly supplierPartyId?: string
  readonly status?: PurchaseInvoiceStatus
}

export interface PurchaseInvoiceIdRequest {
  readonly legalEntityId: string
  readonly branchId: string
  readonly invoiceId: string
}

export interface PurchaseInvoiceSummary {
  readonly id: string
  readonly invoiceCode: string
  readonly status: PurchaseInvoiceStatus
  readonly legalEntityId: string
  readonly branchId: string
  readonly purchaseOrderId: string | null
  readonly supplierPartyId: string
  readonly supplierName: string
  readonly expectedLineCount: number
  readonly version: number
  readonly invoiceDate: string
  readonly createdAt: string
  readonly updatedAt: string
}

export interface PurchaseInvoiceLineRecord {
  readonly id: string
  readonly lineKey: string
  readonly lineNumber: number
  readonly goodsReceiptId: string | null
  readonly goodsReceiptLineId: string | null
  readonly purchaseOrderLineId: string | null
  readonly productId: string
  readonly productName: string
  readonly productCode: string | null
  readonly variantName: string | null
  readonly unitName: string | null
  readonly unitCode: string | null
  readonly productVariantId: string
  readonly unitId: string
  readonly currencyCode: PurchaseCurrency
  readonly invoicedQuantityScaled: string
  readonly invoicedBaseQuantityScaled: string
  readonly quantityScale: number
  readonly baseQuantityScale: number
  readonly unitPriceScaled: string
  readonly unitPriceScale: number
  readonly grossAmountMinor: string
  readonly taxMinor: string
  readonly discountMinor: string
  readonly lineTotalMinor: string
}

export interface PurchaseInvoiceRecord extends PurchaseInvoiceSummary {
  readonly source: 'GOODS_RECEIPT'
  readonly receiptCode?: string
  readonly currencyMinorUnits?: Readonly<Partial<Record<PurchaseCurrency, number>>>
  readonly canConfirmLocal?: boolean
  readonly postingBlocker?: PurchaseInvoicePostingBlocker | null
  readonly journalCode?: string
  readonly goodsReceiptId: string
  readonly supplierInvoiceNumber: string | null
  readonly supplierInvoiceDate: string | null
  readonly description: string | null
  readonly currencyTotals: readonly {
    readonly currencyCode: PurchaseCurrency
    readonly grossMinor: string
    readonly taxMinor: string
    readonly discountMinor: string
    readonly totalMinor: string
    readonly laborFeeMinor?: string
  }[]
  readonly lines: readonly PurchaseInvoiceLineRecord[]
}

export interface PurchaseInvoiceListResult {
  readonly items: readonly PurchaseInvoiceSummary[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
  readonly totalPages: number
}

export function isCreatePurchaseInvoiceFromReceiptRequest(
  value: unknown
): value is CreatePurchaseInvoiceFromReceiptRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'goodsReceiptId', 'invoiceCode',
    'idempotencyKey', 'supplierInvoiceNumber', 'supplierInvoiceDate', 'description',
    'discountBasisPoints', 'expectedPricingFingerprint', 'labor'
  ]) && isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) &&
    isInventoryUuid(value.goodsReceiptId) &&
    isInventoryOptional(value, 'invoiceCode', isInventoryCode) &&
    isInventoryEventKey(value.idempotencyKey) &&
    isInventoryOptional(value, 'labor', isInvoiceLabor) &&
    isInventoryOptional(value, 'discountBasisPoints', v => isInventoryInteger(v, 0, 9999)) &&
    isInventoryOptional(value, 'expectedPricingFingerprint', v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)) &&
    isInventoryOptional(value, 'supplierInvoiceNumber',
      (item) => item === null || isInventoryText(item, 120)) &&
    isInventoryOptional(value, 'supplierInvoiceDate',
      (item) => item === null || isInventoryTimestamp(item)) &&
    isInventoryOptional(value, 'description',
      (item) => item === null || isInventoryText(item, 1000))
}

export function isPurchaseInvoiceListRequest(value: unknown): value is PurchaseInvoiceListRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'page', 'pageSize', 'supplierPartyId', 'status'
  ]) && isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) &&
    isInventoryPage(value) &&
    isInventoryOptional(value, 'supplierPartyId', isInventoryUuid) &&
    isInventoryOptional(value, 'status', (status) => typeof status === 'string' &&
      PURCHASE_INVOICE_STATUSES.some((candidate) => candidate === status))
}

export function isPurchaseInvoiceIdRequest(value: unknown): value is PurchaseInvoiceIdRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'invoiceId'
  ]) && isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) &&
    isInventoryUuid(value.invoiceId)
}

export interface ConfirmLocalPurchaseInvoiceRequest extends PurchaseInvoiceIdRequest {
  readonly version: number
  readonly confirmed: true
}

export function isConfirmLocalPurchaseInvoiceRequest(
  value: unknown
): value is ConfirmLocalPurchaseInvoiceRequest {
  return isInventoryRecord(value) && hasOnlyInventoryKeys(value, [
    'legalEntityId', 'branchId', 'invoiceId', 'version', 'confirmed'
  ]) && isInventoryUuid(value.legalEntityId) && isInventoryUuid(value.branchId) &&
    isInventoryUuid(value.invoiceId) && isInventoryVersion(value.version) &&
    value.confirmed === true
}

export type PurchaseInvoicePostingBlocker =
  'ACCESS_DENIED' | 'INVOICE_INVALID' | 'BASE_CURRENCY_REQUIRED' |
  'PERIOD_NOT_READY' | 'RULES_NOT_READY' | 'ACCOUNTS_NOT_READY' |
  'RECEIPT_ALREADY_ACCOUNTED'

export type PostPurchaseInvoiceRequest = ConfirmLocalPurchaseInvoiceRequest
export const isPostPurchaseInvoiceRequest = isConfirmLocalPurchaseInvoiceRequest

export interface PurchaseAccountingSetupScope {
  readonly legalEntityId: string
  readonly branchId: string
  readonly goodsReceiptId: string
}
export type PurchaseAccountingSetupRequest = PurchaseAccountingSetupScope & {
  readonly enableRecoverableTax?: boolean
} & (
  { readonly action: 'PREVIEW' } |
  { readonly action: 'APPLY'; readonly fingerprint: string; readonly confirmed: true }
)
export const PURCHASE_ACCOUNTING_SETUP_ACTIONS = [
  'CREATE_FISCAL_YEAR', 'OPEN_FISCAL_YEAR', 'CREATE_PERIOD', 'ENABLE_PERIOD',
  'CREATE_LEDGER_ACCOUNTS', 'CREATE_RULES', 'CREATE_PAYABLE', 'LINK_PAYABLE',
  'CREATE_TAX_ACCOUNT', 'ENABLE_TAX_RULES'
] as const
export type PurchaseAccountingSetupAction = (typeof PURCHASE_ACCOUNTING_SETUP_ACTIONS)[number]
export interface PurchaseAccountingSetupResult extends PurchaseAccountingSetupScope {
  readonly fingerprint: string
  readonly recoverableTaxEnabled: boolean
  readonly actions: readonly PurchaseAccountingSetupAction[]
  readonly currencyCode: PurchaseCurrency
  readonly startsAt: string
  readonly endsAt: string
  readonly timeZone: string
  readonly applied: boolean
}
export function isPurchaseAccountingSetupRequest(value: unknown): value is PurchaseAccountingSetupRequest {
  if (!isInventoryRecord(value) || !isInventoryUuid(value.legalEntityId) ||
    !isInventoryUuid(value.branchId) || !isInventoryUuid(value.goodsReceiptId)) return false
  if (!isInventoryOptional(value, 'enableRecoverableTax', v => typeof v === 'boolean')) return false
  const keys = ['legalEntityId', 'branchId', 'goodsReceiptId', 'action', 'enableRecoverableTax']
  return value.action === 'PREVIEW' ? hasOnlyInventoryKeys(value, keys) :
    value.action === 'APPLY' && hasOnlyInventoryKeys(value, [...keys, 'fingerprint', 'confirmed']) &&
    typeof value.fingerprint === 'string' && /^[a-f0-9]{64}$/.test(value.fingerprint) && value.confirmed === true
}
export function isMatchingPurchaseAccountingSetup(value: unknown, request: PurchaseAccountingSetupRequest): value is PurchaseAccountingSetupResult {
  return isInventoryRecord(value) && value.legalEntityId === request.legalEntityId && value.branchId === request.branchId &&
    value.goodsReceiptId === request.goodsReceiptId && typeof value.fingerprint === 'string' && /^[a-f0-9]{64}$/.test(value.fingerprint) &&
    typeof value.recoverableTaxEnabled === 'boolean' &&
    (request.enableRecoverableTax !== true || value.recoverableTaxEnabled === true) &&
    isPurchaseCurrency(value.currencyCode) && isInventoryTimestamp(value.startsAt) &&
    isInventoryTimestamp(value.endsAt) && Date.parse(value.startsAt) < Date.parse(value.endsAt) &&
    isInventoryText(value.timeZone, 100, true) && Array.isArray(value.actions) && value.actions.length <= PURCHASE_ACCOUNTING_SETUP_ACTIONS.length &&
    value.actions.every(a => PURCHASE_ACCOUNTING_SETUP_ACTIONS.some(k => k === a)) && new Set(value.actions).size === value.actions.length &&
    value.applied === (request.action === 'APPLY') && (request.action !== 'APPLY' || value.fingerprint === request.fingerprint)
}

export interface PurchaseInvoicePricingPreview {
  readonly legalEntityId: string
  readonly branchId: string
  readonly goodsReceiptId: string
  readonly discountBasisPoints: number
  readonly fingerprint: string
  readonly canCreate: boolean
  readonly currencies: readonly {
    readonly currencyCode: PurchaseCurrency
    readonly minorUnits: number
    readonly grossMinor: string
    readonly discountMinor: string
    readonly taxMinor: string
    readonly withholdingMinor: string
    readonly totalMinor: string
    readonly laborFeeMinor?: string
  }[]
}

export function isMatchingPurchaseInvoicePricingPreview(value: unknown, request: CreatePurchaseInvoiceFromReceiptRequest): value is PurchaseInvoicePricingPreview {
  if (!isInventoryRecord(value) || value.legalEntityId !== request.legalEntityId || value.branchId !== request.branchId ||
    value.goodsReceiptId !== request.goodsReceiptId || value.discountBasisPoints !== (request.discountBasisPoints ?? 0) ||
    typeof value.fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(value.fingerprint) || typeof value.canCreate !== 'boolean' ||
    !Array.isArray(value.currencies) || value.currencies.length < 1 || value.currencies.length > 2) return false
  const codes = new Set<string>()
  let blocked = false
  for (const row of value.currencies) {
    if (!isInventoryRecord(row) || !isPurchaseCurrency(row.currencyCode) || codes.has(row.currencyCode) ||
      !isInventoryInteger(row.minorUnits, 0, 6) || !isPurchaseNonnegativeInt64(row.grossMinor) ||
      !isPurchaseNonnegativeInt64(row.discountMinor) || !isPurchaseNonnegativeInt64(row.taxMinor) ||
      !isPurchaseNonnegativeInt64(row.withholdingMinor) || !isPurchaseNonnegativeInt64(row.totalMinor)) return false
    const gross = BigInt(row.grossMinor), discount = BigInt(row.discountMinor), tax = BigInt(row.taxMinor), withholding = BigInt(row.withholdingMinor)
    const fee = laborAmount(request.labor, row.currencyCode)
    if ((row.laborFeeMinor ?? '0') !== fee.toString() || discount > gross || gross - discount + tax - withholding + fee !== BigInt(row.totalMinor)) return false
    if (withholding !== 0n || BigInt(row.totalMinor) <= 0n) blocked = true
    codes.add(row.currencyCode)
  }
  return (!request.labor || codes.has(request.labor.currencyCode)) && value.canCreate === !blocked
}
