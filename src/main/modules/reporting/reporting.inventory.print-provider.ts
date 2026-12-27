import type { PrintProvider } from '../printing/printing.providers'
import { reportingInventoryService } from './reporting.inventory.service'
import { authorizePrintReport,reportingPrintQuery,countTable,reportDocument,reportWord,reportEnum } from './reporting.print-access'
const provider:PrintProvider={type:'reporting.inventory',
 async authorize(ctx,s){await authorizePrintReport(ctx,reportingPrintQuery(s),'INVENTORY')},
 async load(ctx,s,settings){
  const q=reportingPrintQuery(s),r=await reportingInventoryService.summary(ctx,q,'print'),l=settings.locale,w=(v:Parameters<typeof reportWord>[1])=>reportWord(l,v)
  return reportDocument(l,s.documentType,q,r,[
   countTable(l,'summary',w(['خلاصه انبار','د زېرمو لنډیز','Inventory summary']),[
    [w(['گردش‌های دوره','د دورې حرکتونه','Period movements']),r.movementsTotal],
    [w(['برگشت بدون مرجع','بې سرچینې معکوس حرکت','Unlinked reversals']),r.unlinkedReversalMovements],
    [w(['رکوردهای موجودی فعلی','د اوسني موجودي ریکارډونه','Current balance rows']),r.balanceRowsTotal],
    [w(['رکوردهای نیازمند بررسی','د بیاکتنې وړ ریکارډونه','Balances requiring review']),r.balanceRowsRequiringReview]
   ]),
   countTable(l,'movements',w(['گردش به تفکیک نوع','د حرکتونو ډولونه','Movements by type']),r.movementsByType.map(x=>[reportEnum(l,x.type),x.count])),
   countTable(l,'balances',w(['وضعیت موجودی فعلی','د اوسني موجودي حالت','Current balance status']),r.balanceRowsByStatus.map(x=>[reportEnum(l,x.status),x.count]))
  ],[w(['موجودی فعلی به دوره محدود نیست؛ مقادیر کالا جمع نشده و ارزش انبار تأیید نشده است.','اوسنی موجودي د ټاکلې دورې پورې محدود نه دی؛ مقدارونه نه دي یوځای شوي او ارزښت نه دی تایید شوی.','Current balances are not period-filtered; stock quantities are not aggregated and valuation is not verified.'])])
 }}
export default provider
