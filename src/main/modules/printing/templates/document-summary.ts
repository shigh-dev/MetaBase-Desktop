import { visiblePrintSummary, type PrintDocument } from '../../../../shared/contracts/printing/printing-document'
import { printText } from '../printing.layout'
import { renderFieldGroup } from './business-header'
export function renderDocumentSummary(doc: PrintDocument): string {
  const summary=visiblePrintSummary(doc)
  return `${summary?.fields.length?`<div class="document-summary">${renderFieldGroup(summary)}</div>`:''}${doc.notes?.some(n=>n.trim())?`<section class="notes">${doc.notes.filter(n=>n.trim()).map(n=>`<p>${printText(n)}</p>`).join('')}</section>`:''}`
}
