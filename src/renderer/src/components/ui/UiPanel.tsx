// src/renderer/src/components/ui/UiPanel.tsx
import type { ComponentPropsWithoutRef,ReactNode } from 'react'
export function UiPanel({className='',...props}:ComponentPropsWithoutRef<'section'>):React.JSX.Element{
  return <section {...props} className={`mb-panel p-3 sm:p-4 ${className}`}/>
}
export function UiPanelHeader({title,actions,description}:{title:ReactNode;actions?:ReactNode;description?:ReactNode}):React.JSX.Element{
  return <header className="mb-2.5 flex min-w-0 flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h2 className="break-words text-sm font-semibold text-content">{title}</h2>{description&&<div className="mt-1 text-xs text-content-muted">{description}</div>}</div>{actions&&<div className="flex flex-wrap items-center gap-2">{actions}</div>}</header>
}
