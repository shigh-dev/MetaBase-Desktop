import type { PrintProvider } from '../printing/printing.providers'
import type { PrintTable } from '../../../shared/contracts/printing/printing-document'
import { formatPrintScaled } from '../../../shared/contracts/printing/printing-document'
import { reportingPaymentsService } from './reporting.payments.service'
import { authorizePrintReport,reportingPrintQuery,countTable,reportDocument,reportWord,reportWords,reportEnum } from './reporting.print-access'
const provider:PrintProvider={type:'reporting.payments',
 async authorize(ctx,s){await authorizePrintReport(ctx,reportingPrintQuery(s),'PAYMENTS')},
 async load(ctx,s,settings){
  const q=reportingPrintQuery(s),r=await reportingPaymentsService.summary(ctx,q,'print'),l=settings.locale,w=(v:Parameters<typeof reportWord>[1])=>reportWord(l,v)
  const tables:PrintTable[]=[
    countTable(l,'summary',w(['خلاصه','لنډیز','Summary']),[[w(reportWords.total),r.paymentsTotal],[w(reportWords.missing),r.postedMissingBasicEvidence],[w(['پرداخت‌های نقدی','نغدي تادیات','Cash-method payments']),r.cashMethodPaymentsTotal],[w(['پرداخت نقدی ثبت‌شده','ثبت شوې نغدي تادیات','Posted cash-method payments']),r.cashMethodPaymentsPosted]]),
    countTable(l,'statuses',w(reportWords.status),r.paymentsByStatus.map(x=>[reportEnum(l,x.status),x.count])),
    countTable(l,'directions',w(['جهت','لوری','Direction']),r.paymentsByDirection.map(x=>[reportEnum(l,x.direction),x.count])),
    countTable(l,'settlements',w(['وضعیت تسویه','د تصفیې حالت','Settlement status']),r.paymentsBySettlement.map(x=>[reportEnum(l,x.status),x.count]))
  ]
  if(r.partySettlementTotals!==null)tables.push({key:'party-settlements',title:w(['تسویه‌های تأییدشده طرف حساب','د لوري تایید شوې تصفیې','Verified party settlements only']),columns:[
    {key:'currency',title:w(['ارز','اسعار','Currency']),weight:1,direction:'ltr'},
    {key:'purpose',title:w(['هدف','موخه','Purpose']),weight:2},
    {key:'direction',title:w(['جهت','لوری','Direction']),weight:2},
    {key:'count',title:w(reportWords.count),weight:1,align:'end',direction:'ltr'},
    {key:'amount',title:w(['مبلغ','مبلغ','Amount']),weight:2,align:'end',direction:'ltr'}
  ],rows:r.partySettlementTotals.map(x=>[x.currencyCode,reportEnum(l,x.purpose),reportEnum(l,x.direction),String(x.count),formatPrintScaled(x.amountMinor,x.minorUnits)]),emptyText:w(reportWords.empty)})
  const notes=[w(['مانده صندوق و بانک، تسویه عمومی و مجموع مبالغ تأیید نشده‌اند.','د صندوق او بانک بیلانس، عمومي تصفیه او ټول مالي مقدارونه نه دي تایید شوي.','Cash drawer, bank balance, general settlement and monetary totals are not verified.'])]
  if(r.partySettlementTotals===null)notes.push(w(['مجموع تسویه‌های طرف حساب قابل تأیید یا در دسترس نیست.','د لوري تصفیې نه دي تایید شوې یا شتون نه لري.','Party settlement totals are unavailable or unverified.']))
  return reportDocument(l,s.documentType,q,r,tables,notes)
 }}
export default provider
