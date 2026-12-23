import { isCurrencyCode } from '../../money'
// src/shared/contracts/sales/sales-returns/sales-return-posting.ts
import { hasExactInventoryKeys, isInventoryRecord, isInventoryVersion, isInventoryUuid, isInventoryUnsignedInt64 } from '../../inventory-validation'
import { isSalesReturnCreditScope } from './sales-return-credit'
import type { SalesReturnCreditScope, SalesReturnCreditPreview } from './sales-return-credit'

export const SALES_RETURN_POSTING_METHODS = { PREVIEW: 'sales-returns.posting.preview', POST: 'sales-returns.posting.post' } as const
export interface SalesReturnPostingRequest extends SalesReturnCreditScope {
  readonly version: number
  readonly fingerprint: string
  readonly confirmed: true
}
export interface SalesReturnPostingResult extends SalesReturnCreditScope {
  readonly version: number
  readonly status: 'POSTED'
  readonly journalCode: string
  readonly creditMinor: string
  readonly costMinor: string
  readonly currencyCode: string
  readonly stockMovementIds: readonly string[]
  readonly refundPerformed: false
}
export type SalesReturnPostingPreview = SalesReturnCreditPreview
export function isSalesReturnPostingRequest(value: unknown): value is SalesReturnPostingRequest {
  if (!isInventoryRecord(value) || !hasExactInventoryKeys(value, ['legalEntityId', 'branchId', 'salesReturnId', 'version', 'fingerprint', 'confirmed'])) return false
  return isSalesReturnCreditScope({legalEntityId:value.legalEntityId,branchId:value.branchId,salesReturnId:value.salesReturnId}) && isInventoryVersion(value.version) && value.version < 2147483647 && typeof value.fingerprint === 'string' && /^[a-f0-9]{64}$/.test(value.fingerprint) && value.confirmed === true
}
export function isMatchingSalesReturnPostingResult(value: unknown, scope: SalesReturnCreditScope): value is SalesReturnPostingResult {
  return isInventoryRecord(value) && value.legalEntityId === scope.legalEntityId && value.branchId === scope.branchId && value.salesReturnId === scope.salesReturnId && isInventoryVersion(value.version) && value.status === 'POSTED' && typeof value.journalCode === 'string' && /^SRTJ-\d{6,12}$/.test(value.journalCode) && isInventoryUnsignedInt64(value.creditMinor) && value.creditMinor !== '0' && isInventoryUnsignedInt64(value.costMinor) && value.costMinor !== '0' && (isCurrencyCode(value.currencyCode)) && Array.isArray(value.stockMovementIds) && value.stockMovementIds.length > 0 && value.stockMovementIds.length <= 100 && value.stockMovementIds.every(isInventoryUuid) && new Set(value.stockMovementIds).size === value.stockMovementIds.length && value.refundPerformed === false
}
