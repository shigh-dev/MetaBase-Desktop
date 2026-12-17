// src/renderer/src/components/ui/UiTabs.tsx
import {useRef} from 'react'
import type { ReactNode } from 'react'
export interface UiTab { id:string; label:ReactNode; disabled?:boolean; panelId:string }
export function UiTabs({tabs,value,onChange,label,idPrefix}:{tabs:readonly UiTab[];value:string;onChange:(id:string)=>void;label:string;idPrefix:string}):React.JSX.Element{
  const ref=useRef<HTMLDivElement>(null)
  const enabled=tabs.filter(tab=>!tab.disabled)
  return <div ref={ref} role="tablist" aria-label={label} className="flex min-w-0 flex-wrap gap-1 rounded-app-md border border-line bg-surface-secondary p-1" onKeyDown={event=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)||enabled.length===0)return
    event.preventDefault();const index=enabled.findIndex(tab=>tab.id===value);const rtl=getComputedStyle(event.currentTarget).direction==='rtl';const step=(event.key==='ArrowRight'?1:-1)*(rtl?-1:1)
    const next=event.key==='Home'?enabled[0]:event.key==='End'?enabled[enabled.length-1]:enabled[(Math.max(0,index)+step+enabled.length)%enabled.length]
    if(next){onChange(next.id);ref.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]').forEach(btn=>{if(btn.id===idPrefix+'-'+next.id)btn.focus()})}
  }}>{tabs.map(tab=><button key={tab.id} id={idPrefix+'-'+tab.id} type="button" role="tab" aria-selected={value===tab.id} aria-controls={tab.panelId} tabIndex={value===tab.id?0:-1} disabled={tab.disabled} onClick={()=>onChange(tab.id)} className={`min-h-8 rounded-app-sm px-3 text-sm font-medium ${value===tab.id?'bg-surface text-brand shadow-app-sm':'text-content-secondary hover:bg-surface-hover'} disabled:opacity-50`}>{tab.label}</button>)}</div>
}
