import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import type { CatalogRpcErrorCode } from '../../../shared/contracts/rpc'
import { CATALOG_PERMISSIONS as P, normalizeCatalogName, isCatalogUnitListRequest, isCatalogIdRequest,
 isCatalogUnitCreateRequest, isCatalogUnitUpdateRequest, isCatalogStatusRequest,
 isCatalogUnitVisibilityRequest, isCatalogUnitDeleteRequest } from '../../../shared/contracts/catalog'
import type { CatalogUnit, CatalogUnitCreateRequest, CatalogUnitUpdateRequest, CatalogUnitListRequest,
 CatalogIdRequest, CatalogListResult, CatalogStatusRequest, CatalogUnitVisibilityRequest, CatalogUnitDeleteRequest } from '../../../shared/contracts/catalog'
import { authorizeCatalogOperation } from './catalog.permissions'
import { selectableCatalogUnits } from './catalog.unit-visibility'
type Tx = Prisma.TransactionClient
function fail(code: CatalogRpcErrorCode): never { throw new RpcFault(code) }
function visible(tenantId:string): Prisma.UnitWhereInput {
 return { OR: [{tenantId,ownerKey:tenantId},{tenantId:null}] }
}
function toUnit(
  value: {
    id: string
    tenantId: string | null
    ownerKey: string
    code: string
    name: string
    pluralName: string | null
    shortName: string | null
    symbol: string | null
    description: string | null
    dimension: CatalogUnit['dimension']
    system: CatalogUnit['system']
    status: CatalogUnit['status']
    isStandard: boolean
    isSystemProtected: boolean
    allowsFractionalQuantity: boolean
    quantityScale: number
    sortOrder: number
    version: number
    createdAt: Date
    updatedAt: Date
  }, visibility?: { hidden: boolean; version: number }
): CatalogUnit {
  return {
    id: value.id,
    tenantId: value.tenantId,
    ownerKey: value.ownerKey,
    code: value.code,
    name: value.name,
    pluralName: value.pluralName,
    shortName: value.shortName,
    symbol: value.symbol,
    description: value.description,
    dimension: value.dimension,
    system: value.system,
    status: value.status,
    isStandard: value.isStandard,
    isSystemProtected: value.isSystemProtected,
    isReadOnly: value.tenantId === null || value.isSystemProtected || value.isStandard,
    hidden: visibility?.hidden ?? false, visibilityVersion: visibility?.version ?? 0,
    allowsFractionalQuantity:
      value.allowsFractionalQuantity,
    quantityScale: value.quantityScale,
    sortOrder: value.sortOrder,
    version: value.version,
    createdAt: value.createdAt.toISOString(),
    updatedAt: value.updatedAt.toISOString()
  }
}


