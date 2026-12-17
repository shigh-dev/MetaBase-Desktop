// src/renderer/src/components/ui/UiMenu.tsx
import type { ReactNode } from 'react'
import { useRef } from 'react'
import { MoreHorizontal } from 'lucide-react'
// Native disclosure: menu content retains ordinary buttons/links and natural Tab order.
export function UiMenu({label,children}:{label:string;children:ReactNode}):React.JSX.Element{
  const ref=useRef<HTMLDetailsElement>(null)
  return <details ref={ref} className="relative inline-block" onKeyDown={e=>{if(e.key==='Escape'&&ref.current?.open){e.preventDefault();ref.current.open=false;ref.current.querySelector('summary')?.focus()}}} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false}}>
    <summary className="flex size-9 cursor-pointer list-none items-center justify-center rounded-app-md border border-line bg-surface text-content-secondary hover:bg-surface-hover [&::-webkit-details-marker]:hidden" aria-label={label} title={label}><MoreHorizontal size={18} aria-hidden="true"/></summary>
    <div className="absolute end-0 z-30 mt-1 min-w-40 space-y-1 rounded-app-md border border-line bg-surface p-1.5 shadow-app-md">{children}</div>
  </details>
}
