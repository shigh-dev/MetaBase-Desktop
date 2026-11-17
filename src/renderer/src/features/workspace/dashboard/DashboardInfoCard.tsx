
 // src/renderer/src/features/workspace/dashboard/DashboardInfoCard.tsx

 import type { ReactNode } from 'react'
 import type { LucideIcon } from 'lucide-react'

 export interface DashboardInfoCardProps {
   icon: LucideIcon
   title: string
   value: string
   description: string
   children?: ReactNode
 }

 export default function DashboardInfoCard({
   icon: Icon,
   title,
   value,
   description,
   children
 }: DashboardInfoCardProps): React.JSX.Element {
   return (
     <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
       <div className="flex items-start justify-between gap-4">
         <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
           <Icon
             size={21}
             strokeWidth={1.8}
             aria-hidden="true"
           />
         </div>

         {children}
       </div>

       <div className="mt-5">
         <h2 className="text-xs font-medium text-content-secondary">
           {title}
         </h2>

         <p className="mt-2 break-words text-base font-semibold text-content">
           {value}
         </p>

         <p className="mt-2 text-xs leading-6 text-content-muted">
           {description}
         </p>
       </div>
     </section>
   )
 }
