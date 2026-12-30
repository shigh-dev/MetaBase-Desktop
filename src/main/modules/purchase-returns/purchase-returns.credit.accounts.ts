// src\main\modules\purchase-returns\purchase-returns.credit.accounts.ts
import type { LedgerAccount, Prisma } from '../../../../generated/prisma/client'
import type { PurchaseCurrency } from '../../../shared/contracts/purchasing-validation'

export interface VerifiedSupplierPayable {
  readonly currencyCode: PurchaseCurrency
  readonly ready: boolean
  readonly partyAccountId: string | null
}

export async function inspectSupplierPayableAccount(
  tx: Prisma.TransactionClient, scope: {
    readonly tenantId: string
    readonly legalEntityId: string
    readonly supplierPartyId: string
  }, currencyCode: PurchaseCurrency
): Promise<VerifiedSupplierPayable> {
  const accounts = await tx.partyAccount.findMany({ where: {
    tenantId: scope.tenantId, legalEntityId: scope.legalEntityId,
    partyId: scope.supplierPartyId, currencyCode,
    accountType: 'PAYABLE', status: 'ACTIVE', archivedAt: null,
    suspendedAt: null, closedAt: null
  }, select: { id: true, ledgerAccountId: true, requireCreditApproval: true }, take: 2 })
  if (accounts.length !== 1 || !accounts[0].ledgerAccountId ||
    accounts[0].requireCreditApproval) {
    return { currencyCode, ready: false, partyAccountId: null }
  }
  const ledger = await tx.ledgerAccount.findFirst({ where: {
    tenantId: scope.tenantId, legalEntityId: scope.legalEntityId,
    id: accounts[0].ledgerAccountId, status: 'ACTIVE', archivedAt: null,
    type: 'LIABILITY', normalBalance: 'CREDIT', isPostable: true,
    allowAutomaticPosting: true
  }, select: { id: true } })
  return { currencyCode, ready: ledger !== null,
    partyAccountId: ledger ? accounts[0].id : null }
}


import { PurchaseStageFault } from '../purchasing/purchasing.policies'
import type { PurchaseReturnActor } from './purchase-returns.permission-definitions'
import { audit } from '../purchasing/purchasing.invoices.accounting-setup'

export type ReturnVarianceKind='LOSS'|'GAIN'
const varianceSpec=(kind:ReturnVarianceKind)=>kind==='LOSS'?{
  key:'RETURN_COST_LOSS',code:'PUR-RETURN-LOSS',sourceKey:'METABASE:PURCHASE_RETURN_LOSS_V1',
  name:'Purchase return cost variance loss',type:'OTHER_EXPENSE' as const,normalBalance:'DEBIT' as const
}:{
  key:'RETURN_COST_GAIN',code:'PUR-RETURN-GAIN',sourceKey:'METABASE:PURCHASE_RETURN_GAIN_V1',
  name:'Purchase return cost variance gain',type:'OTHER_INCOME' as const,normalBalance:'CREDIT' as const
}
export const returnVarianceKey=(kind:ReturnVarianceKind)=>varianceSpec(kind).key

/** For historical evidence allow archival, but never a different account identity. */
export function isReturnVarianceAccount(account:LedgerAccount,kind:ReturnVarianceKind,active:boolean):boolean{
  const s=varianceSpec(kind)
  return account.code===s.code&&account.sourceKey===s.sourceKey&&account.isSystemProtected&&
    account.type===s.type&&account.normalBalance===s.normalBalance&&account.currencyPolicy==='BASE_ONLY'&&
    account.currencyCode===null&&!account.requiresPartyAccount&&!account.isCashAccount&&!account.isBankAccount&&
    !account.isTaxAccount&&!account.requiresBankReconciliation&&!account.isControlAccount&&
    (!active||(account.status==='ACTIVE'&&!account.archivedAt&&account.isPostable&&
      !account.allowManualPosting&&account.allowAutomaticPosting))
}

/** Provision only from the already authorized atomic return transaction. Readiness is read-only. */
export async function resolveReturnVarianceAccount(tx:Prisma.TransactionClient,actor:PurchaseReturnActor,
  legalEntityId:string,kind:ReturnVarianceKind,now:Date,provision:boolean):Promise<LedgerAccount|null>{
  const s=varianceSpec(kind),scope={tenantId:actor.tenantId,legalEntityId}
  const rows=await tx.ledgerAccount.findMany({where:{...scope,OR:[{code:s.code},{sourceKey:s.sourceKey}]},take:2})
  if(rows.length===1&&isReturnVarianceAccount(rows[0],kind,true))return rows[0]
  if(rows.length!==0){
    if(provision)throw new PurchaseStageFault('CONFLICT','RETURN_VARIANCE_ACCOUNT_POLICY_CONFLICT')
    return null
  }
  if(!provision)return null
  const row=await tx.ledgerAccount.create({data:{...scope,code:s.code,sourceKey:s.sourceKey,name:s.name,
    normalizedName:s.name.toLowerCase(),type:s.type,normalBalance:s.normalBalance,currencyPolicy:'BASE_ONLY',
    status:'ACTIVE',activatedAt:now,isPostable:true,isSystemProtected:true,allowManualPosting:false,
    allowAutomaticPosting:true,requiresPartyAccount:false,requiresBankReconciliation:false,isControlAccount:false,
    isCashAccount:false,isBankAccount:false,isTaxAccount:false,createdById:actor.userId,updatedById:actor.userId,originDeviceId:actor.deviceId}})
  await audit(tx,actor,legalEntityId,'LEDGER_ACCOUNT',row.id,null,{code:row.code,type:row.type,
    normalBalance:row.normalBalance,sourceKey:s.sourceKey,status:'ACTIVE',isSystemProtected:true},null,row.version)
  return row
}
