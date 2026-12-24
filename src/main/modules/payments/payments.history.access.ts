import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { authorizeSalesOperation,SALES_PERMISSIONS } from '../sales/sales.permission-definitions'
import { authorizePurchasingOperation,PURCHASING_PERMISSIONS } from '../purchasing/purchasing.permission-definitions'
import { requireAccountingDevice } from '../accounting/accounting.access'
import { requirePaymentsActiveDevice,samePaymentsActor } from './payments.access'
import { authorizePartySettlementRead } from './payments.party-settlements.service'
import type { Scope,Tx } from './payments.party-settlements.integrity'
import type { PaymentBranchScope } from '../../../shared/contracts/payments/payment-common'

// A cross-party view needs the same read grants as both individual invoice histories.
export async function withPaymentHistoryScope<T>(ctx:RpcContext,q:PaymentBranchScope,read:(tx:Tx,actor:AuthorizedFeatureActor,scope:Scope)=>Promise<T>):Promise<T>{
 const actor=await authorizePartySettlementRead(ctx,q)
 const others=await Promise.all([
  authorizeSalesOperation(ctx,SALES_PERMISSIONS.INVOICES_VIEW,q.legalEntityId,q.branchId),
  authorizePurchasingOperation(ctx,PURCHASING_PERMISSIONS.INVOICES_VIEW,q.legalEntityId,q.branchId)
 ])
 if(others.some(other=>!samePaymentsActor(actor,other)))throw new RpcFault('ACCESS_DENIED')
 const db=await connectDatabase()
 return db.$transaction(async tx=>{
  await requirePaymentsActiveDevice(tx,actor,q.legalEntityId,q.branchId)
  await requireAccountingDevice(tx,actor,q.legalEntityId,q.branchId)
  return read(tx,actor,{tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId})
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:60000})
}
