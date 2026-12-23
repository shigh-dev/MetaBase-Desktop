import { isCurrencyCode } from '../../money'
// src/shared/contracts/sales/sales-returns/sales-return-credit.ts
import { hasExactInventoryKeys,isInventoryBranchScope,isInventoryRecord,isInventoryUuid,isInventoryVersion,isInventoryUnsignedInt64 } from '../../inventory-validation'

export const SALES_RETURN_CREDIT_METHODS={PREVIEW:'sales-returns.credit.preview'} as const
export interface SalesReturnCreditScope {readonly legalEntityId:string;readonly branchId:string;readonly salesReturnId:string}
export interface SalesReturnCreditPreview extends SalesReturnCreditScope {readonly version:number;readonly currencyCode:string;readonly minorUnits:number;readonly creditMinor:string;readonly costMinor:string;readonly costCurrencyCode?:string;readonly costMinorUnits?:number;readonly outstandingBeforeMinor:string;readonly outstandingAfterMinor:string;readonly customerCreditAfterMinor:string;readonly fingerprint:string|null;readonly blockers:readonly string[];readonly canPost:boolean}
export function isSalesReturnCreditScope(v:unknown):v is SalesReturnCreditScope{return isInventoryRecord(v)&&hasExactInventoryKeys(v,['legalEntityId','branchId','salesReturnId'])&&isInventoryBranchScope(v)&&isInventoryUuid(v.salesReturnId)}
const MAX=9223372036854775807n
export function allocateReturnCost(originalCost:bigint,originalQuantity:bigint,previousQuantity:bigint,quantity:bigint):bigint{
 if(originalCost<0n||originalCost>MAX||originalQuantity<=0n||originalQuantity>MAX||previousQuantity<0n||quantity<=0n||previousQuantity+quantity>originalQuantity)throw new RangeError('INVALID_RETURN_COST')
 const cumulative=(q:bigint)=>(originalCost*q+originalQuantity/2n)/originalQuantity
 return cumulative(previousQuantity+quantity)-cumulative(previousQuantity)
}
export function calculateReturnCredit(total:bigint,paid:bigint,alreadyCredited:bigint,credit:bigint):{outstandingBefore:bigint;outstandingAfter:bigint;customerCreditAfter:bigint}{
 if(total<=0n||total>MAX||paid<0n||paid>total||alreadyCredited<0n||credit<=0n||alreadyCredited+credit>total)throw new RangeError('INVALID_RETURN_CREDIT')
 const before=total-paid-alreadyCredited,after=before-credit
 return {outstandingBefore:before>0n?before:0n,outstandingAfter:after>0n?after:0n,customerCreditAfter:after<0n?-after:0n}
}
export function isMatchingReturnCreditPreview(v:unknown,q:SalesReturnCreditScope):v is SalesReturnCreditPreview{
 return isInventoryRecord(v)&&v.legalEntityId===q.legalEntityId&&v.branchId===q.branchId&&v.salesReturnId===q.salesReturnId&&isInventoryVersion(v.version)&&(isCurrencyCode(v.currencyCode))&&typeof v.minorUnits==='number'&&Number.isInteger(v.minorUnits)&&v.minorUnits>=0&&v.minorUnits<=6&&isInventoryUnsignedInt64(v.creditMinor)&&isInventoryUnsignedInt64(v.costMinor)&&(v.costCurrencyCode===undefined&&v.costMinorUnits===undefined||isCurrencyCode(v.costCurrencyCode)&&typeof v.costMinorUnits==='number'&&Number.isInteger(v.costMinorUnits)&&v.costMinorUnits>=0&&v.costMinorUnits<=6)&&isInventoryUnsignedInt64(v.outstandingBeforeMinor)&&isInventoryUnsignedInt64(v.outstandingAfterMinor)&&isInventoryUnsignedInt64(v.customerCreditAfterMinor)&&Array.isArray(v.blockers)&&v.blockers.every(x=>typeof x==='string'&&/^[A-Z_]+$/.test(x))&&typeof v.canPost==='boolean'&&(v.canPost?v.blockers.length===0&&typeof v.fingerprint==='string'&&/^[a-f0-9]{64}$/.test(v.fingerprint):v.blockers.length>0&&v.fingerprint===null)
}
