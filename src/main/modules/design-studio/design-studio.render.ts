import * as QRCode from 'qrcode'
import type { PrintDocument } from '../../../shared/contracts/printing/printing-document'
import { isPrintSettings, type PrintSettings } from '../../../shared/contracts/printing/printing-template'
import { studioPageSize, type StudioNode, type StudioProject } from '../../../shared/contracts/design-studio/design-document'
import { isStudioProject } from '../../../shared/contracts/design-studio/design-validation'
import { escapePrintText as e, printText, validatePrintDocument, PRINT_LAYOUT_LIMITS } from '../printing/printing.layout'
import { studioField, studioFieldTree, studioGroupTree, studioImageStyle, studioNodeStyle, studioRequired, studioRequiredTable, studioSheetClasses, studioTableIndices, studioTableTree, studioWatermarkImageStyle, studioWatermarkStyle, type StudioCss, type StudioVisual } from '../../../shared/contracts/design-studio/design-presentation'
import { studioPageCss } from './design-studio.pagination'

const attr=(s:string)=>e(s)
const style=(s:StudioCss)=>`style="${attr(Object.entries(s).map(([k,v])=>k+':'+v).join(';'))}"`
// Only the shared, static tag/attribute vocabulary reaches this serializer. Text and attribute values remain escaped.
function visual(v:StudioVisual|string):string {
 if(typeof v==='string')return e(v)
 const attributes=Object.entries(v.attrs).map(([k,x])=>` ${k}="${attr(x)}"`).join('')
 const css=Object.keys(v.style).length?' '+style(v.style):''
 if(v.tag==='img'||v.tag==='col')return `<${v.tag}${attributes}${css}>`
 return `<${v.tag}${attributes}${css}>${v.children.map(visual).join('')}</${v.tag}>`
}
const visuals=(nodes:readonly StudioVisual[])=>nodes.map(visual).join('')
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
function image(project:StudioProject,doc:PrintDocument,id:string):string|undefined{return id==='branding-logo'?doc.branding.logoDataUrl:project.assets.find(a=>a.id===id)?.dataUrl}
export function renderStudioDocument(doc:PrintDocument,project:StudioProject,settings:PrintSettings=project.layout.settings):string {
  validatePrintDocument(doc)
  // The document provider uses the requested language. The saved layout owns its geometry,
  // not the language or direction of an individual print job.
  if(!isStudioProject(project)||!isPrintSettings(settings)||settings.paper!==project.layout.settings.paper||settings.orientation!==project.layout.settings.orientation)throw new Error('INVALID_STUDIO_PROJECT')
  const layout=project.layout,mono=settings.monochrome
  let codeCount=0
  function node(n:StudioNode):string{
    switch(n.type){
      case 'text':return printText(n.text)
      case 'field':return visuals(studioFieldTree(doc,n.key,n.label))
      case 'image':{const src=image(project,doc,n.assetId);return src?`<img class="studio-image" alt="" src="${attr(src)}" ${style(studioImageStyle(n.fit))}/>`:''}
      case 'shape':return n.shape==='line'?'<div style="height:0;width:100%;border-top:1px solid currentColor"></div>':''
      case 'code':{if(++codeCount>12)throw new Error('STUDIO_CODE_LIMIT');const v=n.binding?(studioField(doc,n.value)?.value??''):n.value;return n.format==='qr'?qr(v):code128B(v)}
      case 'group':return visuals(studioGroupTree(doc,n.group))
      case 'table':return studioTableIndices(doc,layout,n).map(i=>visuals(studioTableTree(doc.tables[i]!,n))).join('')
    }
  }
  const parts=layout.sections.map(s=>{
   if(s.kind==='flow'){const inner=node(s.node);return inner?`<section class="studio-flow" ${style({...studioNodeStyle(s.node,mono),'margin-top':s.gap+'mm'})}>${inner}</section>`:''}
   return `<section class="studio-band" ${style({height:s.height+'mm'})}>${s.nodes.map(n=>`<div class="studio-canvas-node" ${style(studioNodeStyle(n,mono))}>${node(n)}</div>`).join('')}</section>`
  })
  // Preserve mandatory document identification, all provider tables, financial summaries and warnings.
  const required=studioRequired(doc,layout)
  const requiredHtml=required.content.length||required.tables.length?`<section class="studio-required">${visuals(required.content)}${required.tables.length?`<div ${style(studioNodeStyle(studioRequiredTable,mono))}>${visuals(required.tables)}</div>`:''}</section>`:''
  const w=layout.watermark
  const src=w?.mode==='image'?image(project,doc,w.value):undefined
  const watermark=w?`<div class="studio-watermark" ${style(studioWatermarkStyle(w,mono,true))}>${w.mode==='text'?printText(w.value):src?`<img alt="" src="${attr(src)}" ${style(studioWatermarkImageStyle)} />`:''}</div>`:''
  const html=`<!doctype html><html lang="${settings.locale}" dir="${settings.direction}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"><title>${e(doc.title)}</title><style>${studioPageCss(layout,settings)}</style></head><body><div class="${studioSheetClasses({...layout,settings},studioPageSize(settings).width)}">${watermark}<main class="studio-content">${parts.join('')}${requiredHtml}</main></div></body></html>`
  if(new TextEncoder().encode(html).byteLength>PRINT_LAYOUT_LIMITS.htmlBytes)throw new Error('PRINT_DOCUMENT_TOO_LARGE')
  return html
}
