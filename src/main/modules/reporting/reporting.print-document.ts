import { RpcFault } from '../../platform/ipc/rpc-router'
import type { PrintSource } from '../../../shared/contracts/printing/printing'
import type { PrintDocument,PrintColumn,PrintTable } from '../../../shared/contracts/printing/printing-document'
import { invoiceBalanceWords } from '../printing/printing.invoice-balances'
import { invoiceAccountTableWords } from '../../../shared/contracts/printing/printing-document'
import { formatPrintScaled, formatPrintDate,formatPrintDateTime } from '../../../shared/contracts/printing/printing-document'
import type { PrintLocale } from '../../../shared/contracts/printing/printing-template'
import type { InvoiceAnalyticsQuery,InvoiceAnalyticsResult } from '../../../shared/contracts/invoice-analytics'
import type { DashboardCurrencyAmount } from '../../../shared/contracts/dashboard/dashboard'
import { isDashboardLaborRequest } from '../../../shared/contracts/dashboard/dashboard-labor'
import { isPartyAnalyticsRequest,type PartyAnalyticsRequest,type PartyAnalyticsResult } from '../../../shared/contracts/party-analytics'

/** All PrintFilters are strings, never caller-supplied financial rows. Dates are branch-local inclusive dates. */
export function analyticsQuery(s:PrintSource,party:true):PartyAnalyticsRequest
export function analyticsQuery(s:PrintSource,party:false):InvoiceAnalyticsQuery
export function analyticsQuery(s:PrintSource,party:boolean):InvoiceAnalyticsQuery|PartyAnalyticsRequest{
 const f=s.filters
 if(s.documentId||!f)throw new RpcFault('INVALID_PAYLOAD')
 const keys=['periodKind','kind','page','pageSize','search',...(f.periodKind==='CUSTOM'?['fromDate','toDate']:[]),...(party?['partyId']:[])]
 if(Object.keys(f).length!==keys.length||keys.some(k=>!Object.hasOwn(f,k))||Object.keys(f).some(k=>!keys.includes(k)))throw new RpcFault('INVALID_PAYLOAD')
 if(typeof f.page!=='string'||!/^\d{1,5}$/.test(f.page)||typeof f.pageSize!=='string'||!/^\d{1,2}$/.test(f.pageSize))throw new RpcFault('INVALID_PAYLOAD')
 const q={legalEntityId:s.legalEntityId,branchId:s.branchId,period:f.periodKind==='CUSTOM'?{kind:f.periodKind,fromDate:f.fromDate,toDate:f.toDate}:{kind:f.periodKind},kind:f.kind,page:Number(f.page),pageSize:Number(f.pageSize),search:f.search}
 if(party){const p={...q,partyId:f.partyId};if(!isPartyAnalyticsRequest(p))throw new RpcFault('INVALID_PAYLOAD');return p}
 if(!isDashboardLaborRequest(q))throw new RpcFault('INVALID_PAYLOAD')
 return q
}
const labels={
 fa:{partyTitle:'تحلیل مشتری',laborTitle:'گزارش مزدوری',party:'طرف حساب',number:'فاکتور',date:'تاریخ حسابداری (UTC)',branch:'شعبه',kind:'نوع',sale:'فروش',purchase:'خرید',items:'تعداد اقلام',goods:'مبلغ اجناس',labor:'مزدوری',total:'مجموع',paid:'تسویه',returned:'برگشت',refunded:'بازپرداخت',remaining:'باقیمانده',credit:'اعتبار',currency:'ارز',quantity:'تعداد',unit:'واحد',metrics:'خلاصه',metric:'شاخص',value:'مبلغ',sales:'مجموع فروش',purchases:'مجموع خرید',salesLabor:'مزدوری فروش',purchaseLabor:'مزدوری خرید',received:'دریافت',payments:'پرداخت',salesReturns:'برگشت فروش',purchaseReturns:'برگشت خرید',receivables:'طلب ما (فعلی)',payables:'قرض ما (فعلی)',from:'از (شعبه)',to:'تا (شعبه، شامل)',asOf:'زمان تهیه (UTC)',page:'صفحه',count:'تعداد فاکتور',branches:'تعداد شعبه مجاز',search:'جستجو',all:'همه',noRows:'رکوردی یافت نشد',note:'اقلام جدول فقط صفحه انتخاب‌شده هستند. خلاصه از کل دوره است؛ مانده حساب مشتری مربوط به وضعیت فعلی است. علامت — یعنی اطلاعات تسویه تأیید نشده است.',detail:'جزئیات فاکتورها',quantities:'مقادیر کالا به تفکیک فاکتور'},
 ps:{partyTitle:'د پېرودونکي شننه',laborTitle:'د مزدورۍ راپور',party:'سوداګریز لوری',number:'بل',date:'حسابداري نېټه (UTC)',branch:'څانګه',kind:'ډول',sale:'پلور',purchase:'پېر',items:'د توکو شمېر',goods:'د توکو مبلغ',labor:'مزدوري',total:'ټول',paid:'تصفیه',returned:'بېرته ستنول',refunded:'بېرته تادیه',remaining:'پاتې',credit:'کریډیټ',currency:'اسعار',quantity:'اندازه',unit:'واحد',metrics:'لنډیز',metric:'شاخص',value:'مبلغ',sales:'ټول پلور',purchases:'ټول پېر',salesLabor:'د پلور مزدوري',purchaseLabor:'د پېر مزدوري',received:'ترلاسه',payments:'تادیه',salesReturns:'د پلور بېرته ستنول',purchaseReturns:'د پېر بېرته ستنول',receivables:'اوسنی طلب',payables:'اوسنی پور',from:'له (څانګه)',to:'تر (څانګه، شامل)',asOf:'د جوړېدو وخت (UTC)',page:'مخ',count:'د بلونو شمېر',branches:'د مجازو څانګو شمېر',search:'لټون',all:'ټول',noRows:'ریکارډ نشته',note:'جدول یوازې ټاکلی مخ ښيي. لنډیز ټولې دورې ته دی؛ د لوري بیلانس اوسنی دی. — نښه د نه تایید شوې تصفیې مانا لري.',detail:'د بلونو جزییات',quantities:'د بل له مخې د توکو اندازه'},
 en:{partyTitle:'Customer analytics',laborTitle:'Labor report',party:'Trade party',number:'Invoice',date:'Accounting date (UTC)',branch:'Branch',kind:'Type',sale:'Sale',purchase:'Purchase',items:'Line count',goods:'Goods amount',labor:'Labor fee',total:'Total',paid:'Settled',returned:'Returned',refunded:'Refunded',remaining:'Outstanding',credit:'Credit',currency:'Currency',quantity:'Quantity',unit:'Unit',metrics:'Summary',metric:'Metric',value:'Amount',sales:'Sales total',purchases:'Purchases total',salesLabor:'Sales labor',purchaseLabor:'Purchase labor',received:'Received',payments:'Paid',salesReturns:'Sales returns',purchaseReturns:'Purchase returns',receivables:'Receivables (current)',payables:'Payables (current)',from:'From (branch date)',to:'Until (branch date, inclusive)',asOf:'As of (UTC)',page:'Page',count:'Invoice count',branches:'Authorized branches',search:'Search',all:'All',noRows:'No records',note:'The detail table includes the selected page only. Summary covers the full period; party balances are current. — indicates unverified settlement information.',detail:'Invoice details',quantities:'Invoice quantities by unit'}
}
type PartyInfo={name:string;code:string;result:PartyAnalyticsResult}
export function analyticsDocument(locale:PrintLocale,q:InvoiceAnalyticsQuery,r:InvoiceAnalyticsResult,party?:PartyInfo):PrintDocument{
 const accountWords=invoiceAccountTableWords[locale]
 const invoiceOrder=new Intl.Collator('en',{numeric:true,sensitivity:'base'})
 const rows=[...r.rows].sort((a,b)=>invoiceOrder.compare(a.invoiceCode,b.invoiceCode)||a.kind.localeCompare(b.kind)||a.currencyCode.localeCompare(b.currencyCode)||a.id.localeCompare(b.id))
 const t=labels[locale],title=party?t.partyTitle:t.laborTitle,kind=(x:string)=>x==='SALE'?t.sale:x==='PURCHASE'?t.purchase:t.all
 const fmt=(x:string|null,scale:number)=>x===null?'—':formatPrintScaled(x,scale)
 const totals:[string,readonly DashboardCurrencyAmount[]][]=[[t.sales,r.sales],[t.purchases,r.purchases],[t.salesLabor,r.salesLabor],[t.purchaseLabor,r.purchaseLabor]]
 if(party){const p=party.result;totals.push([t.receivables,p.receivables],[t.payables,p.payables],[t.received,p.received],[t.payments,p.paid],[t.salesReturns,p.salesReturns],[t.purchaseReturns,p.purchaseReturns])}
 const columns:PrintColumn[]=[
  {key:'number',title:t.number,weight:1.3},{key:'kind',title:t.kind,weight:.8},{key:'date',title:t.date,weight:1.3,direction:'ltr' as const},{key:'branch',title:t.branch,weight:1.2},{key:'party',title:t.party,weight:1.6},{key:'items',title:t.items,weight:.7},
  {key:'currency',title:t.currency,weight:.7},{key:'goods',title:t.goods,weight:1},{key:'labor',title:t.labor,weight:1},{key:'total',title:t.total,weight:1},{key:'paid',title:t.paid,weight:1},{key:'returned',title:t.returned,weight:1},{key:'refunded',title:t.refunded,weight:1},{key:'remaining',title:t.remaining,weight:1},{key:'credit',title:t.credit,weight:1}
 ].map((x,i)=>i>=5?{...x,align:'end',direction:'ltr'}:x)
 const tables:PrintTable[]=[
  {key:'totals',title:t.metrics,columns:[{key:'metric',title:t.metric,weight:3},{key:'currency',title:t.currency,weight:1,direction:'ltr'},{key:'amount',title:t.value,weight:2,align:'end',direction:'ltr'}],rows:totals.flatMap(([label,values])=>values.length?values.map(v=>[label,v.currencyCode,fmt(v.amountMinor,v.minorUnits)]):[[label,'—','0']]),emptyText:t.noRows},
  {key:'invoices',title:t.detail,columns,rows:rows.map(x=>[x.invoiceCode,kind(x.kind),formatPrintDate(x.date),x.branchName,x.partyName,String(x.itemCount),x.currencyCode,...[x.goodsMinor,x.laborMinor,x.totalMinor,x.paidMinor,x.returnedMinor,x.refundedMinor,x.outstandingMinor,x.creditMinor].map(v=>fmt(v,x.minorUnits))]),emptyText:t.noRows},
  {key:'quantities',title:t.quantities,columns:[{key:'number',title:t.number,weight:2},{key:'kind',title:t.kind,weight:1},{key:'unit',title:t.unit,weight:2},{key:'quantity',title:t.quantity,weight:1,align:'end',direction:'ltr'}],rows:rows.flatMap(x=>x.quantities.map(v=>[x.invoiceCode,kind(x.kind),v.unit,fmt(v.scaled,v.scale)])),emptyText:t.noRows}
 ]
 if(party)tables.push({key:'account-balances',title:accountWords.title,columns:[
   {key:'number',title:t.number,weight:1.2},{key:'kind',title:t.kind,weight:.8},
   {key:'currency',title:t.currency,weight:.7,direction:'ltr'},
   {key:'before',title:accountWords.before,weight:1.6,align:'end',direction:'ltr'},
   {key:'after',title:accountWords.after,weight:1.6,align:'end',direction:'ltr'}
 ],rows:rows.map(x=>[x.invoiceCode,kind(x.kind),x.currencyCode,fmt(x.accountBeforeMinor??null,x.minorUnits),fmt(x.accountCurrentMinor??null,x.minorUnits)]),emptyText:t.noRows})
 return {title,branding:{name:'MetaBase',lines:[]},...(party?{party:{title:t.party,fields:[{key:'name',label:t.party,value:party.name},{key:'code',label:'ID',value:party.code}]}}:{}),
  metadata:{title:t.metrics,fields:[{key:'from',label:t.from,value:formatPrintDate(r.period.fromDate)+'\n'+r.period.timeZone,direction:'ltr'},{key:'to',label:t.to,value:formatPrintDate(r.period.toDate)+'\n'+r.period.timeZone,direction:'ltr'},{key:'date',label:t.asOf,value:formatPrintDateTime(r.asOfUtc),direction:'ltr'},
    {key:'kind',label:t.kind,value:kind(q.kind)},{key:'search',label:t.search,value:q.search||'—'},{key:'page',label:t.page,value:r.page+' / '+Math.max(1,Math.ceil(r.total/r.pageSize)),direction:'ltr'},{key:'count',label:t.count,value:String(r.total)},{key:'branch',label:t.branches,value:String(r.branchCount)}]},
  tables,summary:{title:t.metrics,fields:[{key:'count',label:t.sale,value:String(r.saleCount)},{key:'total',label:t.purchase,value:String(r.purchaseCount)}]},notes:[t.note,...(party?[invoiceBalanceWords[locale].note]:[])],footer:['MetaBase']}
}
