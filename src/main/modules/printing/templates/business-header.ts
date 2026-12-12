import type { PrintDocument, PrintFieldGroup } from '../../../../shared/contracts/printing/printing-document'
import { escapePrintText, printText } from '../printing.layout'
export function renderFieldGroup(group: PrintFieldGroup, className: 'party'|'metadata'|'summary'|'subtotal' = 'summary'): string {
  if (!group.fields.length) return ''
  return `<section class="field-group ${className}"><h2>${printText(group.title)}</h2><dl>${group.fields.map(f=>`<div class="field"><dt>${printText(f.label)}</dt><dd>${printText(f.value,f.direction)}</dd></div>`).join('')}</dl></section>`
}
export function renderBusinessHeader(doc: PrintDocument): string {
  const brand=doc.branding
  return `<header class="business-header">${doc.party?renderFieldGroup(doc.party,'party'):''}<section class="brand">${brand.logoDataUrl?`<img src="${escapePrintText(brand.logoDataUrl)}" alt="">`:''}<h2>${printText(brand.name)}</h2>${brand.lines.filter(s=>s.trim()).map(s=>`<p>${printText(s)}</p>`).join('')}</section>${doc.metadata?renderFieldGroup(doc.metadata,'metadata'):''}</header>`
}
