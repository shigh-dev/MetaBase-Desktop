import { randomUUID } from 'node:crypto'
import type { Prisma, LedgerAccount } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { RpcContext } from '../../platform/ipc/rpc-router'
import { ACCOUNTING_PERMISSIONS, authorizeAccounting, requireAccountingDevice } from './accounting.access'
import { audit, fiscalBoundary } from '../purchasing/purchasing.invoices.accounting-setup'
import { authorizePartyFinancialOperation, type PartiesActor } from '../parties/parties.permissions'
import type { PartyOpeningScope, PartyOpeningType } from '../../../shared/contracts/party-opening'

type Tx = Prisma.TransactionClient
const fail = (): never => { throw new RpcFault('CONFLICT') }
const MAX = 9223372036854775807n
export async function authorizePartyOpening(context: RpcContext, scope: PartyOpeningScope, write: boolean): Promise<PartiesActor> {
  const actor = await authorizePartyFinancialOperation(context,write)
  const permissions = write
    ? [ACCOUNTING_PERMISSIONS.JOURNALS_VIEW,ACCOUNTING_PERMISSIONS.JOURNALS_MANAGE,ACCOUNTING_PERMISSIONS.POSTING_MANAGE,ACCOUNTING_PERMISSIONS.ACCOUNTS_MANAGE,ACCOUNTING_PERMISSIONS.PERIODS_MANAGE]
    : [ACCOUNTING_PERMISSIONS.JOURNALS_VIEW]
  for (const code of permissions) {
    const candidate = await authorizeAccounting(context,code,scope.legalEntityId)
    if (candidate.tenantId !== actor.tenantId || candidate.userId !== actor.userId ||
      candidate.deviceId !== actor.deviceId || candidate.sessionId !== actor.sessionId ||
      candidate.membershipId !== actor.membershipId) throw new RpcFault('ACCESS_DENIED')
  }
  return actor
}
export async function requirePartyOpeningScope(tx: Tx, actor: PartiesActor, scope: PartyOpeningScope) {
  await requireAccountingDevice(tx, actor, scope.legalEntityId, scope.branchId)
  return {tenantId:actor.tenantId,legalEntityId:scope.legalEntityId,branchId:scope.branchId}
}
export async function preparePartyOpeningPeriod(tx: Tx, actor: PartiesActor, scope: PartyOpeningScope, base: string, now: Date) {
  const entity = {tenantId:actor.tenantId,legalEntityId:scope.legalEntityId}
  const settings = await tx.legalEntitySettings.findFirst({where:entity})
  if (!settings || settings.functionalCurrencyCode !== base || settings.moneyRoundingMode !== 'HALF_UP') return fail()
  const fields = {createdById:actor.userId,updatedById:actor.userId,originDeviceId:actor.deviceId}
  const log = (type:string,id:string,state:Prisma.InputJsonObject) => audit(tx,actor,scope.legalEntityId,type,id,null,state,null,1,true,scope.branchId)
  const years = await tx.fiscalYear.findMany({where:{...entity,startsAt:{lte:now},endsAt:{gt:now}},take:2})
  if (years.length > 1) return fail()
  let year = years[0]
  if (!year) {
    if (settings.fiscalCalendarType !== 'GREGORIAN') return fail()
    const zone=settings.defaultTimeZone, localYear=Number(new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',calendar:'gregory',numberingSystem:'latn'}).format(now))
    const startYear=fiscalBoundary(localYear,settings.fiscalYearStartMonth,settings.fiscalYearStartDay,zone)>now?localYear-1:localYear
    const startsAt=fiscalBoundary(startYear,settings.fiscalYearStartMonth,settings.fiscalYearStartDay,zone)
    const endsAt=fiscalBoundary(startYear+1,settings.fiscalYearStartMonth,settings.fiscalYearStartDay,zone)
    if (await tx.fiscalYear.count({where:{...entity,startsAt:{lt:endsAt},endsAt:{gt:startsAt}}})) return fail()
    year=await tx.fiscalYear.create({data:{...entity,code:`FY-${startYear}`,name:`FY-${startYear}`,calendarType:'GREGORIAN',timeZone:zone,startsAt,endsAt,status:'OPEN',openedAt:now}})
    await log('FISCAL_YEAR',year.id,{code:year.code,status:'OPEN',startsAt:startsAt.toISOString(),endsAt:endsAt.toISOString()})
  }
  if(year.status!=='OPEN'||!year.openedAt||year.openedAt>now||year.closedAt||year.lockedAt||year.closingStartedAt) return fail()
  if(await tx.fiscalYear.count({where:{...entity,id:{not:year.id},startsAt:{lt:year.endsAt},endsAt:{gt:year.startsAt}}}))return fail()
  const periods=await tx.accountingPeriod.findMany({where:{...entity,startsAt:{lte:now},endsAt:{gt:now}},take:2})
  if(periods.length>1)return fail()
  let period=periods[0]
  if(!period){
    if(await tx.accountingPeriod.count({where:{...entity,startsAt:{lt:year.endsAt},endsAt:{gt:year.startsAt}}}))return fail()
    period=await tx.accountingPeriod.create({data:{...entity,...fields,fiscalYearId:year.id,baseCurrencyCode:base,periodCode:`${year.code}-01`,name:`${year.code}-01`,periodNumber:1,type:'REGULAR',status:'OPEN',startsAt:year.startsAt,endsAt:year.endsAt,allowManualPosting:false,allowAutomaticPosting:true,allowBackdatedPosting:false,openedAt:now,openedById:actor.userId}})
    await log('ACCOUNTING_PERIOD',period.id,{status:'OPEN',baseCurrencyCode:base})
  }
  if(period.fiscalYearId!==year.id||period.status!=='OPEN'||period.type!=='REGULAR'||!period.allowAutomaticPosting||
    !period.openedAt||period.openedAt>now||!period.openedById||period.closedAt||period.lockedAt||period.softClosedAt||
    period.baseCurrencyCode!==base||period.startsAt<year.startsAt||period.endsAt>year.endsAt||period.version>=2147483647||
    period.postedEntryCount<0n||period.expectedEntryCount<period.postedEntryCount||period.expectedEntryCount>=MAX)return fail()
  if(await tx.accountingPeriod.count({where:{...entity,id:{not:period.id},startsAt:{lt:period.endsAt},endsAt:{gt:period.startsAt}}}))return fail()
  return period
}
export async function preparePartyOpeningAccount(tx:Tx,actor:PartiesActor,scope:PartyOpeningScope,partyId:string,kind:PartyOpeningType,currency:string,base:string,now:Date){
  const entity={tenantId:actor.tenantId,legalEntityId:scope.legalEntityId}
  const foreign=currency!==base
  const code=kind==='RECEIVABLE'?'SAL-AR':'PUR-AP'
  const spec = kind==='RECEIVABLE'
    ? {name:'Trade receivables',type:'ASSET' as const,normalBalance:'DEBIT' as const,sourceKey:'METABASE:SALES_ACCOUNTING_V1'}
    : {name:'Trade payables',type:'LIABILITY' as const,normalBalance:'CREDIT' as const,sourceKey:'METABASE:PURCHASE_ACCOUNTING_V1'}
  const fields={createdById:actor.userId,updatedById:actor.userId,originDeviceId:actor.deviceId}
  const log=(type:string,id:string,state:Prisma.InputJsonObject,before:Prisma.InputJsonObject|null=null,version=1)=>
    audit(tx,actor,scope.legalEntityId,type,id,before,state,before?version-1:null,version,true,scope.branchId)
  const accountScope={...entity,partyId,currencyCode:currency,accountType:kind}
  let account=await tx.partyAccount.findFirst({where:accountScope})
  // Existing FX-specific accounts are historical identities: never relink them
  // or rewrite their journals. New accounts share the normal invoice ledger.
  const linked=account?.ledgerAccountId?await tx.ledgerAccount.findFirst({where:{...entity,id:account.ledgerAccountId}}):null
  if(account?.ledgerAccountId&&!linked)return fail()
  const legacy=foreign&&linked?.code===`${code}-${currency}`
  if(linked&&linked.code!==code&&!legacy)return fail()
  async function ledger(def:{code:string;name:string;type:'ASSET'|'LIABILITY'|'EQUITY';normalBalance:'DEBIT'|'CREDIT';sourceKey:string;requiresPartyAccount:boolean;currencyCode:string|null}):Promise<LedgerAccount>{
    const shared=def.requiresPartyAccount&&def.currencyCode===null&&(def.code==='SAL-AR'||def.code==='PUR-AP')
    const policy=def.currencyCode?'SPECIFIC_CURRENCY' as const:shared&&foreign?'MULTI_CURRENCY' as const:'BASE_ONLY' as const
    let a=await tx.ledgerAccount.findFirst({where:{...entity,code:def.code}})
    if(!a){
      a=await tx.ledgerAccount.create({data:{...entity,...fields,...def,normalizedName:def.name.toLowerCase(),currencyPolicy:policy,status:'ACTIVE',activatedAt:now,isPostable:true,allowAutomaticPosting:true,allowManualPosting:false}})
      await log('LEDGER_ACCOUNT',a.id,{code:a.code,type:a.type,normalBalance:a.normalBalance,status:'ACTIVE',currencyPolicy:policy})
    }
    const policyMatches=shared?(a.currencyPolicy==='BASE_ONLY'||a.currencyPolicy==='MULTI_CURRENCY'):a.currencyPolicy===policy
    if(a.sourceKey!==def.sourceKey||a.type!==def.type||a.normalBalance!==def.normalBalance||a.requiresPartyAccount!==def.requiresPartyAccount||
      !policyMatches||a.currencyCode!==def.currencyCode||a.status!=='ACTIVE'||a.archivedAt||!a.isPostable||!a.allowAutomaticPosting||
      a.allowManualPosting||a.isCashAccount||a.isBankAccount||a.isTaxAccount||a.requiresBankReconciliation||a.version>=2147483647){
      console.warn('[MetaBase] Party opening ledger conflict:',{reason:'OPENING_LEDGER_INCOMPATIBLE',ledgerCode:def.code,actualPolicy:a.currencyPolicy})
      return fail()
    }
    // Same verified control ledger and same identity; widen currency support
    // only for an authorized, unprotected system account, transactionally.
    if(shared&&foreign&&a.currencyPolicy==='BASE_ONLY'){
      if(a.isSystemProtected||a.version>=2147483646)return fail()
      const changed=await tx.ledgerAccount.updateMany({where:{...entity,id:a.id,version:a.version,sourceKey:def.sourceKey,
        status:'ACTIVE',currencyPolicy:'BASE_ONLY',currencyCode:null,isSystemProtected:false},
        data:{currencyPolicy:'MULTI_CURRENCY',updatedById:actor.userId,version:{increment:1}}})
      if(changed.count!==1)return fail()
      await log('LEDGER_ACCOUNT',a.id,{currencyPolicy:'MULTI_CURRENCY'},{currencyPolicy:'BASE_ONLY'},a.version+1)
      a={...a,currencyPolicy:'MULTI_CURRENCY',updatedById:actor.userId,version:a.version+1}
    }
    return a
  }
  const control=await ledger({code:legacy?`${code}-${currency}`:code,...spec,
    sourceKey:legacy?'METABASE:PARTY_OPENING_FX_V1':spec.sourceKey,requiresPartyAccount:true,currencyCode:legacy?currency:null})
  const equity=await ledger({code:'OPN-EQUITY',name:'Opening balance equity',type:'EQUITY',normalBalance:'CREDIT',sourceKey:'METABASE:OPENING_ACCOUNTING_V1',requiresPartyAccount:false,currencyCode:null})
  if(!account){
    const id=randomUUID()
    account=await tx.partyAccount.create({data:{...accountScope,...fields,id,accountCode:'PAC-'+id.replace(/-/g,''),ledgerAccountId:control.id,status:'ACTIVE',openingBalanceMinor:0n}})
    await log('PARTY_ACCOUNT',account.id,{accountCode:account.accountCode,accountType:kind,ledgerAccountId:control.id,currencyCode:currency})
  }else{
    if(account.status!=='ACTIVE'||account.archivedAt||account.closedAt||account.suspendedAt||account.requireCreditApproval||
      account.openingBalanceMinor!==0n||account.version>=2147483647||(account.ledgerAccountId!==null&&account.ledgerAccountId!==control.id))return fail()
    if(!account.ledgerAccountId){
      if(account.isSystemProtected||account.openingBalanceDate||account.openingBalanceReference||account.lastActivityAt||
        await tx.journalLine.count({where:{...entity,partyAccountId:account.id}})||
        await tx.payment.count({where:{...entity,partyAccountId:account.id}})||
        await tx.paymentAllocation.count({where:{...entity,partyAccountId:account.id}})||
        await tx.refund.count({where:{...entity,partyAccountId:account.id}}))return fail()
      const old=account
      account=await tx.partyAccount.update({where:{id:account.id,version:account.version},data:{ledgerAccountId:control.id,updatedById:actor.userId,version:{increment:1}}})
      await log('PARTY_ACCOUNT',account.id,{ledgerAccountId:control.id},{ledgerAccountId:old.ledgerAccountId},account.version)
    }
  }
  return {account,control,equity}
}
