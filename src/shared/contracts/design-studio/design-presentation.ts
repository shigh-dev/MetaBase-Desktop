import { DEFAULT_STUDIO_STYLE, studioFontFamily, type StudioCanvasNode, type StudioGroup, type StudioLayout, type StudioNode, type StudioStyle, type StudioWatermark } from './design-document'
import { visiblePrintSummary, type PrintDocument, type PrintFieldGroup, type PrintTable } from '../printing/printing-document'

/** Pure, renderer-independent rules: no HTML, DOM, IPC, or stored data mutation. */
export type StudioCss = Record<string,string>
export type StudioTableNode=Extract<StudioNode,{type:'table'}>
export interface StudioVisual {tag:string;children:readonly (StudioVisual|string)[];attrs:Record<string,string>;style:StudioCss}
const el=(tag:string,children:readonly (StudioVisual|string)[]=[],attrs:Record<string,string>={},style:StudioCss={}):StudioVisual=>({tag,children,attrs,style})
const cls=(tag:string,c:string,children:readonly (StudioVisual|string)[]=[])=>el(tag,children,{class:c})
export const studioText=(value:string,direction:'auto'|'ltr'|'rtl'='auto')=>el('bdi',[value],{dir:direction})
export const studioImageStyle=(fit:string='contain'):StudioCss=>({display:'block',width:'100%',height:'100%','min-width':'0','min-height':'0','max-width':'100%','max-height':'100%','object-fit':fit})
export const studioWatermarkImageStyle:StudioCss={...studioImageStyle(),position:'absolute',left:'0',top:'0'}
export function studioStyle(s:StudioStyle,mono:boolean):StudioCss {
 return {'box-sizing':'border-box','font-family':studioFontFamily(s.font),'font-size':s.size+'pt','font-weight':s.bold?'700':'400','font-style':s.italic?'italic':'normal',color:mono?'#222222':s.color,'background-color':mono&&s.background!=='transparent'?'#eeeeee':s.background,'text-align':s.align,border:s.border+'mm '+(s.borderStyle??'solid')+' '+(mono?'#777777':s.borderColor),'border-radius':s.radius+'mm',padding:s.padding+'mm',opacity:String(s.opacity/100),'overflow-wrap':'anywhere','text-decoration':s.underline?'underline':'none','line-height':String(s.lineHeight??1.45),'letter-spacing':(s.letterSpacing??0)+'pt'}
}
export function studioNodeStyle(n:StudioNode|StudioCanvasNode,mono:boolean):StudioCss {
 const s=studioStyle(n.style,mono),c='rect' in n?n:null
 const geometry:StudioCss=c?{position:'absolute',left:c.rect.x+'mm',top:c.rect.y+'mm',width:c.rect.width+'mm',height:c.rect.height+'mm',transform:'rotate('+c.rotation+'deg) scale('+(c.style.flipX?-1:1)+','+(c.style.flipY?-1:1)+')',overflow:'hidden',display:'flex','flex-direction':'column','justify-content':c.style.verticalAlign==='top'?'flex-start':c.style.verticalAlign==='bottom'?'flex-end':'center'}:{position:'relative',width:(n.style.widthPercent??100)+'%','margin-inline-start':n.style.placement==='end'||n.style.placement==='center'?'auto':'0','margin-inline-end':n.style.placement==='center'?'auto':'0'}
 return {...s,...geometry,...(n.type==='shape'&&n.shape==='ellipse'?{'border-radius':'50%'}:{}),...(n.type==='table'?{'--studio-cell-border':(n.style.border||.12)+'mm '+(n.style.borderStyle??'solid')+' '+(mono?'#999999':n.style.borderColor),'--studio-cell-padding':n.style.padding+'mm','--studio-header-color':mono?'#dedede':n.headerColor,'--studio-header-text':mono?'#222222':n.headerTextColor}:{})}
}
/** All values are content-box millimetres, including during repeated-page print. */
export function studioWatermarkStyle(w:StudioWatermark,mono:boolean,print=false):StudioCss {
 return {position:print&&w.repeat==='all'?'fixed':'absolute',left:w.x+'mm',top:w.y+'mm',width:w.width+'mm',height:w.height+'mm',opacity:String(w.opacity/100),transform:'rotate('+w.rotation+'deg)','transform-origin':'center center',color:mono?'#444444':w.color,'font-family':studioFontFamily(w.font),'font-size':Math.min(48,w.height*2)+'pt','font-weight':'400','line-height':'1.25','text-align':'center',display:'flex','align-items':'center','justify-content':'center',overflow:'hidden','pointer-events':'none','z-index':'0','box-sizing':'border-box'}
}
export function studioField(doc:PrintDocument,key:string):{value:string;label:string;direction:'auto'|'ltr'|'rtl'}|undefined {
 if(key==='document.title')return {value:doc.title,label:'',direction:'auto'}
 if(key==='document.subtitle')return {value:doc.subtitle??'',label:'',direction:'auto'}
 if(key==='branding.name')return {value:doc.branding.name,label:'',direction:'auto'}
 const line=/^branding\.line\.(\d)$/.exec(key)
 if(line)return {value:doc.branding.lines[Number(line[1])]??'',label:'',direction:'auto'}
 const [g,k]=key.split('.'),group=g==='metadata'?doc.metadata:g==='party'?doc.party:g==='summary'?doc.summary:undefined
 const v=group?.fields.find(f=>f.key===k)
 return v?{value:v.value,label:v.label,direction:v.direction??'auto'}:undefined
}
export function studioFieldTree(doc:PrintDocument,key:string,label:boolean):StudioVisual[] {
 const f=studioField(doc,key)
 return f&&(f.value||label&&f.label)?[...(label&&f.label?[studioText(f.label+': ')]:[]),studioText(f.value,f.direction)]:[]
}
function fields(g:PrintFieldGroup|undefined):StudioVisual[] {
 return g?.fields.length?[cls('div','studio-group-title',[studioText(g.title)]),...g.fields.map(f=>cls('div','studio-field',[el('span',[studioText(f.label)]),el('strong',[studioText(f.value,f.direction)])]))]:[]
}
function headerFields(g:PrintFieldGroup|undefined,c:string):StudioVisual[] {
 return g?.fields.length?[cls('section','field-group '+c,[el('h2',[studioText(g.title)]),el('dl',g.fields.map(f=>cls('div','field',[el('dt',[studioText(f.label)]),el('dd',[studioText(f.value,f.direction)])])))])]:[]
}
export function studioGroupTree(doc:PrintDocument,g:StudioGroup):StudioVisual[] {
 switch(g){
 case 'header':return [cls('header','business-header',[...headerFields(doc.party,'party'),cls('section','brand',[...(doc.branding.logoDataUrl?[el('img',[],{src:doc.branding.logoDataUrl,alt:''})]:[]),el('h2',[studioText(doc.branding.name)]),...doc.branding.lines.filter(s=>s.trim()).map(s=>el('p',[studioText(s)]))]),...headerFields(doc.metadata,'metadata')])]
 case 'party':return fields(doc.party)
 case 'metadata':return fields(doc.metadata)
 case 'summary':return fields(visiblePrintSummary(doc))
 case 'branding':return [el('strong',[studioText(doc.branding.name)]),...doc.branding.lines.map(s=>el('p',[studioText(s)]))]
 case 'notes':return (doc.notes??[]).map(s=>el('p',[studioText(s)]))
 case 'signatures':return doc.signatures?.length?[cls('div','studio-signatures',doc.signatures.map(s=>el('span',[studioText(s)])))]:[]
 case 'footer':return (doc.footer??[]).map(s=>el('p',[studioText(s)]))
 }
}
export function studioTableTree(t:PrintTable,n:StudioTableNode):StudioVisual[] {
 const configured=new Map(n.columns.map(c=>[c.key,c])),order=new Map(n.columns.map((c,i)=>[c.key,i]))
 const cols=t.columns.map((c,i)=>({c,i,override:c.key?configured.get(c.key):undefined})).sort((a,b)=>(order.get(a.c.key??'')??100+a.i)-(order.get(b.c.key??'')??100+b.i))
 const total=cols.reduce((sum,x)=>sum+(x.override?.weight??x.c.weight),0)
 const align=(c:typeof cols[number]):StudioCss=>({'text-align':c.override?.align??c.c.align??'start'})
 const rows=t.rows.map(r=>el('tr',cols.map(c=>el('td',[studioText(r[c.i]!,c.c.direction)],{},align(c)))))
 return [cls('table','studio-table'+(n.repeatHeader?'':' no-repeat')+(n.stripes?' stripes':''),[
 el('colgroup',cols.map(c=>el('col',[],{}, {width:((c.override?.weight??c.c.weight)*100/total).toFixed(5)+'%'}))),
 el('thead',[el('tr',[el('th',[studioText(t.title)],{colspan:String(cols.length)})]),el('tr',cols.map(c=>el('th',[studioText(c.c.title,c.c.direction)],{scope:'col'},align(c))))]),
 el('tbody',rows.length?rows:[el('tr',[el('td',[studioText(t.emptyText)],{colspan:String(cols.length)})])])
 ]),...(t.subtotal?.length?fields({title:t.title,fields:t.subtotal}):[])]
}
export const studioRequiredTable:StudioTableNode={id:'required-table',type:'table',target:'all',columns:[],repeatHeader:true,stripes:true,headerColor:'#243B53',headerTextColor:'#FFFFFF',style:{...DEFAULT_STUDIO_STYLE,size:9,border:.18,padding:1}}
export function studioNodes(layout:StudioLayout):StudioNode[]{return layout.sections.flatMap<StudioNode>(s=>s.kind==='flow'?[s.node]:s.nodes)}
export function studioTableIndices(doc:PrintDocument,layout:StudioLayout,n:StudioTableNode):number[]{
 const seen=new Set<number>()
 const nodes=studioNodes(layout).filter((node):node is StudioTableNode=>node.type==='table')
 const last=nodes[nodes.length-1]
 const targets=new Set(nodes.map(x=>x.target)),invoice=doc.tables.some(x=>x.key==='invoice-settlement')
 // Older templates that target items/totals individually still receive new account tables
 // adjacent to their last data table, unless an explicit target already handles them.
 for(const node of nodes){
 const selected=doc.tables.flatMap((t,i)=>{
   const account=invoice&&['invoice-settlement','invoice-adjustments','account-balances'].includes(t.key??'')
   const fallback=account&&node===last&&!targets.has('all')&&!targets.has(t.key??'')
   return (node.target==='all'||t.key===node.target||fallback)&&!seen.has(i)?[i]:[]
 })
 if(node.id===n.id)return selected
 selected.forEach(i=>seen.add(i))
 }
 return []
}
export function studioRequired(doc:PrintDocument,layout:StudioLayout):{content:StudioVisual[];tables:StudioVisual[]} {
 const nodes=studioNodes(layout),groups=new Set(nodes.flatMap(n=>n.type==='group'?[n.group]:[]))
 if(groups.has('header')){groups.add('branding');groups.add('party');groups.add('metadata')}
 const content:StudioVisual[]=[]
 if(!nodes.some(n=>n.type==='field'&&n.key==='document.title'))content.push(el('h1',[studioText(doc.title)]))
 if(doc.subtitle&&!nodes.some(n=>n.type==='field'&&n.key==='document.subtitle'))content.push(el('p',[studioText(doc.subtitle)]))
 for(const g of ['branding','party','metadata','summary','notes','signatures','footer'] as const)if(!groups.has(g))content.push(...studioGroupTree(doc,g))
 const targets=new Set(nodes.flatMap(n=>n.type==='table'?[n.target]:[]))
 const hasAccountFallback=targets.size>0&&doc.tables.some(t=>t.key==='invoice-settlement')
 const tables=doc.tables.flatMap(t=>targets.has('all')||targets.has(t.key??'')||hasAccountFallback&&['invoice-settlement','invoice-adjustments','account-balances'].includes(t.key??'')?[]:studioTableTree(t,studioRequiredTable))
 return {content,tables}
}
/** Identical document styles in the GrapesJS iframe and Chromium PDF. UI chrome is separate. */
export const STUDIO_CONTENT_CSS=`
*{box-sizing:border-box}p,h1,h2,dl,dd{margin:0}bdi{unicode-bidi:isolate;white-space:pre-wrap;overflow-wrap:anywhere}
.studio-sheet-content{position:relative;display:flow-root;overflow-wrap:anywhere;isolation:isolate}.studio-content{position:relative;display:flow-root;z-index:1}
.business-header{border-top:1.1mm solid currentColor;border-bottom:.25mm solid #cbd5e1;padding:4mm 0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3mm;align-items:start;break-inside:avoid}.business-header .brand{text-align:center;grid-column:2;grid-row:1;min-width:0}.business-header .brand img{display:block;width:100%;max-width:30mm;height:20mm;object-fit:contain;margin:0 auto 2mm}.business-header .brand h2{font-size:1.5em}.business-header .brand p{font-size:.9em;color:#475569;margin-top:1mm}.business-header .party{grid-column:1;grid-row:1}.business-header .metadata{grid-column:3;grid-row:1}.business-header .field-group h2{background:#e8edf2;font-size:1em;padding:1.3mm 2mm;margin-bottom:1mm}.business-header .field-group dl{font-size:.9em}.business-header .field{display:flex;justify-content:space-between;gap:2mm;padding:.7mm 0;border-bottom:.15mm solid #e8edf2}.business-header .field dd{font-weight:600;text-align:end}
.studio-narrow .business-header{display:block}.studio-narrow .business-header>section{margin-bottom:2mm}
.studio-band{position:relative;width:100%;break-inside:avoid;page-break-inside:avoid}.studio-flow{overflow-wrap:anywhere}.studio-field{display:flex;justify-content:space-between;gap:2mm;padding:.6mm 0;break-inside:avoid}.studio-group-title{font-weight:bold;margin-bottom:1mm;break-after:avoid}
.studio-table{width:100%;border-collapse:collapse;table-layout:fixed;overflow-wrap:anywhere;margin-top:1mm;break-inside:auto}.studio-table th,.studio-table td{border:var(--studio-cell-border,.12mm solid #CAD5E0);padding:var(--studio-cell-padding,1mm);vertical-align:top;overflow-wrap:anywhere;white-space:normal;text-align:start}.studio-table th{background-color:var(--studio-header-color,#243B53);color:var(--studio-header-text,#FFFFFF);font-weight:bold}.studio-table tr{break-inside:avoid;page-break-inside:avoid}.studio-table thead{display:table-header-group}.studio-table.no-repeat thead{display:table-row-group}.studio-table tbody{display:table-row-group}
.studio-table.stripes tbody tr:nth-child(even){background:rgba(236,242,247,.65)}.studio-has-watermark .studio-table th{background-color:color-mix(in srgb,var(--studio-header-color,#243B53) 68%,transparent)}.studio-has-watermark .studio-table.stripes tbody tr:nth-child(even){background:rgba(236,242,247,.46)}
.studio-image{display:block;width:100%;height:100%}.studio-code{display:block;width:100%;height:100%;object-fit:contain}.studio-required{break-before:auto;margin-top:3mm}.studio-signatures{display:flex;gap:4mm;justify-content:space-around;break-inside:avoid}.studio-signatures span{flex:1;text-align:center;border-bottom:.2mm dashed #94a3b8;padding-bottom:5mm}.studio-required h1{font-size:14pt}
.studio-mono img,.studio-mono svg{filter:grayscale(1)}
`
export function studioSheetClasses(layout:StudioLayout,width:number):string {
 return 'studio-sheet-content'+(width<=80?' studio-narrow':'')+(layout.watermark&&layout.watermark.opacity>0?' studio-has-watermark':'')+(layout.settings.monochrome?' studio-mono':'')
}
