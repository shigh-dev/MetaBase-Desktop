// Small, dependency-free OOXML writer for the history report. Store-only ZIP;
// all text is inlineStr (never formulas), amounts retain exact decimal digits.
import type { PaymentHistoryQuery,PaymentHistoryReport } from '../../../../../shared/contracts/payments/payment-history'
import { historyMoney } from './paymentHistoryPresentation'
type Cell=string|{number:string}
type Sheet={name:string;rows:readonly (readonly Cell[])[];widths:readonly number[];filter?:boolean}
const encoder=new TextEncoder()
const xmlHeader='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const pack='http://schemas.openxmlformats.org/package/2006/relationships'
function xml(value:string):string{
 return Array.from(value).filter(c=>{const n=c.codePointAt(0)??0;return n===9||n===10||n===13||n>=32&&n<=0xd7ff||n>=0xe000&&n<=0xfffd||n>=0x10000&&n<=0x10ffff}).join('').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]??c))
}
function column(index:number):string{let result='',n=index+1;while(n>0){n--;result=String.fromCharCode(65+n%26)+result;n=Math.floor(n/26)}return result}
export function historyExcelNumber(minor:string,scale:number):Cell{
 const value=historyMoney(minor,scale,false)
 // Excel numbers have up to 15 significant digits. Store larger values as text
 // instead of silently rounding them; the literal decimal is always preserved.
 const significant=value.replace(/[-.]/g,'').replace(/^0+/,'').length
 return value!=='—'&&significant<=15?{number:value}:value
}
function sheetXml(sheet:Sheet):string{
 const last=column(Math.max(0,sheet.widths.length-1)),rowCount=Math.max(1,sheet.rows.length)
 const rows=sheet.rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((cell,j)=>{
  const ref=column(j)+(i+1),style=i===0?' s="1"':''
  return typeof cell==='string'?'<c r="'+ref+'"'+style+' t="inlineStr"><is><t xml:space="preserve">'+xml(cell)+'</t></is></c>':'<c r="'+ref+'"'+style+'><v>'+xml(cell.number)+'</v></c>'
 }).join('')+'</row>').join('')
 return xmlHeader+'<worksheet xmlns="'+ns+'"><dimension ref="A1:'+last+rowCount+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="16"/><cols>'+sheet.widths.map((width,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+width+'" customWidth="1"/>').join('')+'</cols><sheetData>'+rows+'</sheetData>'+(sheet.filter?'<autoFilter ref="A1:'+last+rowCount+'"/>':'')+'</worksheet>'
}
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0})
function crc32(bytes:Uint8Array):number{let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0}
function join(parts:readonly Uint8Array[]){const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;for(const p of parts){out.set(p,offset);offset+=p.length}return out}
function zipStore(files:readonly {name:string;data:string}[]){
 const locals:Uint8Array[]=[],centrals:Uint8Array[]=[]
 let offset=0
 for(const file of files){
  const name=encoder.encode(file.name),data=encoder.encode(file.data),crc=crc32(data)
  const l=new Uint8Array(30+name.length),lv=new DataView(l.buffer)
  lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x0800,true);lv.setUint16(12,33,true);lv.setUint32(14,crc,true);lv.setUint32(18,data.length,true);lv.setUint32(22,data.length,true);lv.setUint16(26,name.length,true);l.set(name,30)
  const c=new Uint8Array(46+name.length),cv=new DataView(c.buffer)
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x0800,true);cv.setUint16(14,33,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);c.set(name,46)
  locals.push(l,data);centrals.push(c);offset+=l.length+data.length
 }
 const central=join(centrals),end=new Uint8Array(22),ev=new DataView(end.buffer)
 ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,central.length,true);ev.setUint32(16,offset,true)
 return join([...locals,central,end])
}
export function buildHistoryWorkbook(sheets:readonly Sheet[]){
 const files=[
 {name:'[Content_Types].xml',data:xmlHeader+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>'},
 {name:'_rels/.rels',data:xmlHeader+'<Relationships xmlns="'+pack+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'},
 {name:'xl/workbook.xml',data:xmlHeader+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+sheets.map((s,i)=>'<sheet name="'+xml(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>'},
 {name:'xl/_rels/workbook.xml.rels',data:xmlHeader+'<Relationships xmlns="'+pack+'">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId'+(sheets.length+1)+'" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>'},
 {name:'xl/styles.xml',data:xmlHeader+'<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF254A63"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'},
 ...sheets.map((s,i)=>({name:'xl/worksheets/sheet'+(i+1)+'.xml',data:sheetXml(s)}))
 ]
 return zipStore(files)
}
export function paymentHistoryWorkbook(report:PaymentHistoryReport,q:PaymentHistoryQuery,t:(key:string)=>string){
 const k=(key:string)=>t('globalHistory.'+key),headers=['dateUtc','party','account','document','type','received','paid','currency','status'].map(k)
 const rows:Cell[][]=[headers,...report.items.map(r=>[r.date,r.partyName,k('accountTypes.'+r.accountType),r.invoiceCode??r.receiptNumber??'',k('kinds.'+r.kind),r.direction==='RECEIPT'?historyExcelNumber(r.amountMinor,r.minorUnits):'',r.direction==='DISBURSEMENT'?historyExcelNumber(r.amountMinor,r.minorUnits):'',r.currencyCode,r.reversed?k('corrected'):k('posted')])]
 const summary:Cell[][]=[['currency','received','paid','net','records'].map(k),...report.totals.map(r=>[r.currencyCode,historyExcelNumber(r.receivedMinor,r.minorUnits),historyExcelNumber(r.paidMinor,r.minorUnits),historyExcelNumber(r.netMinor,r.minorUnits),{number:String(r.count)}]),[],[k('entity'),report.entityName],[k('branch'),report.branchName],[k('generatedAt'),report.generatedAt],[k('records'),{number:String(report.total)}],[k('excludedLabel'),{number:String(report.excludedCount)}],[k('fromUtc'),q.fromUtc??k('all')],[k('toUtcExclusive'),q.toUtcExclusive??k('all')],[k('party'),report.partyName??k('allParties')],[k('direction'),k('directions.'+q.direction)],[k('type'),q.kind==='ALL'?k('all'):k('kinds.'+q.kind)],[k('currency'),q.currencyCode??k('allCurrencies')],[k('search'),q.search||k('all')],[k('sort'),k('sorts.'+q.sort)],[k('excelPrecisionNote')]]
 return buildHistoryWorkbook([{name:'History',rows,widths:[28,28,20,24,20,21,21,12,18],filter:true},{name:'Totals',rows:summary,widths:[35,33,24,24,18]}])
}
export function downloadHistoryWorkbook(bytes:Uint8Array){
 const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))
 const a=document.createElement('a');a.href=url;a.download='MetaBase-Payment-History-'+new Date().toISOString().slice(0,10)+'.xlsx';a.style.display='none';document.body.appendChild(a)
 try{a.click()}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
}
