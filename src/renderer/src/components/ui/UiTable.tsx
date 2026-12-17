// src/renderer/src/components/ui/UiTable.tsx
import type { ComponentPropsWithoutRef, ReactNode } from 'react'
export function UiTable({density='normal',className='',label,children,...props}:ComponentPropsWithoutRef<'table'> & {density?:'normal'|'compact';label?:string}):React.JSX.Element{
  return <div className="mb-table-scroll" role={label?'region':undefined} aria-label={label} tabIndex={label?0:undefined}><table {...props} aria-label={label??props['aria-label']} data-density={density} className={`mb-table ${className}`}>{children}</table></div>
}
export function UiTableHead({className='',...props}:ComponentPropsWithoutRef<'thead'>){return <thead {...props} className={`sticky top-0 z-10 ${className}`}/>}
export function UiTh({align,className='',...props}:ComponentPropsWithoutRef<'th'> & {align?:'start'|'end'}){return <th {...props} scope={props.scope??'col'} data-align={align} className={className}/>}
export function UiTd({align,className='',...props}:ComponentPropsWithoutRef<'td'> & {align?:'start'|'end'}){return <td {...props} data-align={align} className={className}/>}
export function UiTableEmpty({columns,children}:{columns:number;children:ReactNode}){return <tr><UiTd colSpan={Math.max(1,columns)} className="!py-6 !text-center text-content-muted">{children}</UiTd></tr>}
