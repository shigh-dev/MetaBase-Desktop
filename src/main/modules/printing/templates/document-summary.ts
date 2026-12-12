import type { PrintDocument } from '../../../../shared/contracts/printing/printing-document'
import { printText } from '../printing.layout'
import { renderFieldGroup } from './business-header'
export function renderDocumentSummary(doc: PrintDocument): string {
  return `${doc.summary?.fields.length?`<div class="document-summary">${renderFieldGroup(doc.summary)}</div>`:''}${doc.notes?.some(n=>n.trim())?`<section class="notes">${doc.notes.filter(n=>n.trim()).map(n=>`<p>${printText(n)}</p>`).join('')}</section>`:''}`
}