async function inUse(tx:Tx,id:string) {
 const row=await tx.unit.findUnique({where:{id},select:{_count:{select:{
 productsAsBaseUnit:true,productUnits:true,conversionsFrom:true,conversionsTo:true,priceListItems:true,
 branchPrices:true,priceChanges:true,stockMovements:true,stockBalances:true,stockReservations:true,
 stockAdjustmentUnits:true,stockCountLines:true,stockLots:true,stockAllocations:true,stockTransferLines:true,
 purchaseOrderLines:true,goodsReceiptLines:true,purchaseInvoiceLines:true,purchaseReturnLines:true,
 salesOrderLines:true,deliveryNoteLines:true,salesInvoiceLines:true,salesReturnLines:true,expenseLines:true
 }}}})
 if(!row) return fail('CATALOG_UNIT_NOT_FOUND')
 return Object.values(row._count).some(n=>n>0)
}
async function own(tx:Tx,tenantId:string,id:string,version:number) {
 const row=await tx.unit.findFirst({where:{id,AND:[visible(tenantId)]}})
 if(!row) return fail('CATALOG_UNIT_NOT_FOUND')
 if(row.tenantId!==tenantId||row.ownerKey!==tenantId||row.isSystemProtected||row.isStandard) return fail('CATALOG_UNIT_READ_ONLY')
 if(row.version!==version||version>=2147483647) return fail('CATALOG_CONCURRENT_MODIFICATION')
 return row
}
function data(q:CatalogUnitCreateRequest) {
 return {code:q.code,name:q.name.trim(),normalizedName:normalizeCatalogName(q.name),pluralName:q.pluralName,
 shortName:q.shortName,symbol:q.symbol,description:q.description,dimension:q.dimension,system:q.system,
 allowsFractionalQuantity:q.allowsFractionalQuantity,quantityScale:q.quantityScale,sortOrder:q.sortOrder}
}
async function checkDuplicate(tx:Tx,tenantId:string,q:CatalogUnitCreateRequest,except?:string) {
 const row=await tx.unit.findFirst({where:{AND:[visible(tenantId),{OR:[{code:q.code},{tenantId,normalizedName:normalizeCatalogName(q.name)}]}],...(except?{id:{not:except}}:{})},select:{id:true,tenantId:true}})
 if(row) fail(row.tenantId===null?'CATALOG_GLOBAL_UNIT_CODE_RESERVED':'CATALOG_DUPLICATE_VALUE')
}
async function transaction<T>(fn:(tx:Tx)=>Promise<T>):Promise<T>{
 const db=await connectDatabase()
 try{return await db.$transaction(fn,{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
 catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError){
 if(e.code==='P2002')return fail('CATALOG_DUPLICATE_VALUE')
 if(e.code==='P2034')return fail('CATALOG_CONCURRENT_MODIFICATION')
 if(e.code==='P2003')return fail('CATALOG_UNIT_IN_USE')
 }throw e}
}
export class CatalogUnitsService {
 async list(context:RpcContext,q:CatalogUnitListRequest):Promise<CatalogListResult<CatalogUnit>>{
 if(!isCatalogUnitListRequest(q))return fail('CATALOG_INVALID_REQUEST')
 const actor=await authorizeCatalogOperation(context,P.VIEW),tenantId=actor.tenantId,search=q.search?.trim()
 const where:Prisma.UnitWhereInput={AND:[q.includeHidden?visible(tenantId):selectableCatalogUnits(tenantId)],
 ...(q.status&&q.status!=='ALL'?{status:q.status}:{}),...(q.dimension?{dimension:q.dimension}:{}),...(q.system?{system:q.system}:{}),
 ...(search?{OR:[{code:{contains:search.toUpperCase()}},{normalizedName:{contains:normalizeCatalogName(search)}},{name:{contains:search}}]}:{})}
 return transaction(async tx=>{const [rows,total]=await Promise.all([tx.unit.findMany({where,include:{tenantVisibility:{where:{tenantId}}},orderBy:[{sortOrder:'asc'},{name:'asc'},{id:'asc'}],skip:(q.page-1)*q.pageSize,take:q.pageSize}),tx.unit.count({where})])
 return {items:rows.map(row=>toUnit(row,row.tenantVisibility[0])),total,page:q.page,pageSize:q.pageSize}})
 }
 async get(context:RpcContext,q:CatalogIdRequest):Promise<CatalogUnit>{
 if(!isCatalogIdRequest(q))return fail('CATALOG_INVALID_REQUEST')
 const {tenantId}=await authorizeCatalogOperation(context,P.VIEW),db=await connectDatabase()
 const row=await db.unit.findFirst({where:{id:q.id,AND:[visible(tenantId)]},include:{tenantVisibility:{where:{tenantId}}}})
 if(!row)return fail('CATALOG_UNIT_NOT_FOUND')
 return toUnit(row,row.tenantVisibility[0])
 }
 async create(context:RpcContext,q:CatalogUnitCreateRequest):Promise<CatalogUnit>{
 if(!isCatalogUnitCreateRequest(q)||q.system!=='CUSTOM')return fail('CATALOG_INVALID_REQUEST')
 const a=await authorizeCatalogOperation(context,P.UNITS_MANAGE)
 return transaction(async tx=>{await checkDuplicate(tx,a.tenantId,q)
 return toUnit(await tx.unit.create({data:{...data(q),tenantId:a.tenantId,ownerKey:a.tenantId,isStandard:false,isSystemProtected:false,status:'ACTIVE',activatedAt:new Date(),createdById:a.userId,updatedById:a.userId,originDeviceId:a.deviceId}}))})
 }
 async update(context:RpcContext,q:CatalogUnitUpdateRequest):Promise<CatalogUnit>{
 if(!isCatalogUnitUpdateRequest(q)||q.system!=='CUSTOM')return fail('CATALOG_INVALID_REQUEST')
 const a=await authorizeCatalogOperation(context,P.UNITS_MANAGE)
 return transaction(async tx=>{const row=await own(tx,a.tenantId,q.id,q.version)
 if(row.status==='ARCHIVED')return fail('CATALOG_UNIT_READ_ONLY')
 if((row.code!==q.code||row.dimension!==q.dimension||row.quantityScale!==q.quantityScale||row.allowsFractionalQuantity!==q.allowsFractionalQuantity)&&await inUse(tx,row.id))return fail('CATALOG_UNIT_IN_USE')
 await checkDuplicate(tx,a.tenantId,q,row.id)
 const changed=await tx.unit.updateMany({where:{id:row.id,tenantId:a.tenantId,version:q.version},data:{...data(q),version:{increment:1},updatedById:a.userId}})
 if(changed.count!==1)return fail('CATALOG_CONCURRENT_MODIFICATION')
 return toUnit(await tx.unit.findUniqueOrThrow({where:{id:row.id}}))})
 }
 async changeStatus(context:RpcContext,q:CatalogStatusRequest):Promise<CatalogUnit>{
 if(!isCatalogStatusRequest(q))return fail('CATALOG_INVALID_REQUEST')
 const a=await authorizeCatalogOperation(context,P.UNITS_MANAGE)
 return transaction(async tx=>{const row=await own(tx,a.tenantId,q.id,q.version)
 if(q.status!=='ACTIVE'&&await inUse(tx,row.id))return fail('CATALOG_UNIT_IN_USE')
 const now=new Date(),changed=await tx.unit.updateMany({where:{id:row.id,tenantId:a.tenantId,version:q.version},
 data:{status:q.status,archivedAt:q.status==='ARCHIVED'?now:null,deactivatedAt:q.status==='ACTIVE'?null:now,...(q.status==='ACTIVE'?{activatedAt:now}:{}),version:{increment:1},updatedById:a.userId}})
 if(changed.count!==1)return fail('CATALOG_CONCURRENT_MODIFICATION')
 return toUnit(await tx.unit.findUniqueOrThrow({where:{id:row.id}}))})
 }
 async visibility(context:RpcContext,q:CatalogUnitVisibilityRequest):Promise<CatalogUnit>{
 if(!isCatalogUnitVisibilityRequest(q))return fail('CATALOG_INVALID_REQUEST')
 const {tenantId}=await authorizeCatalogOperation(context,P.UNITS_MANAGE)
 return transaction(async tx=>{const row=await tx.unit.findFirst({where:{id:q.id,tenantId:null,isSystemProtected:true,isStandard:true}})
 if(!row)return fail('CATALOG_UNIT_READ_ONLY')
 const prior=await tx.tenantUnitVisibility.findUnique({where:{tenantId_unitId:{tenantId,unitId:row.id}}})
 if((prior?.version??0)!==q.version)return fail('CATALOG_CONCURRENT_MODIFICATION')
 const result=prior?await tx.tenantUnitVisibility.update({where:{tenantId_unitId:{tenantId,unitId:row.id}},data:{hidden:q.hidden,version:{increment:1}}}):await tx.tenantUnitVisibility.create({data:{tenantId,unitId:row.id,hidden:q.hidden}})
 return toUnit(row,result)})
 }
 async delete(context:RpcContext,q:CatalogUnitDeleteRequest){
 if(!isCatalogUnitDeleteRequest(q))return fail('CATALOG_INVALID_REQUEST')
 const a=await authorizeCatalogOperation(context,P.UNITS_MANAGE)
 return transaction(async tx=>{const row=await own(tx,a.tenantId,q.id,q.version)
 if(await inUse(tx,row.id))return fail('CATALOG_UNIT_IN_USE')
 const result=await tx.unit.deleteMany({where:{id:row.id,tenantId:a.tenantId,version:q.version}})
 if(result.count!==1)return fail('CATALOG_CONCURRENT_MODIFICATION')
 return {id:row.id,deleted:true as const,version:row.version}})
 }
}
export const catalogUnitsService=new CatalogUnitsService()
