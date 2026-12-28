import { DEFAULT_PRINT_FONT_STACK, studioPageSize, type StudioLayout } from '../../../shared/contracts/design-studio/design-document'
import { STUDIO_CONTENT_CSS } from '../../../shared/contracts/design-studio/design-presentation'
import type { PrintSettings } from '../../../shared/contracts/printing/printing-template'

/** Chromium paginates the variable-length sections. Fixed canvases reserve their height;
 * tables remain in normal flow, with independent row breaks and optional repeating heads. */
export function studioPageCss(layout:StudioLayout,settings:PrintSettings):string {
  const {width,height}=studioPageSize(settings),m=layout.margins
  const pageLabel=settings.locale==='fa'?'صفحه':settings.locale==='ps'?'مخ':'Page'
  const number=settings.pageNumbers?`@bottom-center{content:"${pageLabel} " counter(page) " / " counter(pages);font:8pt ${DEFAULT_PRINT_FONT_STACK};color:#475569}`:''
  return `@page{size:${width}mm ${height}mm;margin:${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;${number}}
html,body{margin:0;padding:0;background:white;color:#253442;font:10pt/1.45 ${DEFAULT_PRINT_FONT_STACK};color-scheme:light;print-color-adjust:exact;-webkit-print-color-adjust:exact}
body{display:flow-root;overflow-wrap:anywhere}
${STUDIO_CONTENT_CSS}`
}
