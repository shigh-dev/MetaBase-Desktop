import type { PrintProvider } from '../printing/printing.providers'
import { reportingAccountingService } from './reporting.accounting.service'
import { authorizePrintReport,reportingPrintQuery,countTable,reportDocument,reportWord,reportWords,reportEnum } from './reporting.print-access'
const provider:PrintProvider={type:'reporting.accounting',
 async authorize(ctx,s){await authorizePrintReport(ctx,reportingPrintQuery(s),'ACCOUNTING')},
 async load(ctx,s,settings){
  const q=reportingPrintQuery(s),r=await reportingAccountingService.summary(ctx,q,'print'),l=settings.locale,w=(v:Parameters<typeof reportWord>[1])=>reportWord(l,v)
  return reportDocument(l,s.documentType,q,r,[
   countTable(l,'summary',w(['خلاصه اسناد مالی','د مالي اسنادو لنډیز','Journal summary']),[[w(reportWords.total),r.journalsTotal],[w(reportWords.missing),r.postedMissingBasicEvidence]]),
   countTable(l,'statuses',w(reportWords.status),r.journalsByStatus.map(x=>[reportEnum(l,x.status),x.count])),
   countTable(l,'sources',w(['منبع سند','د سند سرچینه','Journal source']),r.journalsBySource.map(x=>[reportEnum(l,x.source),x.count]))
  ],[w(['مانده دفترکل و مجموع مبالغ تأیید نشده‌اند؛ این گزارش تراز مالی نیست.','د دفتر بیلانس او مالي مقدارونه نه دي تایید شوي؛ دا مالي تراز نه دی.','Ledger balances and monetary totals are not verified; this is not a trial balance.'])])
 }}
export default provider
