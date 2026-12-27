import type { PrintProvider } from '../printing/printing.providers'
import { reportingPurchasesService } from './reporting.purchases.service'
import { authorizePrintReport,reportingPrintQuery,countTable,reportDocument,reportWord,reportWords,reportEnum } from './reporting.print-access'
const provider:PrintProvider={type:'reporting.purchases',
 async authorize(ctx,source){await authorizePrintReport(ctx,reportingPrintQuery(source),'PURCHASES')},
 async load(ctx,source,settings){
   const q=reportingPrintQuery(source),r=await reportingPurchasesService.summary(ctx,q,'print'),l=settings.locale,w=(v:Parameters<typeof reportWord>[1])=>reportWord(l,v)
   return reportDocument(l,source.documentType,q,r,[
    countTable(l,'summary',w(['خلاصه','لنډیز','Summary']),[[w(reportWords.total),r.invoicesTotal],[w(reportWords.missing),r.postedMissingBasicEvidence]]),
    countTable(l,'statuses',w(reportWords.status),[['DRAFT',r.invoicesDraft],['PENDING_APPROVAL',r.invoicesPendingApproval],['APPROVED',r.invoicesApproved],['POSTED',r.invoicesPosted],['VOIDED',r.invoicesVoided],['CANCELLED',r.invoicesCancelled]].map(([k,n])=>[reportEnum(l,String(k)),Number(n)]))
   ],[w(['مجموع مبالغ و زنجیره حسابرسی تأیید نشده‌اند.','د مالي مقدارونو مجموعه او د پلټنې لړۍ نه دي تایید شوي.','Monetary totals and audit chain are not verified.'])])
 }}
export default provider
