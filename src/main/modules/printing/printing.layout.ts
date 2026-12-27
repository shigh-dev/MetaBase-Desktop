import { isPrintSettings, type PrintSettings, type PrintTemplate } from '../../../shared/contracts/printing/printing-template'
import type { PrintDocument, PrintField, PrintFieldGroup } from '../../../shared/contracts/printing/printing-document'
const papers = { A4: [210,297], A5: [148,210], Letter: [215.9,279.4], Legal: [215.9,355.6], '80mm':[80,200], '58mm':[58,200] } as const
export const PRINT_LAYOUT_LIMITS = Object.freeze({ tables: 40, rows: 10000, cells: 100000, textUnits: 4000000, logoChars: 180000, htmlBytes: 16000000 })
export function resolvePrintLayout(settings: PrintSettings, template: PrintTemplate) {
  if (!isPrintSettings(settings) || !/^#[a-fA-F0-9]{6}$/.test(template.accent) || !Number.isFinite(template.marginMm) || template.marginMm < 7 || template.marginMm > 25 || !Number.isFinite(template.footerGapMm) || template.footerGapMm < 2 || template.footerGapMm > 20) throw new Error('INVALID_PRINT_LAYOUT')
  const [w,h] = papers[settings.paper], [widthMm,heightMm] = settings.orientation === 'landscape' ? [h,w] : [w,h]
  return { widthMm,heightMm,marginMm:widthMm<=80?4:template.marginMm,footerGapMm:template.footerGapMm,accent:settings.monochrome ? '#222222' : template.accent, compact:widthMm-2*template.marginMm < 140 }
}
export function validatePrintDocument(doc: PrintDocument): void {
  let units=0,rows=0,cells=0
  const text=(v:unknown,limit=4000)=>{ if(typeof v!=='string'||v.length>limit) throw new Error('INVALID_PRINT_TEXT'); units+=v.length; if(units>PRINT_LAYOUT_LIMITS.textUnits) throw new Error('PRINT_DOCUMENT_TOO_LARGE') }
  const list=(v:readonly string[]|undefined,max:number,limit=4000)=>{if(v===undefined)return; if(!Array.isArray(v)||v.length>max)throw new Error('INVALID_PRINT_LIST');for(const x of v)text(x,limit)}
  const key=(x:unknown)=>{if(x!==undefined&&(typeof x!=='string'||!/^[a-z][a-z0-9-]{0,39}$/.test(x)))throw new Error('INVALID_PRINT_KEY')}
  const uniqueKeys=(items:readonly {key?:string}[])=>{const seen=new Set<string>();for(const x of items){key(x.key);if(x.key!==undefined){if(seen.has(x.key))throw new Error('DUPLICATE_PRINT_KEY');seen.add(x.key)}}}
  const fields=(v:readonly PrintField[],max:number)=>{if(!Array.isArray(v)||v.length>max)throw new Error('INVALID_PRINT_FIELDS');uniqueKeys(v);for(const f of v){text(f.label,180);text(f.value);if(f.direction!==undefined&&!['auto','ltr','rtl'].includes(f.direction))throw new Error('INVALID_PRINT_DIRECTION')}}
  const group=(g:PrintFieldGroup|undefined)=>{if(g){text(g.title,180);fields(g.fields,20)}}
  text(doc.title,240);text(doc.branding.name,240);list(doc.branding.lines,10,500)
  const logo=doc.branding.logoDataUrl
  if(logo!==undefined && (typeof logo!=='string'||logo.length>PRINT_LAYOUT_LIMITS.logoChars||!/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(logo)))throw new Error('INVALID_PRINT_LOGO')
  group(doc.party);group(doc.metadata);group(doc.summary);if(doc.subtitle!==undefined)text(doc.subtitle,1000)
  list(doc.notes,30);list(doc.signatures,4,150);list(doc.footer,15,1000)
  if(!Array.isArray(doc.tables)||doc.tables.length>PRINT_LAYOUT_LIMITS.tables)throw new Error('INVALID_PRINT_TABLES')
  uniqueKeys(doc.tables)
  for(const t of doc.tables){
    text(t.title,200);text(t.emptyText,200)
    if(!Array.isArray(t.columns)||t.columns.length<1||t.columns.length>20||!Array.isArray(t.rows))throw new Error('INVALID_PRINT_COLUMNS')
    uniqueKeys(t.columns)
    for(const c of t.columns){text(c.title,160);if(!Number.isFinite(c.weight)||c.weight<.1||c.weight>1000||c.align!==undefined&&!['start','center','end'].includes(c.align)||c.direction!==undefined&&!['auto','ltr','rtl'].includes(c.direction))throw new Error('INVALID_PRINT_COLUMN')}
    rows+=t.rows.length;cells+=t.rows.length*t.columns.length
    if(rows>PRINT_LAYOUT_LIMITS.rows||cells>PRINT_LAYOUT_LIMITS.cells)throw new Error('PRINT_DOCUMENT_TOO_LARGE')
    for(const row of t.rows){if(!Array.isArray(row)||row.length!==t.columns.length)throw new Error('INVALID_PRINT_ROW');for(const cell of row)text(cell)}
    if(t.subtotal!==undefined)fields(t.subtotal,20)
  }
}
/** Only literal text is allowed inside HTML; strip invisible bidi overrides and control characters. */
export function escapePrintText(v: string): string { return v.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!)) }
export function printText(v:string, direction:'auto'|'ltr'|'rtl'='auto'):string { const dir=direction==='rtl'?'rtl':direction==='ltr'?'ltr':'auto';return `<bdi dir="${dir}">${escapePrintText(v)}</bdi>` }
