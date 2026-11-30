// src/renderer/src/features/workspace/dashboard/DashboardInfoCard.tsx

import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export interface DashboardInfoCardProps {
  readonly icon: LucideIcon
  readonly title: string
  readonly value: ReactNode
  readonly description: string
  readonly children?: ReactNode
}

export default function DashboardInfoCard({ icon: Icon, title, value, description, children }: DashboardInfoCardProps): React.JSX.Element {
  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-content-secondary">{title}</h3>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-secondary text-content-secondary">
          <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
        </span>
      </div>
      <div className="mt-4 min-w-0 break-words text-xl font-semibold tracking-tight text-content tabular-nums sm:text-2xl">{value}</div>
      <p className="mt-2 text-xs leading-5 text-content-muted">{description}</p>
      {children && <div className="mt-auto pt-3">{children}</div>}
    </section>
  )
}
