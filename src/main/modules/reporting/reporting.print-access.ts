import { RpcFault,type RpcContext } from '../../platform/ipc/rpc-router'
import { connectDatabase } from '../../database/client'
import { authorizeFeatureOperation,type AuthorizedFeatureActor } from '../../platform/authorization/feature.authorization'
import { authorizeSalesOperation,SALES_PERMISSIONS } from '../sales/sales.permission-definitions'
import { authorizePurchasingOperation,PURCHASING_PERMISSIONS } from '../purchasing/purchasing.permission-definitions'
import { authorizeInventoryOperation,INVENTORY_PERMISSIONS } from '../inventory/inventory.permission-definitions'
import { authorizePayment,PAYMENTS_PERMISSIONS } from '../payments/payments.access'
import { authorizeAccounting,ACCOUNTING_PERMISSIONS } from '../accounting/accounting.access'
import { authorizePartyOpening } from '../accounting/accounting.party-opening.setup'
import { requireReportingActiveScope } from './reporting.scope'
import { REPORTING_PRINT_PERMISSIONS as P,type ReportingPrintKind } from './reporting.access'
import { isReportingPeriodRequest,type ReportingPeriodRequest } from '../../../shared/contracts/reporting/report-filters'
import type { PrintSource } from '../../../shared/contracts/printing/printing'
import { formatPrintDateTime,type PrintDocument,type PrintTable } from '../../../shared/contracts/printing/printing-document'
import type { PrintLocale } from '../../../shared/contracts/printing/printing-template'
import { studioSource } from '../../../shared/contracts/design-studio/design-catalog'

export function reportingPrintQuery(source:PrintSource):ReportingPeriodRequest{
  if(source.documentId||!source.filters||Object.keys(source.filters).length!==2||!Object.hasOwn(source.filters,'fromInclusive')||!Object.hasOwn(source.filters,'toExclusive'))throw new RpcFault('INVALID_PAYLOAD')
  const q={legalEntityId:source.legalEntityId,branchId:source.branchId,fromInclusive:source.filters.fromInclusive,toExclusive:source.filters.toExclusive}
  if(!isReportingPeriodRequest(q))throw new RpcFault('INVALID_PAYLOAD')
  return q
}
/** The offline route requires its own reporting grant AND the original source grants.
 * Never changes the existing online reporting RPC policy. */
