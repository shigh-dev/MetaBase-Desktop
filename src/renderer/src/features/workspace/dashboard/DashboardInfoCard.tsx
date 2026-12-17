// src/renderer/src/features/workspace/dashboard/DashboardInfoCard.tsx
import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Info } from 'lucide-react'
import { UiPanel } from '@renderer/components/ui/UiPanel'
export interface DashboardInfoCardProps {
  readonly icon: LucideIcon
  readonly title: string
  readonly value: ReactNode
  readonly description: string
  readonly children?: ReactNode
  readonly compact?: boolean
}
export default function DashboardInfoCard({icon:Icon,title,value,description,children,compact=false}:DashboardInfoCardProps):React.JSX.Element{
  return <UiPanel className="flex min-w-0 flex-col !p-3">
    <div className="flex min-w-0 items-start gap-2.5">
      <span className={`grid shrink-0 place-items-center rounded-app-md bg-brand-soft text-brand ${compact?'size-8':'size-10'}`}><Icon size={compact?17:20} aria-hidden="true"/></span>
      <div className="min-w-0 flex-1"><h3 className="text-xs font-medium leading-4 text-content-secondary">{title}</h3><div className={`mt-1 min-w-0 break-words font-semibold leading-tight tracking-tight text-content tabular-nums ${compact?'text-base':'text-lg sm:text-xl'}`}>{value}</div></div>
      <details className="relative shrink-0"><summary className="grid size-7 cursor-pointer list-none place-items-center rounded-app-sm text-content-muted hover:bg-surface-hover [&::-webkit-details-marker]:hidden" aria-label={title} title={description}><Info size={15} aria-hidden="true"/></summary><p className="absolute end-0 z-30 mt-1 w-52 max-w-[75vw] rounded-app-md border border-line bg-surface p-2.5 text-xs leading-5 text-content-secondary shadow-app-md">{description}</p></details>
    </div>
    {children&&<div className="mt-2 min-w-0">{children}</div>}
  </UiPanel>
}
