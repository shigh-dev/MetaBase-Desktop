import type { PrintProvider } from '../printing/printing.providers'
import type { PrintTable } from '../../../shared/contracts/printing/printing-document'
import { reportingIntegrityService } from './reporting.integrity.service'
import { authorizePrintReport,reportingPrintQuery,reportDocument,reportWord,reportWords } from './reporting.print-access'
const provider:PrintProvider={type:'reporting.integrity',
 async authorize(ctx,s){await authorizePrintReport(ctx,reportingPrintQuery(s),'INTEGRITY')},
 async load(ctx,s,settings){
  const q=reportingPrintQuery(s),r=await reportingIntegrityService.summary(ctx,q,'print'),l=settings.locale,w=(v:Parameters<typeof reportWord>[1])=>reportWord(l,v)
  const entries=[[w(['فروش','پلور','Sales']),r.sales],[w(['خرید','پېر','Purchases']),r.purchases],[w(['پرداخت','تادیات','Payments']),r.payments]] as const
  const table:PrintTable={key:'integrity',title:w(['شواهد و مراجع','شواهد او سرچینې','Evidence and references']),columns:[
    {key:'source',title:w(['منبع','سرچینه','Source']),weight:2},
    {key:'documents',title:w(['اسناد ثبت‌شده','ثبت شوي اسناد','Posted documents']),weight:1,align:'end'},
    {key:'journals',title:w(['سند حسابداری','حسابداري سند','Posted journals']),weight:1,align:'end'},
    {key:'missing-evidence',title:w(reportWords.missing),weight:1,align:'end'},
    {key:'missing-relation',title:w(['مرجع ناقص','نیمګړې سرچینه','Missing relation']),weight:1,align:'end'}
  ],rows:entries.map(([label,x])=>[label,String(x.postedSourceDocuments),String(x.postedJournalEntriesBySource),String(x.sourcePostedMissingEvidence),String(x.postedJournalsMissingSourceRelation)]),emptyText:w(reportWords.empty)}
  return reportDocument(l,s.documentType,q,r,[table],[w(['مبنای تاریخ منابع متفاوت است. تطبیق مبالغ و کامل‌بودن رابطه منابع با اسناد حسابداری تأیید نشده است.','د سرچینو د نېټو بنسټ توپیر لري؛ مالي تطبیق او د اړیکو بشپړتیا نه ده تایید شوې.','Date bases differ; cross-module amounts and source-to-journal completeness have not been verified.'])])
 }}
export default provider
