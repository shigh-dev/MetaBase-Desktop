import { PROFESSIONAL_REPORT_V1, DEFAULT_PRINT_SETTINGS, type PrintLocale, type PrintPaper, type PrintSettings } from '../printing/printing-template'
import { formatPrintDate,formatPrintDateTime,formatPrintTime,invoiceAccountTables,type PrintDocument } from '../printing/printing-document'
import { DEFAULT_STUDIO_STYLE as S, studioPageSize, type StudioLayout, type StudioSection, type StudioNode, type StudioStyle } from './design-document'
import { studioSource } from './design-catalog'
export function defaultStudioLayout(locale:PrintLocale='fa',paper:PrintPaper='A4'):StudioLayout {
  const settings:PrintSettings={...DEFAULT_PRINT_SETTINGS,locale,direction:locale==='en'?'ltr':'rtl',paper}
  const margin=paper==='58mm'||paper==='80mm'?4:PROFESSIONAL_REPORT_V1.marginMm
  const narrow=studioPageSize(settings).width<=80
  const style=(p:Partial<StudioStyle>={}):StudioStyle=>({...S,...p})
  const group=(id:string,g:'header'|'summary'|'notes'|'signatures'|'footer',p:Partial<StudioStyle>={},gap=2):StudioSection=>({id:'section-'+id,kind:'flow',gap,node:{id,type:'group',group:g,style:style(p)}})
  const title=(id:string,key:string,p:Partial<StudioStyle>,gap:number):StudioSection=>({id:'section-'+id,kind:'flow',gap,node:{id,type:'field',key,label:false,style:style(p)}})
  const table:StudioNode={id:'all-tables',type:'table',target:'all',columns:[],repeatHeader:true,stripes:true,headerColor:'#E8EDF2',headerTextColor:'#243B53',style:style({size:narrow?8:9,border:.18,padding:1.3})}
  return {version:1,settings,margins:{top:margin,right:margin,bottom:margin,left:margin},sections:[
    group('header','header',{padding:0,color:PROFESSIONAL_REPORT_V1.accent},0),
    title('title','document.title',{size:19,bold:true,color:PROFESSIONAL_REPORT_V1.accent,align:'center',padding:0,lineHeight:1.3},5),
    title('subtitle','document.subtitle',{size:10,color:'#475569',align:'center',padding:0},1),
    {id:'table-section',kind:'flow',gap:4,node:table},
    group('sum','summary',{size:9,background:'#E8EDF2',widthPercent:narrow?100:55,placement:'end'},4),
    group('notes','notes',{color:'#475569',padding:0},3),
    group('sign','signatures',{size:9,padding:0},PROFESSIONAL_REPORT_V1.footerGapMm),
    group('foot','footer',{size:9,color:'#475569',padding:0},2)
  ],watermark:null}
}
/** Fictional data for editing only; never used for a real print source. */
export function sampleStudioDocument(type:string,locale:PrintLocale):PrintDocument {
  const desc=studioSource(type),t=locale==='en'?['Sample company','Sample customer','Document','Date','Item','Qty','Unit price','Total','Sample item','Notes','Sample data only','Signature','Currency','Labor fee']:locale==='ps'?['بېلګه شرکت','بېلګه پېرودونکی','سند','نېټه','توکی','شمېر','بیه','ټول','بېلګه توکی','یادښت','یوازې بېلګه','لاسلیک','اسعار','مزدوري']:['شرکت نمونه','مشتری نمونه','سند','تاریخ','جنس','تعداد','قیمت واحد','مجموع','جنس نمونه','یادداشت','فقط اطلاعات نمونه','امضا','ارز','مزدوری']
  const dateOnly=type==='sales.invoice'||type==='purchasing.invoice'||type==='parties.statement'
  const sampleDate=dateOnly?formatPrintDate('2026-01-01'):formatPrintDateTime('2026-01-01T17:05:00Z')
  const invoice=type==='sales.invoice'||type==='purchasing.invoice'
  const balanceLabels=locale==='fa'?['پرداخت همین فاکتور','باقی‌مانده همین فاکتور','مانده قبل از ثبت','مانده فعلی (زمان چاپ)','وضعیت تسویه','پرداخت جزئی']:locale==='ps'?['د همدې بل تادیه','د همدې بل پاتې','له ثبت مخکې پاتې','اوسنی پاتې (چاپ)','د تصفیې حالت','جزوي تادیه']:['Invoice payments','Invoice outstanding','Balance before posting','Current balance (at print)','Settlement status','Partially paid']
  const summaryFields=[{key:'total',label:t[7]!,value:'270 AFN',direction:'ltr' as const},...(invoice?[
    {key:'paid',label:balanceLabels[0]!,value:'100 AFN',direction:'ltr' as const},
    {key:'remaining',label:balanceLabels[1]!,value:'170 AFN',direction:'ltr' as const},
    {key:'before',label:balanceLabels[2]!,value:'500 AFN\n100 USD',direction:'ltr' as const},
    {key:'after',label:balanceLabels[3]!,value:'670 AFN\n100 USD',direction:'ltr' as const},
    {key:'status',label:balanceLabels[4]!,value:balanceLabels[5]!}
  ]:[])]
  return {title:desc?.label[locale]??t[2]!,branding:{name:t[0]!,lines:['0700000000','example@metabase.local']},party:{title:t[1]!,fields:[{key:'name',label:t[1]!,value:t[1]!}]},metadata:{title:t[2]!,fields:[{key:'number',label:t[2]!,value:'SAMPLE-001'},{key:'date',label:t[3]!,value:sampleDate,direction:'ltr'},...(type==='sales.invoice'?[{key:'posted',label:(locale==='fa'?'ساعت ثبت':locale==='ps'?'د ثبت وخت':'Posted time'),value:formatPrintTime('2026-01-01T17:05:00Z',new Intl.DateTimeFormat().resolvedOptions().timeZone),direction:'ltr' as const}]:[])]},tables:[{key:'items',title:t[4]!,columns:[{key:'product',title:t[4]!,weight:4},{key:'quantity',title:t[5]!,weight:1},{key:'price',title:t[6]!,weight:2},{key:'total',title:t[7]!,weight:2}],rows:[[t[8]!,'2','100 AFN','200 AFN'],[t[8]!,'1','50 AFN','50 AFN']],emptyText:'—'},{key:'totals',title:t[7]!,columns:[{key:'currency',title:t[12]!,weight:1},{key:'labor',title:t[13]!,weight:2},{key:'total',title:t[7]!,weight:2}],rows:[['AFN','20','270']],emptyText:'—'},...(invoice?invoiceAccountTables(locale,[{currencyCode:'AFN',total:'270',paid:'100',remaining:'170',before:'500',after:'670',status:balanceLabels[5]!},{currencyCode:'USD',total:'—',paid:'—',remaining:'—',before:'100',after:'100',status:'—'}]):[])],summary:{title:t[7]!,fields:summaryFields},notes:[t[10]!],signatures:[t[11]!],footer:[t[10]!]}
}
