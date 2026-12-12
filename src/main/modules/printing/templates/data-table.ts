import type { PrintTable } from '../../../../shared/contracts/printing/printing-document'
import { printText } from '../printing.layout'
import { renderFieldGroup } from './business-header'
export function renderDataTable(table: PrintTable): string {
  const cols=table.columns, total=cols.reduce((n,c)=>n+c.weight,0)
  const rows=table.rows.map(row=>`<tr>${row.map((value,i)=>`<td class="align-${cols[i].align??'start'}">${printText(value,cols[i].direction)}</td>`).join('')}</tr>`).join('')
  return `<table class="doc-table"><colgroup>${cols.map(c=>`<col style="width:${(100*c.weight/total).toFixed(6)}%">`).join('')}</colgroup><thead><tr><th colspan="${cols.length}" class="section-title">${printText(table.title)}</th></tr><tr>${cols.map(c=>`<th scope="col" class="align-${c.align??'start'}">${printText(c.title,c.direction)}</th>`).join('')}</tr></thead><tbody>${rows||`<tr><td class="empty" colspan="${cols.length}">${printText(table.emptyText)}</td></tr>`}</tbody></table>${table.subtotal?.length?`<div class="subtotal">${renderFieldGroup({title:table.title,fields:table.subtotal},'subtotal')}</div>`:''}`
}
