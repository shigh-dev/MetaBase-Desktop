// src/renderer/src/components/ui/UiStatusBadge.tsx
import type { ReactNode } from 'react'
type Tone='neutral'|'success'|'warning'|'danger'|'info'
const tones:Record<Tone,string>={neutral:'text-content-secondary',success:'text-success',warning:'text-warning',danger:'text-danger',info:'text-info'}
export function UiStatusBadge({tone='neutral',children,className=''}:{tone?:Tone;children:ReactNode;className?:string}):React.JSX.Element{
  return <span className={`inline-flex max-w-full items-center gap-1 rounded-md border border-current/25 bg-surface-secondary px-1.5 py-0.5 text-xs font-medium ${tones[tone]} ${className}`}><span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true"/><span className="min-w-0 whitespace-nowrap">{children}</span></span>
}
