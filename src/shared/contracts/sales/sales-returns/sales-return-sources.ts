// src/shared/contracts/sales/sales-returns/sales-return-sources.ts
import { hasExactInventoryKeys, isInventoryBranchScope, isInventoryInteger, isInventoryRecord, isInventoryText, isInventoryUuid, isInventoryUnsignedInt64, isInventoryScale } from '../../inventory-validation'

export const SALES_RETURN_SOURCE_METHODS = { LIST: 'sales-returns.sources.list', GET: 'sales-returns.sources.get' } as const
export interface ReturnBranchScope { readonly legalEntityId: string; readonly branchId: string }
export interface SalesReturnSourceQuery extends ReturnBranchScope { readonly search: string; readonly page: number; readonly pageSize: number }
export interface SalesReturnSourceId extends ReturnBranchScope { readonly invoiceId: string }
export interface SalesReturnSourceOption { readonly id: string; readonly invoiceCode: string; readonly customerName: string; readonly postedAt: string }
export interface SalesReturnSourceLine { readonly id: string; readonly productName: string; readonly unitName: string; readonly quantityScale: number; readonly remainingQuantityScaled: string }
export interface SalesReturnSourcePage extends ReturnBranchScope { readonly items: readonly SalesReturnSourceOption[]; readonly page: number; readonly pageSize: number; readonly total: number }
export interface SalesReturnSourceDetail extends ReturnBranchScope, SalesReturnSourceOption { readonly lines: readonly SalesReturnSourceLine[] }
export function isSalesReturnSourceQuery(v: unknown): v is SalesReturnSourceQuery {
  return isInventoryRecord(v) && hasExactInventoryKeys(v,['legalEntityId','branchId','search','page','pageSize']) && isInventoryBranchScope(v) && isInventoryText(v.search,100) && isInventoryInteger(v.page,1,100000) && isInventoryInteger(v.pageSize,1,25)
}
export function isSalesReturnSourceId(v: unknown): v is SalesReturnSourceId {
  return isInventoryRecord(v) && hasExactInventoryKeys(v,['legalEntityId','branchId','invoiceId']) && isInventoryBranchScope(v) && isInventoryUuid(v.invoiceId)
}
function isOption(v: unknown): v is SalesReturnSourceOption {
  return isInventoryRecord(v) && isInventoryUuid(v.id) && typeof v.invoiceCode === 'string' && !!v.invoiceCode && typeof v.customerName === 'string' && typeof v.postedAt === 'string' && Number.isFinite(Date.parse(v.postedAt))
}
export function isMatchingReturnSourcePage(v: unknown,q: SalesReturnSourceQuery): v is SalesReturnSourcePage {
  return isInventoryRecord(v) && v.legalEntityId === q.legalEntityId && v.branchId === q.branchId && v.page === q.page && v.pageSize === q.pageSize && isInventoryInteger(v.total,0,Number.MAX_SAFE_INTEGER) && Array.isArray(v.items) && v.items.length <= q.pageSize && v.items.every(isOption) && new Set(v.items.map(row=>row.id)).size === v.items.length
}
export function isMatchingReturnSourceDetail(v: unknown,q: SalesReturnSourceId): v is SalesReturnSourceDetail {
  return isInventoryRecord(v) && v.legalEntityId === q.legalEntityId && v.branchId === q.branchId && isOption(v) && v.id === q.invoiceId && Array.isArray(v.lines) && v.lines.length <= 100 && v.lines.every(row=>isInventoryRecord(row) && isInventoryUuid(row.id) && typeof row.productName === 'string' && typeof row.unitName === 'string' && isInventoryScale(row.quantityScale) && isInventoryUnsignedInt64(row.remainingQuantityScaled)) && new Set(v.lines.map(row=>row.id)).size === v.lines.length
}
export function remainingReturnQuantity(original: bigint, recorded: bigint, posted: bigint, pending: bigint): bigint {
  if (original<=0n || recorded<0n || posted<0n || pending<0n) throw new RangeError('INVALID_RETURN_QUANTITY')
  const remaining=original-(recorded>posted?recorded:posted)-pending
  if(remaining<0n) throw new RangeError('INVALID_RETURN_QUANTITY')
  return remaining
}
export function parseReturnQuantity(text: string, scale: number): string | null {
  const normalized=text.trim().replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace('٫','.')
  if(!isInventoryScale(scale)||!/^\d{1,19}(?:\.\d{1,18})?$/.test(normalized)) return null
  const [whole,fraction='']=normalized.split('.')
  if(fraction.length>scale) return null
  const result=BigInt(whole+fraction.padEnd(scale,'0')).toString()
  return isInventoryUnsignedInt64(result)&&result!=='0'?result:null
}
