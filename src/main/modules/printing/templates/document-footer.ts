import type { PrintDocument } from '../../../../shared/contracts/printing/printing-document'
import { printText } from '../printing.layout'
export function renderDocumentFooter(doc: PrintDocument): string {
  const signatures=doc.signatures?.filter(s=>s.trim())??[], footer=doc.footer?.filter(s=>s.trim())??[]
  if(!signatures.length&&!footer.length)return ''
  return `<footer class="report-footer">${signatures.length?`<div class="signatures">${signatures.map(s=>`<div class="signature">${printText(s)}</div>`).join('')}</div>`:''}${footer.length?`<div class="footer-lines">${footer.map(s=>`<p>${printText(s)}</p>`).join('')}</div>`:''}</footer>`
}
