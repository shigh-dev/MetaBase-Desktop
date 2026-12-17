// src/renderer/src/components/ui/UiDialog.tsx
import { useEffect,useRef,useId } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { UiIconButton } from './UiButton'
export function UiDialog({open,title,closeLabel,onCancel,children,footer}:{
  open:boolean;title:ReactNode;closeLabel:string;onCancel:()=>void;children:ReactNode;footer?:ReactNode
}):React.JSX.Element{
  const ref=useRef<HTMLDialogElement>(null), id=useId()
  useEffect(()=>{const d=ref.current;if(!d)return;if(open&&!d.open)d.showModal();if(!open&&d.open)d.close();return()=>{if(d.open)d.close()}},[open])
  return <dialog ref={ref} aria-labelledby={id} onCancel={e=>{e.preventDefault();onCancel()}} className="m-auto max-h-[90dvh] w-[min(92vw,32rem)] overflow-auto rounded-app-xl border border-line bg-surface p-0 text-content shadow-app-md backdrop:bg-black/50">
    <header className="flex items-center justify-between gap-3 border-b border-line p-4"><h2 id={id} className="min-w-0 break-words font-semibold">{title}</h2><UiIconButton label={closeLabel} variant="ghost" icon={<X size={17}/>} onClick={onCancel}/></header>
    <div className="p-4">{children}</div>{footer&&<footer className="flex flex-wrap justify-end gap-2 border-t border-line p-4">{footer}</footer>}
  </dialog>
}
