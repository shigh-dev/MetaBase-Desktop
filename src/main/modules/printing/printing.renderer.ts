import type { PrintDocument } from '../../../shared/contracts/printing/printing-document'
import type { PrintSettings } from '../../../shared/contracts/printing/printing-template'
import { escapePrintText, printText, resolvePrintLayout, validatePrintDocument, PRINT_LAYOUT_LIMITS } from './printing.layout'
import { getPrintTemplate } from './printing.templates'
import type { StudioProject } from "../../../shared/contracts/design-studio/design-document"
import { renderStudioDocument } from "../design-studio/design-studio.render"
import { basePrintStyles } from './templates/base.styles'
import { renderBusinessHeader } from './templates/business-header'
import { renderDataTable } from './templates/data-table'
import { renderDocumentSummary } from './templates/document-summary'
import { renderDocumentFooter } from './templates/document-footer'
/** Main-process only. Provider data must be authorized before calling this pure renderer. */
export function renderPrintDocument(doc: PrintDocument, settings: PrintSettings, templateId?: string, project?:StudioProject): string {
  if(project)return renderStudioDocument(doc,project,settings)
  validatePrintDocument(doc)
  const layout=resolvePrintLayout(settings,getPrintTemplate(templateId))
  const html=`<!doctype html><html lang="${settings.locale}" dir="${settings.direction}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapePrintText(doc.title)}</title><style>${basePrintStyles(layout,settings)}</style></head><body>${renderBusinessHeader(doc)}<h1>${printText(doc.title)}</h1>${doc.subtitle?.trim()?`<p class="subtitle">${printText(doc.subtitle)}</p>`:''}<main>${doc.tables.map(renderDataTable).join('')}${renderDocumentSummary(doc)}</main>${renderDocumentFooter(doc)}</body></html>`
  if(new TextEncoder().encode(html).byteLength>PRINT_LAYOUT_LIMITS.htmlBytes)throw new Error('PRINT_DOCUMENT_TOO_LARGE')
  return html
}
