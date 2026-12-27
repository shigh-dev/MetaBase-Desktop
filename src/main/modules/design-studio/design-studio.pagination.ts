import { studioPageSize, type StudioLayout } from '../../../shared/contracts/design-studio/design-document'
import type { PrintSettings } from '../../../shared/contracts/printing/printing-template'

/** Chromium paginates the variable-length sections. Fixed canvases reserve their height;
 * tables remain in normal flow, with independent row breaks and optional repeating heads. */
export function studioPageCss(layout:StudioLayout,settings:PrintSettings):string {
  const {width,height}=studioPageSize(settings),m=layout.margins
  const pageLabel=settings.locale==='fa'?'صفحه':settings.locale==='ps'?'مخ':'Page'
  const number=settings.pageNumbers?`@bottom-center{content:"${pageLabel} " counter(page) " / " counter(pages);font:8pt Tahoma,Arial,sans-serif;color:#475569}`:''
  return `@page{size:${width}mm ${height}mm;margin:${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;${number}}
*{box-sizing:border-box}html,body{margin:0;padding:0;background:white;color:#253442;font:10pt/1.45 Tahoma,Arial,sans-serif;color-scheme:light;print-color-adjust:exact;-webkit-print-color-adjust:exact}
body{overflow-wrap:anywhere}.studio-content{position:relative;z-index:1}p,h1,h2,dl,dd{margin:0}bdi{unicode-bidi:isolate;white-space:pre-wrap;overflow-wrap:anywhere}
.studio-band{position:relative;width:100%;break-inside:avoid;page-break-inside:avoid}.studio-canvas-node{position:absolute;display:flex;flex-direction:column;justify-content:center;overflow:hidden}
.studio-flow{width:100%;overflow-wrap:anywhere}.studio-field{display:flex;justify-content:space-between;gap:2mm;padding:.6mm 0;break-inside:avoid}.studio-group-title{font-weight:bold;margin-bottom:1mm;break-after:avoid}
.studio-table{width:100%;border-collapse:collapse;table-layout:fixed;overflow-wrap:anywhere;margin-top:1mm;break-inside:auto}.studio-table th,.studio-table td{vertical-align:top;overflow-wrap:anywhere;white-space:normal}.studio-table tr{break-inside:avoid;page-break-inside:avoid}.studio-table thead{display:table-header-group}.studio-table.no-repeat thead{display:table-row-group}.studio-table tbody{display:table-row-group}
.studio-table.stripes tbody tr:nth-child(even){background:rgba(236,242,247,.65)}.studio-table th{font-weight:bold}.studio-table-title{font-weight:bold;break-after:avoid}
.studio-image{display:block;width:100%;height:100%}.studio-watermark{pointer-events:none;z-index:0;display:flex;align-items:center;justify-content:center;overflow:hidden}.studio-watermark img{width:100%;height:100%;object-fit:contain}
.studio-code{display:block;width:100%;height:100%;object-fit:contain}.studio-required{break-before:auto;margin-top:3mm}.studio-signatures{display:flex;gap:4mm;justify-content:space-around;break-inside:avoid}.studio-signatures span{flex:1;text-align:center;border-bottom:.2mm solid #94a3b8;padding-bottom:5mm}.studio-required h1{font-size:14pt}
${settings.monochrome?'img,svg{filter:grayscale(1)}':''}`
}
