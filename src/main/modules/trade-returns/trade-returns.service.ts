import {Prisma} from '../../../../generated/prisma/client'
import {connectDatabase} from '../../database/client'
import {RpcFault,type RpcContext} from '../../platform/ipc/rpc-router'
import {authorizePaperReturn,requirePaperReturnScope} from './trade-returns.access'
import {preparePaperReturn,postPaperReturn} from './trade-returns.posting'
import {correctPaperReturn} from './trade-returns.correction'
import {verifyPaperCorrection} from './trade-returns.correction.integrity'
import {verifyPaperReturn} from './trade-returns.integrity'
import {readSettlementAccount} from '../payments/payments.party-settlements.integrity'
import {readAllocationTarget} from '../payments/payments.party-allocation.service'
import type {PaperReturnPreviewRequest,PaperReturnPost,PaperReturnCorrectionRequest} from '../../../shared/contracts/legacy-trade-evidence'
import type {PaperReturnQuery,PaperSourceDirectory,PaperSourceQuery} from '../../../shared/contracts/trade-returns'
type PaperReturnHistoryItem = {
 id: string
 reference: string
 sourceReference: string
 description: string
 partyName: string
 amountMinor: string
 costMinor: string
 currencyCode: string
 minorUnits: number
 postedAt: string
 journalId: string
 correction: {
  id: string
  reference: string
  description: string
  postedAt: string
  journalId: string
 } | null
}

