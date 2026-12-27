import { DEFAULT_PRINT_SETTINGS, type PrintLocale, type PrintPaper, type PrintSettings } from '../printing/printing-template'
import type { PrintDocument } from '../printing/printing-document'
import { DEFAULT_STUDIO_STYLE as S, studioPageSize, type StudioCanvasNode, type StudioLayout, type StudioSection, type StudioNode, type StudioStyle } from './design-document'
import { studioSource } from './design-catalog'
export function defaultStudioLayout(locale:PrintLocale='fa',paper:PrintPaper='A4'):StudioLayout {
  const settings:PrintSettings={...DEFAULT_PRINT_SETTINGS,locale,direction:locale==='en'?'ltr':'rtl',paper}
  const margin=paper==='58mm'||paper==='80mm'?4:10
  const width=studioPageSize(settings).width-margin*2
  const style=(p:Partial<StudioStyle>={}):StudioStyle=>({...S,...p})
  const header:StudioCanvasNode[]=[
    {id:'logo',type:'image',assetId:'branding-logo',fit:'contain',rect:{x:0,y:0,width:18,height:18},rotation:0,locked:false,style:style({padding:0})},
    {id:'company',type:'field',key:'branding.name',label:false,rect:{x:20,y:0,width:width-20,height:8},rotation:0,locked:false,style:style({size:12,bold:true,color:'#243B53'})},
    {id:'title',type:'field',key:'document.title',label:false,rect:{x:20,y:9,width:width-20,height:12},rotation:0,locked:false,style:style({size:13,bold:true,color:'#243B53'})}
  ]
  const group=(id:string,g:'party'|'metadata'|'summary'|'branding'|'notes'|'signatures'|'footer'):StudioSection=>({id:'section-'+id,kind:'flow',gap:2,node:{id,type:'group',group:g,style:style()}})
  const table:StudioNode={id:'all-tables',type:'table',target:'all',columns:[],repeatHeader:true,stripes:true,headerColor:'#243B53',headerTextColor:'#FFFFFF',style:style({size:9,border:.18})}
  return {version:1,settings,margins:{top:margin,right:margin,bottom:margin,left:margin},sections:[{id:'header',kind:'canvas',height:22,nodes:header},group('brand','branding'),group('party','party'),group('meta','metadata'),{id:'table-section',kind:'flow',gap:3,node:table},group('sum','summary'),group('notes','notes'),group('sign','signatures'),group('foot','footer')],watermark:null}
}
/** Fictional data for editing only; never used for a real print source. */
export function sampleStudioDocument(type:string,locale:PrintLocale):PrintDocument {
  const desc=studioSource(type),t=locale==='en'?['Sample company','Sample customer','Document','Date','Item','Qty','Unit price','Total','Sample item','Notes','Sample data only','Signature','Currency','Labor fee']:locale==='ps'?['بېلګه شرکت','بېلګه پېرودونکی','سند','نېټه','توکی','شمېر','بیه','ټول','بېلګه توکی','یادښت','یوازې بېلګه','لاسلیک','اسعار','مزدوري']:['شرکت نمونه','مشتری نمونه','سند','تاریخ','جنس','تعداد','قیمت واحد','مجموع','جنس نمونه','یادداشت','فقط اطلاعات نمونه','امضا','ارز','مزدوری']
  return {title:desc?.label[locale]??t[2]!,branding:{name:t[0]!,lines:[]},party:{title:t[1]!,fields:[{key:'name',label:t[1]!,value:t[1]!}]},metadata:{title:t[2]!,fields:[{key:'number',label:t[2]!,value:'SAMPLE-001'},{key:'date',label:t[3]!,value:'2026-01-01',direction:'ltr'}]},tables:[{key:'items',title:t[4]!,columns:[{key:'product',title:t[4]!,weight:4},{key:'quantity',title:t[5]!,weight:1},{key:'price',title:t[6]!,weight:2},{key:'total',title:t[7]!,weight:2}],rows:[[t[8]!,'2','100 AFN','200 AFN'],[t[8]!,'1','50 AFN','50 AFN']],emptyText:'—'},{key:'totals',title:t[7]!,columns:[{key:'currency',title:t[12]!,weight:1},{key:'labor',title:t[13]!,weight:2},{key:'total',title:t[7]!,weight:2}],rows:[['AFN','20','270']],emptyText:'—'}],notes:[t[10]!],signatures:[t[11]!],footer:[t[10]!]}
}
