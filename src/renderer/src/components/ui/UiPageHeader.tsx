// src/renderer/src/components/ui/UiPageHeader.tsx
import type { ReactNode } from 'react'
export function UiPageHeader({title,description,icon,actions,className=''}:{title:ReactNode;description?:ReactNode;icon?:ReactNode;actions?:ReactNode;className?:string}):React.JSX.Element{
  return <header className={`flex min-w-0 flex-wrap items-center justify-between gap-3 ${className}`}><div className="flex min-w-0 items-center gap-3">{icon&&<span className="grid size-10 shrink-0 place-items-center rounded-app-md bg-brand-soft text-brand" aria-hidden="true">{icon}</span>}<div className="min-w-0"><h1 className="break-words text-xl font-bold leading-tight tracking-tight text-content sm:text-2xl">{title}</h1>{description&&<div className="mt-1 text-xs text-content-muted">{description}</div>}</div></div>{actions&&<div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}</header>
}
