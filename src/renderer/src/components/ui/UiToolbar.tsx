// src/renderer/src/components/ui/UiToolbar.tsx
import type { ComponentPropsWithoutRef, ReactNode } from 'react'
export function UiToolbar({children,actions,className='',...props}:ComponentPropsWithoutRef<'div'> & {actions?:ReactNode}):React.JSX.Element{
  return <div {...props} className={`flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-app-md border border-line bg-surface p-2 ${className}`}><div className="flex min-w-0 flex-1 flex-wrap items-end gap-2">{children}</div>{actions&&<div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}</div>
}
