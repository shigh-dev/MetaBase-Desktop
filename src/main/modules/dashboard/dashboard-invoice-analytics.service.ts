import { Prisma } from '../../../../generated/prisma/client'
import { RpcFault } from '../../platform/ipc/rpc-router'
import type { AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import type { DashboardResolvedPeriod, DashboardCurrencyAmount } from '../../../shared/contracts/dashboard/dashboard'
import type { InvoiceAnalyticsQuery, InvoiceAnalyticsResult, InvoiceAnalyticsRow } from '../../../shared/contracts/invoice-analytics'
import { invoiceCurrencyTotals } from '../purchasing/purchasing.invoices.data'
import { loadInvoice as loadPurchaseInvoice } from '../purchasing/purchasing.settlement.service'
import { loadInvoice as loadSaleInvoice } from '../sales/sales.settlement.service'
import { readVerifiedSalesReturnCredits } from '../sales-returns/sales-returns.posting'
import { readInvoiceAccountPositions } from '../printing/printing.invoice-balances'
import { addDashboardAmount, dashboardMoneyFromAmounts } from './dashboard-commerce.service'

type Tx = Prisma.TransactionClient
type Branch = { id: string; name: string }
type Scope = { tenantId: string; legalEntityId: string; branchId: { in: string[] } }
type Args = { actor: AuthorizedFeatureActor; query: InvoiceAnalyticsQuery; period: DashboardResolvedPeriod; branches: readonly Branch[]; partyId?: string; laborOnly: boolean; now: Date }
export async function analyticsAmounts(tx: Tx, map: ReadonlyMap<string,bigint>): Promise<readonly DashboardCurrencyAmount[]> {
  const metric=await dashboardMoneyFromAmounts(tx,map)
  if(metric.status!=='READY')throw new RpcFault('UNAVAILABLE')
  return metric.value
}
function invoiceQuantities(lines: readonly {unitId:string;unitNameSnapshot:string|null;unitCodeSnapshot:string|null;invoicedQuantityScaled:bigint;quantityScale:number}[]):InvoiceAnalyticsRow['quantities'] {
  const groups=new Map<string,{unit:string;scaled:bigint;scale:number}>()
  for(const line of lines){
    if(line.invoicedQuantityScaled<=0n||!Number.isInteger(line.quantityScale)||line.quantityScale<0||line.quantityScale>12)throw new RpcFault('CONFLICT')
    const old=groups.get(line.unitId)
    const scale=Math.max(old?.scale??0,line.quantityScale)
    const scaled=(old?.scaled??0n)*10n**BigInt(scale-(old?.scale??0))+line.invoicedQuantityScaled*10n**BigInt(scale-line.quantityScale)
    groups.set(line.unitId,{unit:line.unitNameSnapshot??line.unitCodeSnapshot??'—',scaled,scale})
  }
  return [...groups.values()].map(row=>({...row,scaled:row.scaled.toString()}))
}
const quantitySelect={unitId:true,unitNameSnapshot:true,unitCodeSnapshot:true,invoicedQuantityScaled:true,quantityScale:true} as const
export async function readInvoiceAnalytics(tx: Tx, args: Args): Promise<InvoiceAnalyticsResult> {
  const {actor,query,period,branches,partyId,laborOnly,now}=args
  const scope:Scope={tenantId:actor.tenantId,legalEntityId:query.legalEntityId,branchId:{in:branches.map(b=>b.id)}}
  const date={gte:new Date(period.fromInclusive),lt:new Date(Math.min(Date.parse(period.toExclusive),now.getTime()+1))}
  const salesBase:Prisma.SalesInvoiceWhereInput={...scope,status:'POSTED',...(partyId?{customerPartyId:partyId}:{}),...(laborOnly?{currencyTotals:{some:{laborFeeMinor:{gt:0n}}}}:{})}
  const purchaseBase:Prisma.PurchaseInvoiceWhereInput={...scope,status:'POSTED',...(partyId?{supplierPartyId:partyId}:{}),...(laborOnly?{laborFeeMinor:{gt:0n}}:{})}
  const salesWhere:Prisma.SalesInvoiceWhereInput={...salesBase,accountingDate:date}
  const purchasesWhere:Prisma.PurchaseInvoiceWhereInput={...purchaseBase,accountingDate:date}
  const [missingSale,missingPurchase,saleCount,purchaseCount,saleGroups,purchaseGroups,feeGroups]=await Promise.all([
    tx.salesInvoice.count({where:{...salesBase,accountingDate:null}}),
    tx.purchaseInvoice.count({where:{...purchaseBase,accountingDate:null}}),
    tx.salesInvoice.count({where:salesWhere}), tx.purchaseInvoice.count({where:purchasesWhere}),
    tx.salesInvoiceCurrencyTotal.groupBy({by:['currencyCode'],where:{...scope,isFinalized:true,invoice:salesWhere},_sum:{totalAmountMinor:true,laborFeeMinor:true}}),
    tx.purchaseInvoiceLine.groupBy({by:['currencyCode'],where:{...scope,status:'POSTED',invoice:purchasesWhere},_sum:{lineTotalMinor:true}}),
    tx.purchaseInvoice.groupBy({by:['laborFeeCurrencyCode'],where:{...purchasesWhere,laborFeeMinor:{gt:0n}},_sum:{laborFeeMinor:true}})
  ])
  if(missingSale||missingPurchase)throw new RpcFault('UNAVAILABLE')
  const [badSale,badPurchase]=await Promise.all([
    tx.salesInvoice.findFirst({where:{...salesWhere,OR:[{currencyTotals:{none:{}}},{currencyTotals:{some:{isFinalized:false}}},{lines:{none:{}}},{lines:{some:{status:{not:'POSTED'}}}}]},select:{id:true}}),
    tx.purchaseInvoice.findFirst({where:{...purchasesWhere,OR:[{lines:{none:{}}},{lines:{some:{status:{not:'POSTED'}}}},{laborFeeMinor:{lt:0n}},{laborFeeMinor:{gt:0n},laborFeeCurrencyCode:null}]},select:{id:true}})
  ])
  if(badSale||badPurchase)throw new RpcFault('UNAVAILABLE')
  const sales=new Map<string,bigint>(),purchases=new Map<string,bigint>(),salesLabor=new Map<string,bigint>(),purchaseLabor=new Map<string,bigint>()
  for(const row of saleGroups){addDashboardAmount(sales,row.currencyCode,row._sum.totalAmountMinor??0n);if((row._sum.laborFeeMinor??0n)>0n)addDashboardAmount(salesLabor,row.currencyCode,row._sum.laborFeeMinor!)}
  for(const row of purchaseGroups)addDashboardAmount(purchases,row.currencyCode,row._sum.lineTotalMinor??0n)
  for(const row of feeGroups){if(!row.laborFeeCurrencyCode)throw new RpcFault('CONFLICT');const fee=row._sum.laborFeeMinor??0n;addDashboardAmount(purchases,row.laborFeeCurrencyCode,fee);addDashboardAmount(purchaseLabor,row.laborFeeCurrencyCode,fee)}
  // Use a bounded, parameterized union to page chronologically across both invoice types.
  // The Prisma reads below reapply tenant/entity/branch, posted and period filters.
  const common=Prisma.sql`i.tenantId=${scope.tenantId} AND i.legalEntityId=${scope.legalEntityId} AND i.branchId IN (${Prisma.join(scope.branchId.in)}) AND i.status='POSTED' AND i.accountingDate>=${date.gte} AND i.accountingDate<${date.lt}`
  const search=query.search.trim()
  const saleSql=Prisma.sql`SELECT i.id, i.branchId, i.accountingDate AS d, 'SALE' AS kind FROM SalesInvoice i WHERE ${common} ${partyId?Prisma.sql`AND i.customerPartyId=${partyId}`:Prisma.empty} ${laborOnly?Prisma.sql`AND EXISTS(SELECT 1 FROM SalesInvoiceCurrencyTotal c WHERE c.tenantId=i.tenantId AND c.salesInvoiceId=i.id AND c.laborFeeMinor>0)`:Prisma.empty} ${search?Prisma.sql`AND (instr(lower(i.invoiceCode),lower(${search}))>0 OR instr(lower(i.customerNameSnapshot),lower(${search}))>0)`:Prisma.empty}`
  const purchaseSql=Prisma.sql`SELECT i.id, i.branchId, i.accountingDate AS d, 'PURCHASE' AS kind FROM PurchaseInvoice i WHERE ${common} ${partyId?Prisma.sql`AND i.supplierPartyId=${partyId}`:Prisma.empty} ${laborOnly?Prisma.sql`AND i.laborFeeMinor>0`:Prisma.empty} ${search?Prisma.sql`AND (instr(lower(i.invoiceCode),lower(${search}))>0 OR instr(lower(i.supplierNameSnapshot),lower(${search}))>0)`:Prisma.empty}`
  const union=query.kind==='SALE'?saleSql:query.kind==='PURCHASE'?purchaseSql:Prisma.sql`${saleSql} UNION ALL ${purchaseSql}`
  const [count]=await tx.$queryRaw<{n:bigint|number}[]>`SELECT COUNT(*) AS n FROM (${union})`
  const total=Number(count?.n)
  if(!Number.isSafeInteger(total)||total<0)throw new RpcFault('CONFLICT')
  const index=await tx.$queryRaw<{id:string;branchId:string;kind:'SALE'|'PURCHASE'}[]>`SELECT id,branchId,kind FROM (${union}) ORDER BY d DESC,kind,id DESC LIMIT ${query.pageSize} OFFSET ${(query.page-1)*query.pageSize}`
  async function accountPosition(kind:'SALE'|'PURCHASE',id:string,branchId:string,postedAt:Date|null,currencyCode:string,paymentIds:readonly string[]){
    if(!partyId||!postedAt)return {}
    try{
      const positions=await readInvoiceAccountPositions(tx,{tenantId:actor.tenantId,legalEntityId:query.legalEntityId,branchId},partyId,kind,id,postedAt,paymentIds)
      const p=positions.find(v=>v.currencyCode===currencyCode)
      return {accountBeforeMinor:p?.beforeMinor??null,accountCurrentMinor:p?.currentMinor??null}
    }catch(e){if(!(e instanceof RpcFault)||e.code==='ACCESS_DENIED')throw e;return {accountBeforeMinor:null,accountCurrentMinor:null}}
  }
  const rows:InvoiceAnalyticsRow[]=[]
  const branchNames=new Map(branches.map(b=>[b.id,b.name]))
  for(const item of index){
    const ref={legalEntityId:query.legalEntityId,branchId:item.branchId,invoiceId:item.id}
    const branchName=branchNames.get(item.branchId);if(branchName===undefined)throw new RpcFault('CONFLICT')
    // Existing settlement readers verify journal, returns, allocations and refunds.
    // A failed proof must never be displayed as a zero balance.
    if(item.kind==='SALE'){
      const invoice=await tx.salesInvoice.findFirst({where:{...salesWhere,id:item.id,branchId:item.branchId},include:{currencyTotals:{include:{currency:{select:{minorUnits:true}}}},lines:{select:quantitySelect,take:101},_count:{select:{lines:true}}}})
      if(!invoice?.accountingDate||invoice.currencyTotals.length!==1||invoice.lines.length>100||invoice.lines.length!==invoice._count.lines)throw new RpcFault('UNAVAILABLE')
      const t=invoice.currencyTotals[0]
      let settlement:Awaited<ReturnType<typeof loadSaleInvoice>>|null=null
      try{settlement=await loadSaleInvoice(tx,actor,ref,readVerifiedSalesReturnCredits)}catch(e){if(!(e instanceof RpcFault)||e.code==='ACCESS_DENIED')throw e}
      rows.push({id:item.id,kind:item.kind,branchId:item.branchId,branchName,invoiceCode:invoice.invoiceCode,partyName:invoice.customerNameSnapshot,date:invoice.accountingDate.toISOString(),itemCount:invoice._count.lines,quantities:invoiceQuantities(invoice.lines),currencyCode:t.currencyCode,minorUnits:t.currency.minorUnits,goodsMinor:(t.totalAmountMinor-t.laborFeeMinor).toString(),laborMinor:t.laborFeeMinor.toString(),totalMinor:t.totalAmountMinor.toString(),paidMinor:settlement?.paid.toString()??null,returnedMinor:settlement?.credited.toString()??null,refundedMinor:settlement?.refunded.toString()??null,outstandingMinor:settlement?.outstanding.toString()??null,creditMinor:settlement?.customerCredit.toString()??null,...await accountPosition('SALE',invoice.id,item.branchId,invoice.postedAt,t.currencyCode,settlement?.payments.map(p=>p.id)??[])})
    }else{
      const invoice=await tx.purchaseInvoice.findFirst({where:{...purchasesWhere,id:item.id,branchId:item.branchId},include:{lines:{select:quantitySelect,take:101},_count:{select:{lines:true}}}})
      if(!invoice?.accountingDate||invoice.lines.length>100||invoice.lines.length!==invoice._count.lines)throw new RpcFault('CONFLICT')
      const totals=invoiceCurrencyTotals(invoice.currencyTotalsSnapshot)
      if(totals.length!==1)throw new RpcFault('UNAVAILABLE')
      const t=totals[0], fee=BigInt(t.laborFeeMinor??'0'),currency=await tx.currency.findFirst({where:{code:t.currencyCode},select:{minorUnits:true}})
      if(!currency||fee!==invoice.laborFeeMinor)throw new RpcFault('CONFLICT')
      let settlement:Awaited<ReturnType<typeof loadPurchaseInvoice>>|null=null
      try{settlement=await loadPurchaseInvoice(tx,actor,ref)}catch(e){if(!(e instanceof RpcFault)||e.code==='ACCESS_DENIED')throw e}
      rows.push({id:item.id,kind:item.kind,branchId:item.branchId,branchName,invoiceCode:invoice.invoiceCode,partyName:invoice.supplierNameSnapshot,date:invoice.accountingDate.toISOString(),itemCount:invoice._count.lines,quantities:invoiceQuantities(invoice.lines),currencyCode:t.currencyCode,minorUnits:currency.minorUnits,goodsMinor:(BigInt(t.totalMinor)-fee).toString(),laborMinor:fee.toString(),totalMinor:t.totalMinor,paidMinor:settlement?.paid.toString()??null,returnedMinor:settlement?.credited.toString()??null,refundedMinor:settlement?.refunded.toString()??null,outstandingMinor:settlement?.outstanding.toString()??null,creditMinor:settlement?.supplierCredit.toString()??null,...await accountPosition('PURCHASE',invoice.id,item.branchId,invoice.postedAt,t.currencyCode,settlement?.payments.map(p=>p.id)??[])})
    }
  }
  const [salesAmounts,purchaseAmounts,salesFees,purchaseFees]=await Promise.all([analyticsAmounts(tx,sales),analyticsAmounts(tx,purchases),analyticsAmounts(tx,salesLabor),analyticsAmounts(tx,purchaseLabor)])
  return {legalEntityId:query.legalEntityId,branchId:query.branchId,period,asOfUtc:now.toISOString(),sales:salesAmounts,purchases:purchaseAmounts,salesLabor:salesFees,purchaseLabor:purchaseFees,saleCount,purchaseCount,branchCount:branches.length,rows,page:query.page,pageSize:query.pageSize,total}
}
