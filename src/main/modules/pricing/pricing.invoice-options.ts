import type { Prisma } from '../../../../generated/prisma/client'
import type { InvoicePriceTarget } from '../../../shared/contracts/invoice-line-selection'
import { resolvePriceQuote } from './pricing.resolver'
import { RpcFault } from '../../platform/ipc/rpc-router'
type Tx=Prisma.TransactionClient
export function invoicePriceListWhere(tenantId:string,legalEntityId:string,at:Date,purchase:boolean,target?:InvoicePriceTarget):Prisma.PriceListWhereInput {
 return {tenantId,status:'ACTIVE',archivedAt:null,type:purchase?'PURCHASE_REFERENCE':{in:['RETAIL','WHOLESALE']},
 customerGroupKey:null,contractReference:null,currency:{is:{status:'ACTIVE',minorUnits:{gte:0,lte:6}}},
 AND:[{OR:[{legalEntityId},{legalEntityId:null}]},{OR:[{effectiveFrom:null},{effectiveFrom:{lte:at}}]},
 {OR:[{effectiveUntil:null},{effectiveUntil:{gt:at}}]}],
 ...(target?{items:{some:{tenantId,productId:target.productId,unitId:target.unitId,status:'ACTIVE',archivedAt:null,
 taxIncluded:false,unitPriceScaled:{gt:0n},effectiveFrom:{lte:at},
 AND:[{OR:[{productVariantId:target.productVariantId},{productVariantId:null}]},{OR:[{effectiveUntil:null},{effectiveUntil:{gt:at}}]}]}}}:{})}
}
export async function invoiceListQuote(tx:Tx,tenantId:string,legalEntityId:string,at:Date,purchase:boolean,input:InvoicePriceTarget & {priceListId:string;currencyCode:string;orderedQuantityScaled:string;quantityScale:number}){
 const unit=await tx.unit.findFirst({where:{id:input.unitId,status:'ACTIVE',archivedAt:null,OR:[{tenantId},{tenantId:null}]},select:{ownerKey:true}})
 const list=await tx.priceList.findFirst({where:{...invoicePriceListWhere(tenantId,legalEntityId,at,purchase,input),id:input.priceListId,currencyCode:input.currencyCode},select:{currencyCode:true}})
 if(!unit||!list)throw new RpcFault('INVALID_REQUEST')
 const quote=await resolvePriceQuote(tx,tenantId,{productId:input.productId,productVariantId:input.productVariantId,unitId:input.unitId,
 unitOwnerKey:unit.ownerKey,currencyCode:list.currencyCode,quantityScaled:input.orderedQuantityScaled,quantityScale:input.quantityScale,
 at:at.toISOString(),legalEntityId,type:purchase?'PURCHASE_REFERENCE':'RETAIL',priceListId:input.priceListId})
 if(!quote||quote.taxIncluded||quote.priceListId!==input.priceListId||BigInt(quote.unitPriceScaled)<=0n)throw new RpcFault('INVALID_REQUEST')
 return quote
}
