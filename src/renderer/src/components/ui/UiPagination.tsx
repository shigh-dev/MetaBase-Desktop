// src/renderer/src/components/ui/UiPagination.tsx
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { UiIconButton } from './UiButton'
export function UiPagination({label,previous,next,canPrevious,canNext,onPrevious,onNext,children,busy=false}:{label:string;previous:string;next:string;canPrevious:boolean;canNext:boolean;onPrevious:()=>void;onNext:()=>void;children:ReactNode;busy?:boolean}):React.JSX.Element{
  return <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-2.5 py-1.5 text-xs text-content-secondary"><div className="min-w-0 tabular-nums">{children}</div><div className="flex gap-1.5"><UiIconButton compact label={previous} disabled={busy||!canPrevious} icon={<ChevronLeft size={16} className="rtl:rotate-180"/>} onClick={onPrevious}/><UiIconButton compact label={next} disabled={busy||!canNext} icon={<ChevronRight size={16} className="rtl:rotate-180"/>} onClick={onNext}/></div></nav>
}
