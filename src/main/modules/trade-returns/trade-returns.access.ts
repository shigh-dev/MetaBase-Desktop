import {RpcFault,type RpcContext} from '../../platform/ipc/rpc-router'
import {authorizeFeatureOperation} from '../../platform/authorization/feature.authorization'
import {authorizeAccounting,ACCOUNTING_PERMISSIONS,requireAccountingDevice} from '../accounting/accounting.access'
import {authorizePartiesOperation,PARTIES_PERMISSIONS} from '../parties/parties.permissions'
import {authorizeInventoryOperation,INVENTORY_PERMISSIONS} from '../inventory/inventory.permission-definitions'
import {SALES_RETURNS_PERMISSIONS} from '../sales-returns/sales-returns.access'
import {authorizePurchaseReturnOperation,PURCHASE_RETURN_PERMISSIONS} from '../purchase-returns/purchase-returns.permission-definitions'
import {samePaymentsActor,requirePaymentsActiveDevice} from '../payments/payments.access'
import {localSalesOwnerBlocker} from '../sales/sales.orders.lifecycle.approval'
import type {AuthorizedFeatureActor} from '../../platform/authorization/feature.authorization'
import type {Tx} from '../payments/payments.party-settlements.integrity'
import type {PaymentBranchScope} from '../../../shared/contracts/payments/payment-common'
export const TRADE_RETURNS_GATE='sales-returns.rpc.access' as const
export async function authorizePaperReturn(ctx:RpcContext,q:PaymentBranchScope,direction:'SALES'|'PURCHASE',write:boolean){
 const scope={scope:'BRANCH' as const,legalEntityId:q.legalEntityId,branchId:q.branchId}
 const actor=direction==='SALES'?await authorizeFeatureOperation(ctx,SALES_RETURNS_PERMISSIONS.VIEW,scope):await authorizePurchaseReturnOperation(ctx,PURCHASE_RETURN_PERMISSIONS.VIEW,q.legalEntityId,q.branchId)
 const grants=await Promise.all([authorizePartiesOperation(ctx,PARTIES_PERMISSIONS.VIEW),authorizePartiesOperation(ctx,PARTIES_PERMISSIONS.SENSITIVE_VIEW),authorizeAccounting(ctx,ACCOUNTING_PERMISSIONS.JOURNALS_VIEW,q.legalEntityId),authorizeInventoryOperation(ctx,INVENTORY_PERMISSIONS.BALANCES_VIEW,q.legalEntityId,q.branchId),...(write?[authorizeAccounting(ctx,ACCOUNTING_PERMISSIONS.POSTING_MANAGE,q.legalEntityId),authorizeAccounting(ctx,ACCOUNTING_PERMISSIONS.JOURNALS_MANAGE,q.legalEntityId),authorizeAccounting(ctx,ACCOUNTING_PERMISSIONS.PERIODS_MANAGE,q.legalEntityId),authorizeInventoryOperation(ctx,INVENTORY_PERMISSIONS.MOVEMENTS_POST,q.legalEntityId,q.branchId),...(direction==='SALES'?[authorizeFeatureOperation(ctx,SALES_RETURNS_PERMISSIONS.MANAGE,scope),authorizeFeatureOperation(ctx,SALES_RETURNS_PERMISSIONS.APPROVE,scope),authorizeFeatureOperation(ctx,SALES_RETURNS_PERMISSIONS.STOCK,scope)]:[authorizePurchaseReturnOperation(ctx,PURCHASE_RETURN_PERMISSIONS.MANAGE,q.legalEntityId,q.branchId),authorizePurchaseReturnOperation(ctx,PURCHASE_RETURN_PERMISSIONS.LOCAL,q.legalEntityId,q.branchId),authorizePurchaseReturnOperation(ctx,PURCHASE_RETURN_PERMISSIONS.POST,q.legalEntityId,q.branchId)])]:[])])
 if(grants.some(g=>!samePaymentsActor(actor,g)))throw new RpcFault('ACCESS_DENIED')
 return actor
}
export async function requirePaperReturnScope(tx:Tx,actor:AuthorizedFeatureActor,q:PaymentBranchScope,write:boolean){
 await requireAccountingDevice(tx,actor,q.legalEntityId,q.branchId);await requirePaymentsActiveDevice(tx,actor,q.legalEntityId,q.branchId)
 if(write&&(await localSalesOwnerBlocker(tx,actor,q.legalEntityId,q.branchId)||await tx.userMembership.count({where:{tenantId:actor.tenantId,status:{notIn:['REVOKED','LEFT']}}})!==1))throw new RpcFault('ACCESS_DENIED')
 return {tenantId:actor.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId}
}
