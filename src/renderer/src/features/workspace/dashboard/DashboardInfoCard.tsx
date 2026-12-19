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
  readonly detailsLabel?: string
  readonly children?: ReactNode
  readonly compact?: boolean
}

export default function DashboardInfoCard({ icon: Icon, title, value, description, detailsLabel = title, children, compact = false }: DashboardInfoCardProps): React.JSX.Element {
  return (
    <UiPanel className="relative flex h-full min-w-0 flex-col !p-3">
      <div className="flex min-w-0 items-center gap-2 pe-7">
        <span className={`grid shrink-0 place-items-center rounded-app-md bg-brand-soft text-brand ${compact ? 'size-8' : 'size-9'}`}><Icon size={compact ? 16 : 19} aria-hidden="true" /></span>
        <h3 className="min-w-0 flex-1 break-words text-xs font-medium leading-4 text-content-secondary">{title}</h3>
      </div>
      <div className={`mt-2 min-w-0 break-words font-semibold leading-tight tracking-tight text-content tabular-nums ${compact ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'}`}>{value}</div>
      {children && <div className="mt-2 min-w-0">{children}</div>}
      <details className="group">
        <summary aria-label={detailsLabel} title={detailsLabel} className="absolute end-3 top-3 grid size-7 cursor-pointer list-none place-items-center rounded-app-sm text-content-muted hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
          <Info size={15} aria-hidden="true" />
        </summary>
        <p className="mt-2 hidden rounded-app-md bg-surface-secondary p-2.5 text-xs leading-5 text-content-secondary group-open:block">{description}</p>
      </details>
    </UiPanel>
  )
}
