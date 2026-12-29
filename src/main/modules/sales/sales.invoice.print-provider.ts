import { RpcFault, type RpcContext } from '../../platform/ipc/rpc-router'
import { connectDatabase } from '../../database/client'
import { authorizeSalesOperation, SALES_PERMISSIONS } from './sales.permission-definitions'
import { canSeeSensitiveSalesCustomers } from './sales.deliveries.draft.service'
import { verifySalesScope, verifySalesCustomer } from './sales.orders.eligibility'
import { isSalesInvoiceIdRequest } from '../../../shared/contracts/sales/sales-invoices/sales-invoices'
import type { PrintSource } from '../../../shared/contracts/printing/printing'
import type { PrintProvider } from '../printing/printing.providers'
import { formatPrintScaled, formatPrintDate, formatPrintTime } from '../../../shared/contracts/printing/printing-document'
import { loadInvoicePrintBalances,invoiceBalanceSummary,invoiceBalanceTables,invoiceBalanceWords } from '../printing/printing.invoice-balances'
async function getInvoice(ctx:RpcContext,s:PrintSource){
  const q={legalEntityId:s.legalEntityId,branchId:s.branchId,invoiceId:s.documentId}
  if(!isSalesInvoiceIdRequest(q))throw new RpcFault('INVALID_PAYLOAD')
  const a=await authorizeSalesOperation(ctx,SALES_PERMISSIONS.INVOICES_VIEW,q.legalEntityId,q.branchId),sensitive=await canSeeSensitiveSalesCustomers(ctx),db=await connectDatabase()
  return db.$transaction(async tx=>{
    await verifySalesScope(tx,a,q.legalEntityId,q.branchId)
    const invoice=await tx.salesInvoice.findFirst({where:{tenantId:a.tenantId,legalEntityId:q.legalEntityId,branchId:q.branchId,id:q.invoiceId,status:'POSTED'},include:{lines:{orderBy:{lineNumber:'asc'},take:10001,include:{currency:{select:{minorUnits:true}}}},currencyTotals:{orderBy:{currencyCode:'asc'},include:{currency:{select:{minorUnits:true}}}}}})
    if(!invoice||!invoice.customerPartyId||!invoice.postedAt||invoice.lines.length!==invoice.expectedLineCount||invoice.postedLineCount!==invoice.expectedLineCount||invoice.lines.some(x=>x.status!=='POSTED')||invoice.lines.length>10000||invoice.currencyTotals.length!==invoice.currencyTotalCount||!invoice.currencyTotals.length||invoice.currencyTotals.some(t=>!t.isFinalized))throw new RpcFault('CONFLICT')
    await verifySalesCustomer(tx,a,invoice.customerPartyId,sensitive)
    const totals=new Map<string,{count:number;gross:bigint;discount:bigint;tax:bigint;total:bigint}>()
    for(const line of invoice.lines){const v=totals.get(line.currencyCode)??{count:0,gross:0n,discount:0n,tax:0n,total:0n};v.count++;v.gross+=line.grossAmountMinor;v.discount+=line.discountMinor;v.tax+=line.taxMinor;v.total+=line.lineTotalMinor;totals.set(line.currencyCode,v)}
    if(totals.size!==invoice.currencyTotals.length||invoice.currencyTotals.some(x=>{const t=totals.get(x.currencyCode);return !t||t.count!==x.lineCount||t.gross!==x.grossAmountMinor||t.discount!==x.totalDiscountMinor||t.tax!==x.taxAmountMinor||x.laborFeeMinor<0n||t.total+x.laborFeeMinor!==x.totalAmountMinor}))throw new RpcFault('CONFLICT')
    return invoice
  })
}
const provider:PrintProvider={type:'sales.invoice',async authorize(ctx,s){await getInvoice(ctx,s)},async load(ctx,s,settings){
  const r=await getInvoice(ctx,s),l=settings.locale
  const t=l==='en'?['Sales invoice','Customer','Invoice','Date','Items','#','Product','Qty','Unit','Unit price','Discount','Tax','Total','Summary','Gross','Signature','Posted time','Code']:l==='ps'?['د پلور بل','پېرودونکی','بل','نېټه','توکي','شمېره','توکی','اندازه','واحد','د واحد بیه','تخفیف','مالیه','ټول','لنډیز','ناخالص','لاسلیک','د ثبت وخت','کوډ']:['فاکتور فروش','مشتری','شماره فاکتور','تاریخ','اقلام فروش','ردیف','نام جنس','تعداد','واحد','قیمت واحد','تخفیف','مالیات','مجموع','خلاصه','ناخالص','امضا','ساعت ثبت','کد']
  const laborLabel=l==='en'?'Labor fee':l==='ps'?'مزدوري':'مزدوری'
  const money=(v:bigint,scale:number,currency:string)=>formatPrintScaled(v.toString(),scale)+' '+currency
  const invoiceTotals=r.currencyTotals.map(x=>({currencyCode:x.currencyCode,minorUnits:x.currency.minorUnits,totalMinor:x.totalAmountMinor}))
  const balances=await loadInvoicePrintBalances(ctx,s,'SALE',r.id,r.customerPartyId!,invoiceTotals)
  return {title:t[0]!,branding:{name:'MetaBase',lines:[]},party:{title:t[1]!,fields:[{key:"name",label:t[1]!,value:r.customerNameSnapshot},...(r.customerCodeSnapshot?[{key:"code",label:t[17]!,value:r.customerCodeSnapshot}]:[])]},metadata:{title:t[2]!,fields:[{key:"number",label:t[2]!,value:r.invoiceCode},{key:"date",label:t[3]!,value:formatPrintDate(r.invoiceDate),direction:'ltr'},{key:"posted",label:t[16]!,value:formatPrintTime(r.postedAt,new Intl.DateTimeFormat().resolvedOptions().timeZone),direction:'ltr'}]},
  tables:[{key:"items",title:t[4]!,columns:[5,24,9,9,13,12,12,16].map((weight,i)=>({key:["number","product","quantity","unit","price","discount","tax","total"][i],title:t[i+5]!,weight,align:i===0?'center':i===1||i===3?'start':'end',direction:i===1||i===3?'auto':'ltr'})),rows:r.lines.map(x=>[String(x.lineNumber),x.productNameSnapshot,formatPrintScaled(x.invoicedQuantityScaled.toString(),x.quantityScale),x.unitNameSnapshot??x.unitCodeSnapshot??'—',money(x.unitPriceScaled,x.unitPriceScale,x.currencyCode),money(x.discountMinor,x.currency.minorUnits,x.currencyCode),money(x.taxMinor,x.currency.minorUnits,x.currencyCode),money(x.lineTotalMinor,x.currency.minorUnits,x.currencyCode)]),emptyText:'—'},
  {key:"totals",title:t[13]!,columns:[{key:"currency",title:t[17]!,weight:1},{key:"gross",title:t[14]!,weight:2,align:'end'},{key:"discount",title:t[10]!,weight:2,align:'end'},{key:"tax",title:t[11]!,weight:2,align:'end'},...(r.currencyTotals.some(x=>x.laborFeeMinor>0n)?[{key:"labor",title:laborLabel,weight:2,align:'end' as const}]:[]),{key:"total",title:t[12]!,weight:2,align:'end'}],rows:r.currencyTotals.map(x=>[x.currencyCode,money(x.grossAmountMinor,x.currency.minorUnits,x.currencyCode),money(x.totalDiscountMinor,x.currency.minorUnits,x.currencyCode),money(x.taxAmountMinor,x.currency.minorUnits,x.currencyCode),...(r.currencyTotals.some(y=>y.laborFeeMinor>0n)?[money(x.laborFeeMinor,x.currency.minorUnits,x.currencyCode)]:[]),money(x.totalAmountMinor,x.currency.minorUnits,x.currencyCode)]),emptyText:'—'},...(balances?invoiceBalanceTables(l,invoiceTotals,balances):[])],...(balances?{summary:invoiceBalanceSummary(l,invoiceTotals,balances),requiresPartyFinancialAccess:true}:{}),notes:[r.customerNotes,r.termsAndConditions,balances?invoiceBalanceWords[l].note:null].filter((v):v is string=>!!v),signatures:[t[15]!],footer:['MetaBase']}
}}
export default provider
