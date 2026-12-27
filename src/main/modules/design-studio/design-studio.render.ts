import * as QRCode from 'qrcode'
import type { PrintDocument, PrintFieldGroup, PrintTable } from '../../../shared/contracts/printing/printing-document'
import { isPrintSettings, type PrintSettings } from '../../../shared/contracts/printing/printing-template'
import type { StudioCanvasNode, StudioGroup, StudioNode, StudioProject, StudioStyle } from '../../../shared/contracts/design-studio/design-document'
import { isStudioProject } from '../../../shared/contracts/design-studio/design-validation'
import { escapePrintText as e, printText, validatePrintDocument, PRINT_LAYOUT_LIMITS } from '../printing/printing.layout'
import { studioPageCss } from './design-studio.pagination'

const font=(v:string)=>'"'+v+'",Tahoma,Arial,sans-serif'
// Font families, lengths, colors, alignment and opacity are all restricted before serialization.
function css(s:StudioStyle,mono:boolean):string {
  const fg=mono?'#222222':s.color, bg=mono&&(s.background!=='transparent')?'#eeeeee':s.background
  return `font-family:${font(s.font)};font-size:${s.size}pt;font-weight:${s.bold?700:400};font-style:${s.italic?'italic':'normal'};color:${fg};background:${bg};text-align:${s.align};border:${s.border}mm solid ${mono?'#777777':s.borderColor};border-radius:${s.radius}mm;padding:${s.padding}mm;opacity:${s.opacity/100}`
}
const attr=(s:string)=>e(s)
const style=(s:string)=>`style="${attr(s)}"`
const CODE128 = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112').split(' ')
function code128B(value:string):string {
  if(!/^[\x20-\x7e]{1,64}$/.test(value))return ''
  const data=Array.from(value,c=>c.charCodeAt(0)-32)
  const checksum=(104+data.reduce((sum,n,i)=>sum+n*(i+1),0))%103
  let x=10;const bars:string[]=[]
  for(const n of [104,...data,checksum,106]){
    const pattern=CODE128[n]
    if(!pattern)throw new Error('INVALID_BARCODE_PATTERN')
    for(const [i,w] of Array.from(pattern,Number).entries()){if(i%2===0)bars.push(`<rect x="${x}" y="0" width="${w}" height="36"/>`);x+=w}
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x+10} 36" preserveAspectRatio="xMidYMid meet" class="studio-code" role="img"><rect width="100%" height="100%" fill="white"/><g fill="#000">${bars.join('')}</g></svg>`
}
function qr(value:string):string {
  if(!value||new TextEncoder().encode(value).length>512)return ''
  const matrix=QRCode.create(value,{errorCorrectionLevel:'M'}).modules,n=matrix.size,parts:string[]=[]
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(matrix.get(y,x))parts.push(`M${x+4} ${y+4}h1v1h-1z`)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n+8} ${n+8}" class="studio-code" shape-rendering="crispEdges" role="img"><rect width="100%" height="100%" fill="white"/><path fill="black" d="${parts.join('')}"/></svg>`
}
function field(doc:PrintDocument,key:string):{value:string;label:string;direction:'auto'|'ltr'|'rtl'}|undefined {
  if(key==='document.title')return {value:doc.title,label:'',direction:'auto'}
  if(key==='document.subtitle')return {value:doc.subtitle??'',label:'',direction:'auto'}
  if(key==='branding.name')return {value:doc.branding.name,label:'',direction:'auto'}
  const line=/^branding\.line\.(\d)$/.exec(key)
  if(line)return {value:doc.branding.lines[Number(line[1])]??'',label:'',direction:'auto'}
  const [g,k]=key.split('.')
  const group=g==='metadata'?doc.metadata:g==='party'?doc.party:g==='summary'?doc.summary:undefined
  const v=group?.fields.find(f=>f.key===k)
  return v?{value:v.value,label:v.label,direction:v.direction??'auto'}:undefined
}
function groupFields(g:PrintFieldGroup|undefined):string {
  return g?.fields.length?`<div class="studio-group-title">${printText(g.title)}</div>${g.fields.map(f=>`<div class="studio-field"><span>${printText(f.label)}</span><strong>${printText(f.value,f.direction)}</strong></div>`).join('')}`:''
}
function groupHtml(doc:PrintDocument,g:StudioGroup):string {
  switch(g){
    case 'party':return groupFields(doc.party)
    case 'metadata':return groupFields(doc.metadata)
    case 'summary':return groupFields(doc.summary)
    case 'branding':return `<strong>${printText(doc.branding.name)}</strong>${doc.branding.lines.map(x=>`<p>${printText(x)}</p>`).join('')}`
    case 'notes':return (doc.notes??[]).map(x=>`<p>${printText(x)}</p>`).join('')
    case 'signatures':return doc.signatures?.length?`<div class="studio-signatures">${doc.signatures.map(x=>`<span>${printText(x)}</span>`).join('')}</div>`:''
    case 'footer':return (doc.footer??[]).map(x=>`<p>${printText(x)}</p>`).join('')
  }
}
type TableNode=Extract<StudioNode,{type:'table'}>
function tableHtml(t:PrintTable,n:TableNode,mono:boolean):string {
  const configured=new Map(n.columns.map(c=>[c.key,c]))
  // Reorder explicitly known columns, then retain every unmentioned column.
  const order=new Map(n.columns.map((c,i)=>[c.key,i]))
  const columns=t.columns.map((c,i)=>({c,i,override:c.key?configured.get(c.key):undefined}))
    .sort((a,b)=>(order.get(a.c.key??'')??100+a.i)-(order.get(b.c.key??'')??100+b.i))
  const total=columns.reduce((sum,x)=>sum+(x.override?.weight??x.c.weight),0)
  const borders=`border:${n.style.border||.12}mm solid ${mono?'#999999':n.style.borderColor};padding:${n.style.padding}mm;`
  const colStyle=(c:typeof columns[number])=>borders+`text-align:${c.override?.align??c.c.align??'start'}`
  const header=`background:${mono?'#dedede':n.headerColor};color:${mono?'#222222':n.headerTextColor};`
  const rows=t.rows.map(r=>`<tr>${columns.map(c=>`<td ${style(colStyle(c))}>${printText(r[c.i]!,c.c.direction)}</td>`).join('')}</tr>`).join('')
  return `<table class="studio-table${n.repeatHeader?'':' no-repeat'}${n.stripes?' stripes':''}"><colgroup>${columns.map(c=>`<col ${style('width:'+((c.override?.weight??c.c.weight)*100/total).toFixed(5)+'%')}/>`).join('')}</colgroup><thead><tr><th colspan="${columns.length}" ${style(borders+header)}>${printText(t.title)}</th></tr><tr>${columns.map(c=>`<th scope="col" ${style(header+colStyle(c))}>${printText(c.c.title,c.c.direction)}</th>`).join('')}</tr></thead><tbody>${rows||`<tr><td colspan="${columns.length}" ${style(borders)}>${printText(t.emptyText)}</td></tr>`}</tbody></table>${t.subtotal?.length?groupFields({title:t.title,fields:t.subtotal}):''}`
}
function image(project:StudioProject,doc:PrintDocument,id:string):string|undefined{return id==='branding-logo'?doc.branding.logoDataUrl:project.assets.find(a=>a.id===id)?.dataUrl}
export function renderStudioDocument(doc:PrintDocument,project:StudioProject,settings:PrintSettings=project.layout.settings):string {
  validatePrintDocument(doc)
  if(!isStudioProject(project)||!isPrintSettings(settings)||settings.paper!==project.layout.settings.paper||settings.orientation!==project.layout.settings.orientation||settings.locale!==project.layout.settings.locale)throw new Error('INVALID_STUDIO_PROJECT')
  const mono=settings.monochrome,seenGroups=new Set<StudioGroup>(),seenTables=new Set<number>()
  let title=false,subtitle=false,codeCount=0
  const defaultTable:TableNode={id:'required-table',type:'table',target:'all',columns:[],repeatHeader:true,stripes:true,headerColor:'#243B53',headerTextColor:'#FFFFFF',style:{font:'Tahoma',size:9,bold:false,italic:false,color:'#253442',background:'transparent',align:'start',borderColor:'#CAD5E0',border:.18,radius:0,padding:1,opacity:100}}
  function node(n:StudioNode):string{
    switch(n.type){
      case 'text':return printText(n.text)
      case 'field':{
        const f=field(doc,n.key);if(n.key==='document.title')title=true;if(n.key==='document.subtitle')subtitle=true
        return f?(n.label&&f.label?printText(f.label)+': ':'')+printText(f.value,f.direction):''
      }
      case 'image':{const src=image(project,doc,n.assetId);return src?`<img class="studio-image" alt="" src="${attr(src)}" ${style('object-fit:'+n.fit)}/>`:''}
      case 'shape':return n.shape==='line'?'<div style="height:0;width:100%;border-top:1px solid currentColor"></div>':''
      case 'code':{if(++codeCount>12)throw new Error('STUDIO_CODE_LIMIT');const v=n.binding?(field(doc,n.value)?.value??''):n.value;return n.format==='qr'?qr(v):code128B(v)}
      case 'group':seenGroups.add(n.group);return groupHtml(doc,n.group)
      case 'table':return doc.tables.map((t,i)=>{if(n.target!=='all'&&t.key!==n.target)return '';if(seenTables.has(i))return '';seenTables.add(i);return tableHtml(t,n,mono)}).join('')
    }
  }
  const parts=project.layout.sections.map(s=>{
    if(s.kind==='flow'){const inner=node(s.node);return inner?`<section class="studio-flow" ${style('margin-top:'+s.gap+'mm;'+css(s.node.style,mono))}>${inner}</section>`:''}
    return `<section class="studio-band" ${style('height:'+s.height+'mm')}>${s.nodes.map((n:StudioCanvasNode)=>{
      const r=n.rect,ellipse=n.type==='shape'&&n.shape==='ellipse'?';border-radius:50%':'',inner=node(n)
      return `<div class="studio-canvas-node" ${style(css(n.style,mono)+`;left:${r.x}mm;top:${r.y}mm;width:${r.width}mm;height:${r.height}mm;transform:rotate(${n.rotation}deg)`+ellipse)}>${inner}</div>`
    }).join('')}</section>`
  })
  // A design may move information but cannot silently omit provider tables, financial summaries,
  // evidence warnings (notes/footer), or document identification.
  const required:string[]=[]
  if(!title)required.push(`<h1>${printText(doc.title)}</h1>`)
  if(doc.subtitle&&!subtitle)required.push(`<p>${printText(doc.subtitle)}</p>`)
  for(const g of ['branding','party','metadata','summary','notes','signatures','footer'] as const)if(!seenGroups.has(g))required.push(groupHtml(doc,g))
  doc.tables.forEach((t,i)=>{if(!seenTables.has(i))required.push(tableHtml(t,defaultTable,mono))})
  const w=project.layout.watermark
  const watermark=w?`<div class="studio-watermark" ${style(`position:${w.repeat==='all'?'fixed':'absolute'};left:${w.x}mm;top:${w.y}mm;width:${w.width}mm;height:${w.height}mm;opacity:${w.opacity/100};transform:rotate(${w.rotation}deg);color:${mono?'#444444':w.color};font-family:${font(w.font)};font-size:${Math.min(48,w.height*2)}pt;font-weight:bold`)}>${w.mode==='text'?printText(w.value):`<img alt="" src="${attr(image(project,doc,w.value)??'')}"/>`}</div>`:''
  const html=`<!doctype html><html lang="${settings.locale}" dir="${settings.direction}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"><title>${e(doc.title)}</title><style>${studioPageCss(project.layout,settings)}</style></head><body>${watermark}<main class="studio-content">${parts.join('')}${required.some(Boolean)?`<section class="studio-required">${required.join('')}</section>`:''}</main></body></html>`
  if(new TextEncoder().encode(html).byteLength>PRINT_LAYOUT_LIMITS.htmlBytes)throw new Error('PRINT_DOCUMENT_TOO_LARGE')
  return html
}
