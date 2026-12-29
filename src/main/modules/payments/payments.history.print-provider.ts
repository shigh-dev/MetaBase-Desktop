import { RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import type { PrintSource } from '../../../shared/contracts/printing/printing'
import type { PrintProvider } from '../printing/printing.providers'
import { formatPrintScaled, formatPrintDateTime } from '../../../shared/contracts/printing/printing-document'
import { isPaymentHistoryReportQuery,type PaymentHistoryQuery } from '../../../shared/contracts/payments/payment-history'
import { withPaymentHistoryScope } from './payments.history.access'
import { paymentHistoryService } from './payments.history-query.service'

function query(source:PrintSource):PaymentHistoryQuery{
 const q={...source.filters,legalEntityId:source.legalEntityId,branchId:source.branchId,page:1,pageSize:25}
 if(source.documentId||!source.filters||!isPaymentHistoryReportQuery(q))throw new RpcFault('INVALID_REQUEST')
 return q
}
const words={
 en:{title:'Payment history',date:'Date (UTC)',party:'Party',document:'Invoice / receipt',kind:'Type',received:'Received',paid:'Paid',currency:'Currency',net:'Net',count:'Records',all:'All',from:'From (UTC)',to:'Until (UTC, exclusive)',search:'Search',excluded:'Records requiring review, excluded from totals',empty:'No records',total:'Totals',direction:'Direction',corrected:'Corrected',kinds:{INVOICE:'Invoice',OPENING:'Paper debt',SETTLEMENT:'Settlement',LOAN:'Loan',ADVANCE:'Advance',REFUND:'Refund',CORRECTION:'Correction',LEGACY:'Previous payment'},directions:{ALL:'All',RECEIPT:'Receipt',DISBURSEMENT:'Payment'}},
 fa:{title:'تاریخچه مالی',date:'تاریخ (UTC)',party:'طرف حساب',document:'فاکتور / رسید',kind:'نوع',received:'دریافت',paid:'پرداخت',currency:'ارز',net:'خالص',count:'تعداد',all:'همه',from:'از (UTC)',to:'تا (UTC، غیرشامل)',search:'جستجو',excluded:'اسناد نیازمند بررسی، خارج از مجموع',empty:'موردی یافت نشد',total:'مجموع',direction:'جهت',corrected:'اصلاح‌شده',kinds:{INVOICE:'فاکتور',OPENING:'قرض کاغذی',SETTLEMENT:'تسویه',LOAN:'قرض',ADVANCE:'پیش‌پرداخت',REFUND:'بازپرداخت',CORRECTION:'اصلاحیه',LEGACY:'پرداخت قبلی'},directions:{ALL:'همه',RECEIPT:'دریافت',DISBURSEMENT:'پرداخت'}},
 ps:{title:'مالي تاریخچه',date:'نېټه (UTC)',party:'سوداګریز لوری',document:'بل / رسید',kind:'ډول',received:'ترلاسه',paid:'ورکړل شوې',currency:'اسعار',net:'خالص',count:'شمېر',all:'ټول',from:'له (UTC)',to:'تر (UTC، پرته له پای)',search:'لټون',excluded:'هغه اسناد چې بیاکتنې ته اړتیا لري او په مجموعه کې نشته',empty:'ریکارډ نشته',total:'مجموعه',direction:'لوری',corrected:'اصلاح شوی',kinds:{INVOICE:'بل',OPENING:'کاغذي پور',SETTLEMENT:'تصفیه',LOAN:'پور',ADVANCE:'مخکینۍ تادیه',REFUND:'بېرته تادیه',CORRECTION:'سمون',LEGACY:'پخوانۍ تادیه'},directions:{ALL:'ټول',RECEIPT:'ترلاسه',DISBURSEMENT:'تادیه'}}
}
const provider:PrintProvider={type:'payments.history',
 async authorize(ctx:RpcContext,source:PrintSource){await withPaymentHistoryScope(ctx,query(source),async()=>undefined)},
 async load(ctx,source,settings){
  const q=query(source),report=await paymentHistoryService.report(ctx,q),t=settings.locale==='fa'?words.fa:settings.locale==='ps'?words.ps:words.en
  const utc=(s:string|null)=>s?formatPrintDateTime(s):t.all
  const money=(s:string,scale:number)=>formatPrintScaled(s,scale)
  return {title:t.title,branding:{name:report.entityName,lines:[report.branchName,utc(report.generatedAt)+' UTC']},metadata:{title:t.title,fields:[
   {key:"from",label:t.from,value:utc(q.fromUtc),direction:'ltr'},{key:"to",label:t.to,value:utc(q.toUtcExclusive),direction:'ltr'},{key:"party",label:t.party,value:report.partyName??t.all},{key:"direction",label:t.direction,value:t.directions[q.direction]},{key:"currency",label:t.currency,value:q.currencyCode??t.all},{key:"kind",label:t.kind,value:q.kind==='ALL'?t.all:t.kinds[q.kind]},{key:"search",label:t.search,value:q.search||t.all},{key:"count",label:t.count,value:String(report.total)}]},
   tables:[{key:"transactions",title:t.title,columns:[{key:"date",title:t.date,weight:1.6,direction:'ltr'},{key:"party",title:t.party,weight:2},{key:"document",title:t.document,weight:1.2},{key:"kind",title:t.kind,weight:1.3},{key:"received",title:t.received,weight:1.1,align:'end',direction:'ltr'},{key:"paid",title:t.paid,weight:1.1,align:'end',direction:'ltr'},{key:"currency",title:t.currency,weight:.7}],rows:report.items.map(r=>[utc(r.date),r.partyName,r.invoiceCode??r.receiptNumber??'—',t.kinds[r.kind]+(r.reversed?' · '+t.corrected:''),r.direction==='RECEIPT'?money(r.amountMinor,r.minorUnits):'—',r.direction==='DISBURSEMENT'?money(r.amountMinor,r.minorUnits):'—',r.currencyCode]),emptyText:t.empty},
   {key:"totals",title:t.total,columns:[{key:"currency",title:t.currency,weight:1},{key:"received",title:t.received,weight:1.5,align:'end',direction:'ltr'},{key:"paid",title:t.paid,weight:1.5,align:'end',direction:'ltr'},{key:"net",title:t.net,weight:1.5,align:'end',direction:'ltr'},{key:"count",title:t.count,weight:.8}],rows:report.totals.map(r=>[r.currencyCode,money(r.receivedMinor,r.minorUnits),money(r.paidMinor,r.minorUnits),money(r.netMinor,r.minorUnits),String(r.count)]),emptyText:t.empty}],
   notes:report.excludedCount?[t.excluded+': '+report.excludedCount]:[],footer:['MetaBase']}
 }
}
export default provider
