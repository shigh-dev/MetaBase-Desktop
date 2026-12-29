import { RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import type { PrintProvider } from '../printing/printing.providers'
import type { PrintSource } from '../../../shared/contracts/printing/printing'
import { formatPrintScaled, formatPrintDate } from '../../../shared/contracts/printing/printing-document'
import { isPurchaseInvoiceIdRequest } from '../../../shared/contracts/purchase-invoices'
import { purchaseInvoicesService } from './purchasing.invoices.service'
import { loadInvoicePrintBalances,invoiceBalanceSummary,invoiceBalanceTables,invoiceBalanceWords } from '../printing/printing.invoice-balances'

async function readInvoice(ctx:RpcContext,s:PrintSource){
  const q={legalEntityId:s.legalEntityId,branchId:s.branchId,invoiceId:s.documentId}
  if(s.filters!==undefined||!isPurchaseInvoiceIdRequest(q))throw new RpcFault('INVALID_PAYLOAD')
  // Existing read service applies supplier privacy, tenant, branch and journal-integrity checks.
  const r=await purchaseInvoicesService.get(ctx,q)
  if(!r)throw new RpcFault('ACCESS_DENIED')
  if(r.status!=='POSTED'||!r.journalCode||r.lines.length!==r.expectedLineCount||r.lines.length<1||r.lines.length>10000||r.id!==q.invoiceId||r.legalEntityId!==q.legalEntityId||r.branchId!==q.branchId)throw new RpcFault('CONFLICT')
  const totals=new Map<string,{gross:bigint;discount:bigint;tax:bigint;total:bigint}>()
  for(const x of r.lines){
    const a=totals.get(x.currencyCode)??{gross:0n,discount:0n,tax:0n,total:0n}
    const g=BigInt(x.grossAmountMinor),d=BigInt(x.discountMinor),t=BigInt(x.taxMinor),v=BigInt(x.lineTotalMinor)
    if(g<0n||d<0n||t<0n||v!==g-d+t||d>g)throw new RpcFault('CONFLICT')
    a.gross+=g;a.discount+=d;a.tax+=t;a.total+=v;totals.set(x.currencyCode,a)
  }
  if(totals.size!==r.currencyTotals.length||new Set(r.currencyTotals.map(t=>t.currencyCode)).size!==r.currencyTotals.length||r.currencyTotals.some(t=>{
    const a=totals.get(t.currencyCode),scale=r.currencyMinorUnits?.[t.currencyCode],fee=BigInt(t.laborFeeMinor??'0')
    return !a||scale===undefined||!Number.isInteger(scale)||scale<0||scale>6||fee<0n||a.gross!==BigInt(t.grossMinor)||a.discount!==BigInt(t.discountMinor)||a.tax!==BigInt(t.taxMinor)||a.total+fee!==BigInt(t.totalMinor)
  }))throw new RpcFault('CONFLICT')
  return r
}
const words={
 fa:{title:'فاکتور خرید',supplier:'فروشنده',number:'شماره فاکتور',date:'تاریخ',supplierNo:'شماره فاکتور فروشنده',supplierDate:'تاریخ فاکتور فروشنده',receipt:'رسید انبار',journal:'سند حسابداری',items:'اقلام خرید',row:'ردیف',product:'جنس',qty:'تعداد',unit:'واحد',price:'قیمت واحد',gross:'مبلغ اولیه',discount:'تخفیف',tax:'مالیات',labor:'مزدوری',total:'مبلغ قابل پرداخت',totals:'خلاصه ارزی',currency:'ارز',signature:'امضا'},
 ps:{title:'د پېر بل',supplier:'پلورونکی',number:'د بل شمېره',date:'نېټه',supplierNo:'د پلورونکي بل شمېره',supplierDate:'د پلورونکي بل نېټه',receipt:'د ګدام رسید',journal:'حسابداري سند',items:'د پېر توکي',row:'شمېره',product:'توکی',qty:'اندازه',unit:'واحد',price:'د واحد بیه',gross:'لومړنی مبلغ',discount:'تخفیف',tax:'مالیه',labor:'مزدوري',total:'د ورکړې وړ مبلغ',totals:'د اسعارو لنډیز',currency:'اسعار',signature:'لاسلیک'},
 en:{title:'Purchase invoice',supplier:'Supplier',number:'Invoice number',date:'Date',supplierNo:'Supplier invoice number',supplierDate:'Supplier invoice date',receipt:'Goods receipt',journal:'Journal entry',items:'Purchased items',row:'#',product:'Item',qty:'Quantity',unit:'Unit',price:'Unit price',gross:'Gross',discount:'Discount',tax:'Tax',labor:'Labor fee',total:'Total payable',totals:'Currency totals',currency:'Currency',signature:'Signature'}
}
const provider:PrintProvider={type:'purchasing.invoice',async authorize(ctx,s){await readInvoice(ctx,s)},async load(ctx,s,settings){
  const r=await readInvoice(ctx,s),t=words[settings.locale]
  const money=(v:string,c:keyof NonNullable<typeof r.currencyMinorUnits>)=>formatPrintScaled(v,r.currencyMinorUnits![c]!)+ ' '+c
  const hasLabor=r.currencyTotals.some(x=>BigInt(x.laborFeeMinor??'0')>0n)
  const invoiceTotals=r.currencyTotals.map(x=>({currencyCode:x.currencyCode,minorUnits:r.currencyMinorUnits![x.currencyCode]!,totalMinor:BigInt(x.totalMinor)}))
  const balances=await loadInvoicePrintBalances(ctx,s,'PURCHASE',r.id,r.supplierPartyId,invoiceTotals)
  return {title:t.title,branding:{name:'MetaBase',lines:[]},party:{title:t.supplier,fields:[{key:'name',label:t.supplier,value:r.supplierName}]},
    metadata:{title:t.number,fields:[{key:'number',label:t.number,value:r.invoiceCode},{key:'date',label:t.date,value:formatPrintDate(r.invoiceDate),direction:'ltr'},
      ...(r.supplierInvoiceNumber?[{key:'supplier-number',label:t.supplierNo,value:r.supplierInvoiceNumber}]:[]),
      ...(r.supplierInvoiceDate?[{key:'supplier-date',label:t.supplierDate,value:formatPrintDate(r.supplierInvoiceDate),direction:'ltr' as const}]:[]),
      ...(r.receiptCode?[{key:'reference',label:t.receipt,value:r.receiptCode}]:[]),{key:'journal',label:t.journal,value:r.journalCode!}]},
    tables:[{key:'items',title:t.items,columns:[
      {key:'number',title:t.row,weight:5,align:'center'},{key:'product',title:t.product,weight:25},{key:'quantity',title:t.qty,weight:9,align:'end',direction:'ltr'},
      {key:'unit',title:t.unit,weight:9},{key:'price',title:t.price,weight:13,align:'end',direction:'ltr'},{key:'discount',title:t.discount,weight:12,align:'end',direction:'ltr'},
      {key:'tax',title:t.tax,weight:12,align:'end',direction:'ltr'},{key:'total',title:t.total,weight:15,align:'end',direction:'ltr'}],
      rows:r.lines.map(x=>[String(x.lineNumber),[x.productName,x.productCode,x.variantName].filter(Boolean).join(' · '),formatPrintScaled(x.invoicedQuantityScaled,x.quantityScale),x.unitName??x.unitCode??'—',formatPrintScaled(x.unitPriceScaled,x.unitPriceScale)+' '+x.currencyCode,money(x.discountMinor,x.currencyCode),money(x.taxMinor,x.currencyCode),money(x.lineTotalMinor,x.currencyCode)]),emptyText:'—'},
      {key:'totals',title:t.totals,columns:[{key:'currency',title:t.currency,weight:1},{key:'gross',title:t.gross,weight:2,align:'end'},{key:'discount',title:t.discount,weight:2,align:'end'},{key:'tax',title:t.tax,weight:2,align:'end'},...(hasLabor?[{key:'labor',title:t.labor,weight:2,align:'end' as const}]:[]),{key:'total',title:t.total,weight:2,align:'end'}],
      rows:r.currencyTotals.map(x=>[x.currencyCode,money(x.grossMinor,x.currencyCode),money(x.discountMinor,x.currencyCode),money(x.taxMinor,x.currencyCode),...(hasLabor?[money(x.laborFeeMinor??'0',x.currencyCode)]:[]),money(x.totalMinor,x.currencyCode)]),emptyText:'—'},...(balances?invoiceBalanceTables(settings.locale,invoiceTotals,balances):[])],
    ...(balances?{summary:invoiceBalanceSummary(settings.locale,invoiceTotals,balances),requiresPartyFinancialAccess:true}:{}),
    notes:[...(r.description?[r.description]:[]),...(balances?[invoiceBalanceWords[settings.locale].note]:[])],signatures:[t.signature],footer:['MetaBase']}
}}
export default provider
