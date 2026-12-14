// src/main/modules/connect/connect.report.ts
import type { ConnectCachePage } from '../../../shared/contracts/connect/connect.sync'
import type { ConnectExportRequest } from '../../../shared/contracts/connect/connect.export'
import type { PrintDocument } from '../../../shared/contracts/printing/printing-document'
import type { PrintSettings } from '../../../shared/contracts/printing/printing-template'
import { renderPrintDocument } from '../printing/printing.renderer'
import { generatePrintPdf } from '../printing/printing.pdf.service'
const labels={en:{title:'Branch records',captured:'Source snapshot',received:'Received locally',page:'Data page',empty:'No records',note:'Read-only synchronized records. Raw values (including minor/scaled amounts) are not a verified financial report.'},fa:{title:'سوابق شعبه',captured:'زمان ثبت اطلاعات مبدأ',received:'زمان دریافت محلی',page:'صفحه اطلاعات',empty:'رکوردی وجود ندارد',note:'سوابق همگام‌شده و فقط خواندنی؛ مقادیر خام و مقیاس‌دار گزارش مالی تأییدشده نیستند.'},ps:{title:'د څانګې ریکارډونه',captured:'د سرچینې د معلوماتو وخت',received:'د ترلاسه کولو وخت',page:'د معلوماتو پاڼه',empty:'ریکارډ نشته',note:'همغږي شوي، یوازې د لوستلو ریکارډونه؛ خام او مقیاس لرونکي ارزښتونه تایید شوی مالي راپور نه دی.'}} as const
export function connectReportDocument(page:ConnectCachePage,q:ConnectExportRequest,label:string):PrintDocument {
 const t=labels[q.locale],indices=q.columns.map(c=>{const i=page.columns.indexOf(c);if(i<0)throw new Error('CONNECT_COLUMN_INVALID');return i})
 const date=(v:number)=>new Date(v).toISOString()
 return {title:t.title,branding:{name:label,lines:['MetaBase Connect']},subtitle:t.note,metadata:{title:page.dataset,fields:[{label:t.captured,value:date(page.capturedAt),direction:'ltr'},{label:t.received,value:date(q.receivedAt),direction:'ltr'},{label:t.page,value:String(q.index+1)}]},tables:[{title:page.dataset,columns:q.columns.map(c=>({title:c,weight:1})),rows:page.rows.map(row=>indices.map(i=>row[i]??'')),emptyText:t.empty}]}
}
export async function buildConnectPdf(page:ConnectCachePage,q:ConnectExportRequest,label:string):Promise<Buffer>{
 const settings:PrintSettings={locale:q.locale,direction:q.locale==='en'?'ltr':'rtl',paper:'A4',orientation:'landscape',monochrome:false,pageNumbers:true}
 return generatePrintPdf(renderPrintDocument(connectReportDocument(page,q,label),settings),settings)
}
