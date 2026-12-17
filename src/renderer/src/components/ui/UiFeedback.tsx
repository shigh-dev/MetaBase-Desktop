// src/renderer/src/components/ui/UiFeedback.tsx
import type { ReactNode } from 'react'
import { AlertCircle, CheckCircle2, Info, LoaderCircle } from 'lucide-react'
import { UiButton } from './UiButton'
type Kind='loading'|'empty'|'error'|'success'|'info'
const styles:Record<Kind,string>={loading:'text-content-secondary',empty:'text-content-secondary',error:'text-danger',success:'text-success',info:'text-info'}
export function UiFeedback({kind,children,action,onAction,className=''}:{kind:Kind;children:ReactNode;action?:string;onAction?:()=>void;className?:string}):React.JSX.Element{
  const Icon=kind==='loading'?LoaderCircle:kind==='error'?AlertCircle:kind==='success'?CheckCircle2:Info
  return <div role={kind==='error'?'alert':'status'} className={`flex min-w-0 flex-wrap items-center gap-2 rounded-app-md border border-line bg-surface px-3 py-2 text-sm ${styles[kind]} ${className}`}><Icon size={17} aria-hidden="true" className={`shrink-0 ${kind==='loading'?'animate-spin motion-reduce:animate-none':''}`}/><div className="min-w-0 flex-1 break-words">{children}</div>{action&&onAction&&<UiButton compact onClick={onAction}>{action}</UiButton>}</div>
}