export async function authorizePrintReport(ctx:RpcContext,q:ReportingPeriodRequest,kind:ReportingPrintKind):Promise<AuthorizedFeatureActor>{
  if(!isReportingPeriodRequest(q))throw new RpcFault('INVALID_PAYLOAD')
  const target={scope:'BRANCH' as const,legalEntityId:q.legalEntityId,branchId:q.branchId},e=q.legalEntityId,b=q.branchId
  const actor=await authorizeFeatureOperation(ctx,P[kind],target)
  if(kind==='SALES'||kind==='INTEGRITY'){
    if(kind==='INTEGRITY')await authorizeFeatureOperation(ctx,P.SALES,target)
    await authorizeSalesOperation(ctx,SALES_PERMISSIONS.INVOICES_VIEW,e,b)
  }
  if(kind==='PURCHASES'||kind==='INTEGRITY'){
    if(kind==='INTEGRITY')await authorizeFeatureOperation(ctx,P.PURCHASES,target)
    await authorizePurchasingOperation(ctx,PURCHASING_PERMISSIONS.INVOICES_VIEW,e,b)
  }
  if(kind==='INVENTORY'){
    await authorizeInventoryOperation(ctx,INVENTORY_PERMISSIONS.MOVEMENTS_VIEW,e,b)
    await authorizeInventoryOperation(ctx,INVENTORY_PERMISSIONS.BALANCES_VIEW,e,b)
  }
  if(kind==='PAYMENTS'||kind==='INTEGRITY'){
    if(kind==='INTEGRITY')await authorizeFeatureOperation(ctx,P.PAYMENTS,target)
    await authorizePayment(ctx,PAYMENTS_PERMISSIONS.RECONCILIATION_VIEW,e,b)
    if(kind==='PAYMENTS'){
      await authorizePayment(ctx,PAYMENTS_PERMISSIONS.CASH_VIEW,e,b)
      // A PDF may contain proven party-payment totals. The same rights are required at every byte read and print.
      const a=await authorizePartyOpening(ctx,q,false),r=await authorizePayment(ctx,PAYMENTS_PERMISSIONS.RECEIPTS_VIEW,e,b),d=await authorizePayment(ctx,PAYMENTS_PERMISSIONS.DISBURSEMENTS_VIEW,e,b)
      if([a,r,d].some(x=>x.tenantId!==actor.tenantId||x.userId!==actor.userId||x.sessionId!==actor.sessionId||x.deviceId!==actor.deviceId))throw new RpcFault('ACCESS_DENIED')
    }
  }
  if(kind==='ACCOUNTING'||kind==='INTEGRITY'){
    if(kind==='INTEGRITY')await authorizeFeatureOperation(ctx,P.ACCOUNTING,target)
    await authorizeAccounting(ctx,ACCOUNTING_PERMISSIONS.JOURNALS_VIEW,e)
    await authorizeAccounting(ctx,ACCOUNTING_PERMISSIONS.INTEGRITY_VIEW,e)
  }
  const db=await connectDatabase()
  await db.$transaction(tx=>requireReportingActiveScope(tx,actor,q))
  return actor
}
// Localized labels; raw enum identifiers are intentionally included for precise evidence.
type Words=readonly [string,string,string]
export const reportWord=(l:PrintLocale,v:Words)=>v[l==='fa'?0:l==='ps'?1:2]
export const reportWords={
 metric:['شاخص','شاخص','Metric'],count:['تعداد','شمېر','Count'],status:['وضعیت','حالت','Status'],type:['نوع','ډول','Type'],
 from:['از (UTC، شامل)','له (UTC، شامل)','From (UTC, inclusive)'],to:['تا (UTC، غیرشامل)','تر (UTC، پرته له پای)','Until (UTC, exclusive)'],asOf:['زمان تهیه (UTC)','د جوړېدو وخت (UTC)','As of (UTC)'],
 total:['مجموع','ټول','Total'],posted:['ثبت‌شده','ثبت شوی','Posted'],missing:['مدارک اولیه ناقص','لومړني اسناد نیمګړي','Missing basic evidence'],
 unavailable:['در دسترس نیست / تأیید نشده','نشته / نه دی تایید شوی','Unavailable / unverified'],
 empty:['رکوردی نیست','ریکارډ نشته','No records'],basis:['وضعیت عملیاتی فعلی؛ نه گزارش تاریخی','اوسنی عملیاتي حالت؛ نه تاریخي راپور','Current operational status; not historical'],
 warning:['هشدار','خبرداری','Warning']
} as const
const enumWords:Record<string,Words>={
 DRAFT:['پیش‌نویس','مسوده','Draft'],PENDING_APPROVAL:['در انتظار تأیید','د تایید په تمه','Pending approval'],APPROVED:['تأییدشده','تایید شوی','Approved'],POSTED:reportWords.posted,VOIDED:['باطل','باطل','Voided'],CANCELLED:['لغوشده','لغوه شوی','Cancelled'],REVERSED:['معکوس','معکوس','Reversed'],FAILED:['ناموفق','ناکام','Failed'],REJECTED:['ردشده','رد شوی','Rejected'],
 RECEIPT:['دریافت','ترلاسه کول','Receipt'],DISBURSEMENT:['پرداخت','تادیه','Disbursement'],
 CURRENT:['فعلی','اوسنی','Current'],STALE:['قدیمی','زوړ','Stale'],REBUILDING:['بازسازی','بیا جوړونه','Rebuilding'],
 PENDING_CLEARANCE:['در انتظار تسویه','د تصفیې په تمه','Pending clearance'],NOT_REQUIRED:['لازم نیست','اړین نه دی','Not required'],PENDING:['در انتظار','په تمه','Pending'],PARTIALLY_CLEARED:['تسویه جزئی','جزوي تصفیه','Partially cleared'],CLEARED:['تسویه‌شده','تصفیه شوی','Cleared'],DISPUTED:['مورد اختلاف','اختلافي','Disputed'],
 SALES_INVOICE:['فاکتور فروش','د پلور بل','Sales invoice'],PURCHASE_INVOICE:['فاکتور خرید','د پېر بل','Purchase invoice'],PAYMENT:['پرداخت','تادیه','Payment'],MANUAL:['دستی','لاسي','Manual'],OPENING_BALANCE:['مانده افتتاحیه','پرانیستونکې بیلانس','Opening balance'],PARTY_OPENING:['افتتاحیه طرف حساب','د لوري پرانیسته','Party opening'],SALES_RETURN:['برگشت فروش','د پلور بېرته ستنول','Sales return'],PURCHASE_RETURN:['برگشت خرید','د پېر بېرته ستنول','Purchase return'],
 SETTLE:['تسویه','تصفیه','Settlement'],LOAN:['قرض','پور','Loan'],ADVANCE:['پیش‌پرداخت','مخکینۍ تادیه','Advance'],REFUND:['بازپرداخت','بېرته تادیه','Refund'],REVERSAL:['اصلاح معکوس','معکوس سمون','Reversal']
}
export function reportEnum(l:PrintLocale,k:string){const w=enumWords[k];return w?reportWord(l,w)+' ('+k+')':k}
const warnings:Record<string,Words>={
 POSTED_EVIDENCE_INCOMPLETE:['برخی اسناد ثبت‌شده مدارک اولیه ناقص دارند.','د ځینو ثبت شویو اسنادو لومړني شواهد نیمګړي دي.','Some posted documents have incomplete basic evidence.'],
 AUDIT_CHAIN_NOT_VERIFIED:['زنجیره حسابرسی بررسی نشده است.','د پلټنې لړۍ نه ده تایید شوې.','Audit chain not verified.'],
 CURRENT_STATUS_NOT_HISTORICAL:reportWords.basis,
 MONETARY_TOTALS_NOT_VERIFIED:['مجموع مبالغ تأیید نشده است.','ټول مالي مقدارونه نه دي تایید شوي.','Monetary totals not verified.'],
 LEDGER_BALANCES_NOT_VERIFIED:['مانده دفترکل تأیید نشده است.','د عمومي دفتر بیلانس نه دی تایید شوی.','Ledger balances not verified.'],
 POSTING_ENGINE_NOT_VERIFIED:['موتور ثبت مالی بررسی نشده است.','د مالي ثبت سیستم نه دی تایید شوی.','Posting engine not verified.'],
 MIXED_DATE_BASIS_NOT_COMPARABLE:['مبنای تاریخ منابع متفاوت است؛ مقایسه مستقیم مجاز نیست.','د سرچینو د نېټې بنسټونه توپیر لري.','Mixed source date bases are not directly comparable.'],
 CROSS_MODULE_RECONCILIATION_NOT_VERIFIED:['تطبیق میان ماژول‌ها تأیید نشده است.','د برخو ترمنځ تطبیق نه دی تایید شوی.','Cross-module reconciliation not verified.'],
 SOURCE_POSTED_EVIDENCE_INCOMPLETE:['مدرک ثبت منبع ناقص است.','د سرچینې د ثبت شواهد نیمګړي دي.','Posted source evidence incomplete.'],
 JOURNAL_SOURCE_REFERENCE_MISSING:['مرجع منبع سند حسابداری موجود نیست.','د حسابدارۍ سند سرچینه نشته.','Journal source reference missing.']
}
export function countTable(l:PrintLocale,key:string,title:string,rows:readonly (readonly [string,number])[],label=reportWord(l,reportWords.metric)):PrintTable{
  if(rows.some(([,n])=>!Number.isSafeInteger(n)||n<0))throw new RpcFault('CONFLICT')
  return {key,title,columns:[{key:'metric',title:label,weight:3},{key:'count',title:reportWord(l,reportWords.count),weight:1,align:'end',direction:'ltr'}],rows:rows.map(([name,n])=>[name,String(n)]),emptyText:reportWord(l,reportWords.empty)}
}
type PeriodSnapshot={legalEntityId:string;branchId:string;fromInclusive:string;toExclusive:string;asOfUtc:string;warnings:readonly string[];calculationBasis:'OPERATIONAL_CURRENT'}
export function reportDocument(l:PrintLocale,type:string,q:ReportingPeriodRequest,s:PeriodSnapshot,tables:readonly PrintTable[],extraNotes:readonly string[]=[]):PrintDocument{
  if(q.legalEntityId!==s.legalEntityId||q.branchId!==s.branchId||q.fromInclusive!==s.fromInclusive||q.toExclusive!==s.toExclusive||s.calculationBasis!=='OPERATIONAL_CURRENT')throw new RpcFault('CONFLICT')
  const title=studioSource(type)?.label[l]??type
  return {title,branding:{name:'MetaBase',lines:[]},metadata:{title,fields:[
    {key:'from',label:reportWord(l,reportWords.from),value:formatPrintDateTime(s.fromInclusive),direction:'ltr'},
    {key:'to',label:reportWord(l,reportWords.to),value:formatPrintDateTime(s.toExclusive),direction:'ltr'},
    {key:'date',label:reportWord(l,reportWords.asOf),value:formatPrintDateTime(s.asOfUtc),direction:'ltr'}
  ]},tables,notes:[...new Set([reportWord(l,reportWords.basis),...s.warnings.map(w=>warnings[w]?reportWord(l,warnings[w]!):w),...extraNotes])],footer:['MetaBase']}
}
