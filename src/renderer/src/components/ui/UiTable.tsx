import type { ComponentPropsWithoutRef, ReactNode } from 'react'

type Alignment = 'start' | 'center' | 'end'
export function UiTable({ density='normal', className='', label, children, bounded=false, ...props }: ComponentPropsWithoutRef<'table'> & { density?:'normal'|'compact'; label?:string; bounded?:boolean }): React.JSX.Element {
  const name = label ?? props['aria-label']
  return <div className="mb-pro-table-scroll" data-scroll={bounded?'limited':undefined} role={name?'region':undefined} aria-label={name} tabIndex={name?0:undefined}>
    <table {...props} aria-label={name} data-density={density} className={`mb-table mb-pro-table ${className}`}>{children}</table>
  </div>
}
export function UiTableHead({className='',...props}:ComponentPropsWithoutRef<'thead'>){return <thead {...props} className={className}/>}
export function UiTh({align,className='',...props}:Omit<ComponentPropsWithoutRef<'th'>,'align'> & {align?:Alignment}){return <th {...props} scope={props.scope??'col'} data-align={align} className={className}/>}
export function UiTd({align,numeric=false,className='',...props}:Omit<ComponentPropsWithoutRef<'td'>,'align'> & {align?:Alignment;numeric?:boolean}){return <td {...props} data-align={align} data-numeric={numeric?'true':undefined} className={className}/>}
export function UiTableEmpty({columns,children}:{columns:number;children:ReactNode}){return <tr><UiTd colSpan={Math.max(1,columns)} className="!py-4 !text-center text-content-muted">{children}</UiTd></tr>}
export function UiCellText({value}:{value:string|null|undefined}){const text=value||'—';return <span className="mb-pro-text" title={text} tabIndex={text.length>24?0:undefined}>{text}</span>}
