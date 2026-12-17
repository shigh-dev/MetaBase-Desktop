// src/renderer/src/components/ui/UiField.tsx
import { useId } from 'react'
import type { ComponentPropsWithoutRef, ReactNode, ReactElement } from 'react'
export const fieldClass='min-h-9 w-full min-w-0 rounded-app-md border border-line bg-field px-3 py-2 text-sm text-content placeholder:text-content-muted focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60'
export function UiField({label,hint,error,children,id}:{
  label:ReactNode;hint?:ReactNode;error?:ReactNode;id?:string;children:(attributes:{id:string;'aria-invalid'?:true;'aria-describedby'?:string})=>ReactElement
}):React.JSX.Element{
  const generated=useId(), controlId=id??generated, describedBy=[hint?controlId+'-hint':null,error?controlId+'-error':null].filter(Boolean).join(' ')||undefined
  return <div className="min-w-0 space-y-1.5"><label htmlFor={controlId} className="block text-sm font-medium text-content-secondary">{label}</label>{children({id:controlId,'aria-invalid':error?true:undefined,'aria-describedby':describedBy})}{hint&&<p id={controlId+'-hint'} className="text-xs text-content-muted">{hint}</p>}{error&&<p id={controlId+'-error'} role="alert" className="text-xs text-danger">{error}</p>}</div>
}
export function UiInput({className='',...props}:ComponentPropsWithoutRef<'input'>){return <input {...props} className={`${fieldClass} ${className}`}/>}
export function UiSelect({className='',...props}:ComponentPropsWithoutRef<'select'>){return <select {...props} className={`${fieldClass} ${className}`}/>}
export function UiTextarea({className='',...props}:ComponentPropsWithoutRef<'textarea'>){return <textarea {...props} className={`${fieldClass} resize-y ${className}`}/>}
