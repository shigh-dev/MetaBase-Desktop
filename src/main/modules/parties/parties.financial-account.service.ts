import { Prisma } from '../../../../generated/prisma/client'
import { connectDatabase } from '../../database/client'
import { RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import { authorizePartyOpening,requirePartyOpeningScope } from '../accounting/accounting.party-opening.setup'
import { movementKind,numericReceiptNumber,settlementPurposeFromNotes,settlementInvoiceFromNotes } from '../../../shared/contracts/payments/payment-display'
import { partyAccountNormalMinor } from '../../../shared/contracts/party-accounts'
import type { PartyFinancialAccountSummary } from '../../../shared/contracts/party-opening'
import type { PartyStatementRequest,PartyStatementResult,PartyDirectoryRequest,PartyDirectoryResult } from '../../../shared/contracts/party-financial-account'
type Tx=Prisma.TransactionClient
type Scope={tenantId:string;legalEntityId:string;branchId:string}
const opts={isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:60000} as const
const fail=():never=>{throw new RpcFault('CONFLICT')}
// The same scoped ledger summary powers registration, statement and directory.
export async function readPartyFinancialAccounts(tx:Tx,scope:Scope,partyIds:readonly string[]){
 const entity={tenantId:scope.tenantId,legalEntityId:scope.legalEntityId}
 const accounts=await tx.partyAccount.findMany({where:{...entity,partyId:{in:[...partyIds]}},include:{currency:{select:{minorUnits:true}}},orderBy:[{currencyCode:'asc'},{accountType:'asc'},{id:'asc'}],take:5001})
 if(accounts.length>5000)throw new RpcFault('UNAVAILABLE')
 const ids=accounts.map(a=>a.id)
 const where={...entity,partyAccountId:{in:ids},entry:{...scope,status:{in:['POSTED','REVERSED'] as ('POSTED'|'REVERSED')[]}}}
 const groups=await tx.journalLine.groupBy({by:['partyAccountId','currencyCode'],where,_sum:{debitMinor:true,creditMinor:true}})
 const openings=await tx.journalLine.groupBy({by:['partyAccountId','currencyCode'],where:{...where,entry:{...scope,status:'POSTED',sourceType:'PARTY_OPENING'}},_sum:{debitMinor:true,creditMinor:true}})
 const docs=await tx.$queryRaw<Array<{partyAccountId:string;currencyCode:string;net:bigint}>>`
 SELECT "partyAccountId","currencyCode",SUM(CASE WHEN "reversesOpeningId" IS NULL THEN "amountMinor" ELSE -"amountMinor" END) AS "net"
 FROM "PartyOpening" WHERE "tenantId"=${scope.tenantId} AND "legalEntityId"=${scope.legalEntityId}
 AND "branchId"=${scope.branchId} AND "partyId" IN (${Prisma.join(partyIds)}) GROUP BY "partyAccountId","currencyCode"`
 const key=(a:{partyAccountId:string|null;currencyCode:string})=>`${a.partyAccountId}:${a.currencyCode}`
 const byKey=new Map(accounts.map(a=>[key({partyAccountId:a.id,currencyCode:a.currencyCode}),a]))
 if([...groups,...openings,...docs].some(a=>!byKey.has(key(a))))return fail()
 const amounts=(rows:typeof groups)=>new Map(rows.map(a=>[key(a),a._sum]))
 const totals=amounts(groups),open=amounts(openings),net=new Map(docs.map(a=>[key(a),BigInt(a.net)]))
 const result=new Map<string,PartyFinancialAccountSummary[]>(partyIds.map(id=>[id,[]]))
 for(const [k,a] of byKey){
  if(a.openingBalanceMinor!==0n)return fail()
  const t=totals.get(k),o=open.get(k)
  const balance=partyAccountNormalMinor(a.accountType,t?.debitMinor??0n,t?.creditMinor??0n)
  const opening=partyAccountNormalMinor(a.accountType,o?.debitMinor??0n,o?.creditMinor??0n)
  if(opening!==(net.get(k)??0n))return fail()
  result.get(a.partyId)!.push({id:a.id,accountCode:a.accountCode,accountType:a.accountType,currencyCode:a.currencyCode,currencyMinorUnits:a.currency.minorUnits,balanceMinor:balance.toString(),openingMinor:opening.toString()})
 }
 return result
}
export const partyFinancialAccountService={
 async directory(ctx:RpcContext,q:PartyDirectoryRequest):Promise<PartyDirectoryResult>{
  const actor=await authorizePartyOpening(ctx,q,false),db=await connectDatabase()
  return db.$transaction(async tx=>{
   const scope=await requirePartyOpeningScope(tx,actor,q)
   if(await tx.party.count({where:{tenantId:scope.tenantId,id:{in:[...q.partyIds]}}})!==q.partyIds.length)throw new RpcFault('INVALID_REQUEST')
   const accounts=await readPartyFinancialAccounts(tx,scope,q.partyIds)
   return {items:q.partyIds.map(partyId=>({partyId,accounts:accounts.get(partyId)??[]}))}
  },opts)
 },
 async statement(ctx:RpcContext,q:PartyStatementRequest):Promise<PartyStatementResult>{
  const actor=await authorizePartyOpening(ctx,q,false),db=await connectDatabase()
  return db.$transaction(async tx=>{
   const scope=await requirePartyOpeningScope(tx,actor,q),summaries=await readPartyFinancialAccounts(tx,scope,[q.partyId])
   const account=summaries.get(q.partyId)?.find(a=>a.id===q.accountId)
   if(!account)throw new RpcFault('INVALID_REQUEST')
   const where={tenantId:scope.tenantId,legalEntityId:scope.legalEntityId,partyAccountId:q.accountId,currencyCode:account.currencyCode,entry:{...scope,status:{in:['POSTED','REVERSED'] as ('POSTED'|'REVERSED')[]}}}
   const total=await tx.journalLine.count({where})
   // A window over all ledger rows computes running balances before pagination.
   // IDs from the raw query are resolved through the same scoped Prisma read.
   const direction=account.accountType==='RECEIVABLE'?1:-1
   const index=await tx.$queryRaw<Array<{id:string;balance:bigint}>>`
   SELECT id,balance FROM (
     SELECT l.id AS id,j."accountingDate" AS date,j.id AS journalId,
     SUM(${direction}*(l."debitMinor"-l."creditMinor")) OVER (ORDER BY j."accountingDate",j.id,l.id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS balance
     FROM "JournalLine" l JOIN "JournalEntry" j ON j.id=l."journalEntryId" AND j."tenantId"=l."tenantId" AND j."legalEntityId"=l."legalEntityId"
     WHERE l."tenantId"=${scope.tenantId} AND l."legalEntityId"=${scope.legalEntityId} AND j."branchId"=${scope.branchId}
      AND l."partyAccountId"=${q.accountId} AND l."currencyCode"=${account.currencyCode} AND j.status IN ('POSTED','REVERSED')
   ) ORDER BY date DESC,journalId DESC,id DESC LIMIT ${q.pageSize} OFFSET ${(q.page-1)*q.pageSize}`
   const rows=await tx.journalLine.findMany({where:{...where,id:{in:index.map(r=>r.id)}},include:{entry:{select:{id:true,sourceType:true,sourceDocumentId:true,sourceDocumentNumber:true,documentNumber:true,accountingDate:true,status:true,reversesJournalEntryId:true,
     salesInvoice:{select:{invoiceCode:true}},purchaseInvoice:{select:{invoiceCode:true}},
     salesReturn:{select:{originalInvoice:{select:{invoiceCode:true}}}},purchaseReturn:{select:{originalInvoice:{select:{invoiceCode:true}}}},
     payment:{select:{paymentCode:true,reversesPaymentId:true,sourceDocumentType:true,internalNotes:true,allocations:{where:{status:'POSTED',targetType:{in:['SALES_INVOICE','PURCHASE_INVOICE']}},select:{targetDocumentNumberSnapshot:true},take:2}}}
    }}}})
   const mapped=new Map(rows.map(r=>[r.id,r]))
   const items=index.map(i=>{
    const row=mapped.get(i.id)
    if(!row||(row.entry.status!=='POSTED'&&row.entry.status!=='REVERSED'))return fail()
    const entry=row.entry,payment=entry.payment
    const kind=movementKind(entry.sourceType,row.sourceDocumentType,!!entry.reversesJournalEntryId||!!payment?.reversesPaymentId,payment?.sourceDocumentType==='PARTY_SETTLEMENT_V1'?settlementPurposeFromNotes(payment.internalNotes):null)
    const invoiceCode=entry.salesInvoice?.invoiceCode??entry.purchaseInvoice?.invoiceCode??entry.salesReturn?.originalInvoice.invoiceCode??entry.purchaseReturn?.originalInvoice.invoiceCode??(payment?.allocations.length===1?payment.allocations[0].targetDocumentNumberSnapshot:null)??(payment?.sourceDocumentType==='PARTY_SETTLEMENT_V1'?settlementInvoiceFromNotes(payment.internalNotes):null)??(['SALES_INVOICE','PURCHASE_INVOICE'].includes(entry.sourceType)?entry.sourceDocumentNumber??entry.documentNumber:null)
    return {movementKind:kind,invoiceCode,receiptNumber:numericReceiptNumber(payment?.paymentCode),id:row.id,journalId:row.entry.id,sourceType:row.entry.sourceType,sourceId:row.entry.sourceDocumentId,documentNumber:row.entry.sourceDocumentNumber??row.entry.documentNumber,accountingDate:row.entry.accountingDate.toISOString(),debitMinor:row.debitMinor.toString(),creditMinor:row.creditMinor.toString(),balanceAfterMinor:BigInt(i.balance).toString(),status:row.entry.status}
   })
   if(q.page===1&&items.length&&items[0].balanceAfterMinor!==account.balanceMinor)return fail()
   return {account,items,total,page:q.page,pageSize:q.pageSize}
  },opts)
 }
}
