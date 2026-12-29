import type { PrintLocale, PrintPaper } from '../printing/printing-template'
export type StudioSourceMode = 'document' | 'period' | 'party' | 'statement' | 'pricing' | 'payment-history'
export interface StudioSourceDescriptor {
  type: string
  label: Readonly<Record<PrintLocale,string>>
  mode: StudioSourceMode
  paper: PrintPaper
}
const entry=(type:string,fa:string,ps:string,en:string,mode:StudioSourceMode='document',paper:PrintPaper='A4'):StudioSourceDescriptor=>({type,label:{fa,ps,en},mode,paper})
export const STUDIO_CATALOG = [
 entry('sales.invoice','فاکتور فروش','د پلور بل','Sales invoice'),
 entry('purchasing.invoice','فاکتور خرید','د پېر بل','Purchase invoice'),
 entry('parties.opening','سند افتتاحیه','د پرانیستلو سند','Opening document'),
 entry('parties.statement','صورت حساب','د حساب بیان','Account statement','statement'),
 entry('payments.receipt','رسید پرداخت و دریافت','د تادیې او ترلاسه کولو رسید','Payment receipt','document','80mm'),
 entry('payments.history','تاریخچه مالی','مالي تاریخچه','Payment history','payment-history'),
 entry('pricing.sheet','لیست قیمت','د بیو لېست','Price sheet','pricing'),
 entry('trade-returns.sales','برگشت فروش','د پلور بېرته ستنول','Sales return'),
 entry('trade-returns.purchase','برگشت خرید','د پېر بېرته ستنول','Purchase return'),
 entry('trade-returns.paper','برگشت کاغذی','کاغذي بېرته ستنول','Paper return'),
 entry('trade-returns.correction','سند اصلاحیه','د سمون سند','Correction'),
 entry('parties.analytics','تحلیل مشتری','د پېرودونکي شننه','Customer analytics','party'),
 entry('dashboard.labor','گزارش مزدوری','د مزدورۍ راپور','Labor report','period'),
 entry('reporting.sales','گزارش فروش','د پلور راپور','Sales report','period'),
 entry('reporting.purchases','گزارش خرید','د پېر راپور','Purchase report','period'),
 entry('reporting.inventory','گزارش موجودی','د زېرمو راپور','Inventory report','period'),
 entry('reporting.payments','گزارش پرداخت','د تادیاتو راپور','Payments report','period'),
 entry('reporting.accounting','گزارش حسابداری','د حسابدارۍ راپور','Accounting report','period'),
 entry('reporting.integrity','گزارش صحت اطلاعات','د معلوماتو د بشپړتیا راپور','Integrity report','period')
] as const
export function studioSource(type:string):StudioSourceDescriptor|undefined{return STUDIO_CATALOG.find(x=>x.type===type)}
export const STUDIO_FIELD_KEYS = [
 'document.title','document.subtitle','branding.name','branding.line.0','branding.line.1','branding.line.2','branding.line.3','branding.line.4','party.name','party.code','party.sale-list','party.purchase-list',
 'metadata.number','metadata.date','metadata.posted','metadata.reference','metadata.journal','metadata.from','metadata.to','metadata.party','metadata.direction','metadata.currency','metadata.kind','metadata.search','metadata.count','metadata.page','metadata.balance','metadata.branch',
 'summary.amount','summary.before','summary.after','summary.total','summary.count','summary.paid','summary.remaining','summary.currency','summary.returned','summary.refunded','summary.credit','summary.status'
] as const