const options={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:60000} as const
async function authority(ctx:RpcContext,q:PaperReturnPreviewRequest){
 // Full cross-direction paper workspace requires both read permissions, then write authority for the actual opening type.
 const actor=await authorizePaperReturn(ctx,q,'SALES',false)
 const other=await authorizePaperReturn(ctx,q,'PURCHASE',false)
 if(actor.tenantId!==other.tenantId||actor.userId!==other.userId||actor.deviceId!==other.deviceId||actor.sessionId!==other.sessionId||actor.membershipId!==other.membershipId)throw new RpcFault('ACCESS_DENIED')
 const db=await connectDatabase()
 const o=await db.partyOpening.findFirst({where:{tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId,id:q.source.openingId},select:{accountType:true}})
 if(!o)throw new RpcFault('INVALID_REQUEST')
 const write=await authorizePaperReturn(ctx,q,o.accountType==='RECEIVABLE'?'SALES':'PURCHASE',true)
 if(write.tenantId!==actor.tenantId||write.userId!==actor.userId||write.deviceId!==actor.deviceId||write.sessionId!==actor.sessionId||write.membershipId!==actor.membershipId)throw new RpcFault('ACCESS_DENIED')
 return {actor,db}
}
export const tradeReturnsService={
 async preview(ctx:RpcContext,q:PaperReturnPreviewRequest){const {actor,db}=await authority(ctx,q);return db.$transaction(async tx=>(await preparePaperReturn(tx,actor,await requirePaperReturnScope(tx,actor,q,true),q,new Date())).preview,options)},
 async post(ctx:RpcContext,q:PaperReturnPost){const {actor,db}=await authority(ctx,q);return db.$transaction(async tx=>postPaperReturn(tx,actor,await requirePaperReturnScope(tx,actor,q,true),q),options)},
 async correct(ctx:RpcContext,q:PaperReturnCorrectionRequest){
  const db=await connectDatabase(),a=await authorizePaperReturn(ctx,q,'SALES',false),b=await authorizePaperReturn(ctx,q,'PURCHASE',false)
  if(a.tenantId!==b.tenantId||a.userId!==b.userId||a.sessionId!==b.sessionId||a.deviceId!==b.deviceId||a.membershipId!==b.membershipId)throw new RpcFault('ACCESS_DENIED')
  const doc=await db.legacyTradeReturn.findFirst({where:{id:q.returnId,evidence:{opening:{tenantId:a.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId}}},include:{evidence:{include:{opening:true}}}})
  if(!doc)throw new RpcFault('INVALID_REQUEST')
  const actor=await authorizePaperReturn(ctx,q,doc.evidence.opening.accountType==='RECEIVABLE'?'SALES':'PURCHASE',true)
  if(actor.tenantId!==a.tenantId||actor.userId!==a.userId||actor.sessionId!==a.sessionId||actor.membershipId!==a.membershipId||actor.deviceId!==a.deviceId)throw new RpcFault('ACCESS_DENIED')
  return db.$transaction(async tx=>correctPaperReturn(tx,actor,await requirePaperReturnScope(tx,actor,q,true),q),options)
 },
 async history(ctx:RpcContext,q:PaperReturnQuery){
  const actor=await authorizePaperReturn(ctx,q,q.direction,false),db=await connectDatabase()
  return db.$transaction(async tx=>{
   const scope=await requirePaperReturnScope(tx,actor,q,false),where={evidence:{opening:{...scope,accountType:q.direction==='SALES'?'RECEIVABLE' as const:'PAYABLE' as const}}}
   const [rows,total]=await Promise.all([tx.legacyTradeReturn.findMany({where,include:{correction:true,evidence:{include:{opening:{include:{party:{select:{displayName:true}}}}}}},orderBy:[{postedAt:'desc'},{id:'desc'}],skip:(q.page-1)*q.pageSize,take:q.pageSize}),tx.legacyTradeReturn.count({where})])
   const items: PaperReturnHistoryItem[] = []
   for(const r of rows){const o=r.evidence.opening;await verifyPaperReturn(tx,r,r.evidence,o);if(r.correction)await verifyPaperCorrection(tx,r.correction,r,r.evidence,o);items.push({id:r.id,reference:r.reference,sourceReference:r.evidence.reference,description:r.description,partyName:o.party.displayName,amountMinor:r.amountMinor.toString(),costMinor:r.costMinor.toString(),currencyCode:o.currencyCode,minorUnits:o.currencyMinorUnits,postedAt:r.postedAt.toISOString(),journalId:r.journalId,correction:r.correction?{id:r.correction.id,reference:r.correction.reference,description:r.correction.description,postedAt:r.correction.postedAt.toISOString(),journalId:r.correction.journalId}:null})}
   return {items,total,page:q.page,pageSize:q.pageSize}
  },options)
 },
 async sources(ctx:RpcContext,q:PaperSourceQuery):Promise<PaperSourceDirectory>{
  const actor=await authorizePaperReturn(ctx,q,q.direction,false),db=await connectDatabase()
  return db.$transaction(async tx=>{
   const scope=await requirePaperReturnScope(tx,actor,q,false)
   const rows=await tx.partyOpening.findMany({where:{...scope,reversesOpeningId:null,reversedBy:null,accountType:q.direction==='SALES'?'RECEIVABLE':'PAYABLE',...(q.openingSearch?{OR:[{documentCode:{contains:q.openingSearch}},{paperReference:{contains:q.openingSearch}},{party:{displayName:{contains:q.openingSearch}}}]}:{})},include:{party:{select:{displayName:true}}},orderBy:[{postedAt:'desc'},{id:'desc'}],take:q.pageSize+1,skip:(q.page-1)*q.pageSize})
   const openings:PaperSourceDirectory['openings']=[]
   for(const o of rows.slice(0,q.pageSize)){if(o.currencyCode!==o.baseCurrencyCode)continue;const {account}=await readSettlementAccount(tx,scope,o.partyAccountId),target=await readAllocationTarget(tx,scope,account,'OPENING',o.id,true);if(target.outstanding>0n)openings.push({id:o.id,code:o.documentCode,partyName:o.party.displayName,currencyCode:o.currencyCode,minorUnits:o.currencyMinorUnits,outstandingMinor:target.outstanding.toString()})}
   const variants=await tx.productVariant.findMany({where:{tenantId:scope.tenantId,status:'ACTIVE',isReturnable:true,product:{status:'ACTIVE',trackInventory:true,isReturnable:true,trackLots:false,trackSerialNumbers:false,requiresExpiryDate:false,baseUnitId:{not:null}},...(q.productSearch?{OR:[{displayName:{contains:q.productSearch}},{sku:{contains:q.productSearch}},{product:{name:{contains:q.productSearch}}}]}:{})},select:{id:true,productId:true,displayName:true,sku:true,product:{select:{id:true,name:true,baseUnitId:true}}},orderBy:[{productId:'asc'},{id:'asc'}],skip:((q.productPage??1)-1)*100,take:101})
   const units=await tx.unit.findMany({where:{id:{in:variants.flatMap(v=>v.product.baseUnitId?[v.product.baseUnitId]:[])},status:'ACTIVE'},select:{id:true,quantityScale:true}})
   const warehouses=await tx.warehouse.findMany({where:{...scope,status:'ACTIVE',archivedAt:null,isVirtualWarehouse:false,isQuarantineWarehouse:false,requireLocationTracking:false,requireBinTracking:false,...(q.warehouseSearch?{name:{contains:q.warehouseSearch}}:{})},select:{id:true,name:true},orderBy:[{name:'asc'},{id:'asc'}],skip:((q.warehousePage??1)-1)*100,take:101})
   const openingMore=rows.length>q.pageSize,productMore=variants.length>100,warehouseMore=warehouses.length>100
   return {openings,products:variants.slice(0,100).flatMap(v=>{const p=v.product,u=units.find(u=>u.id===p.baseUnitId);return u?[{id:p.id,variantId:v.id,unitId:u.id,label:p.name+' · '+(v.displayName??v.sku??''),scale:u.quantityScale}]:[]}),warehouses:warehouses.slice(0,100).map(w=>({id:w.id,label:w.name})),truncated:openingMore||productMore||warehouseMore,openingMore,productMore,warehouseMore}

  },options)
 }
}
