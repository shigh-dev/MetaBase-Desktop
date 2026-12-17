// src/renderer/src/features/workspace/components/WorkspaceStatus.tsx

 // src/renderer/src/features/workspace/components/WorkspaceStatus.tsx

 import { AlertCircle, RefreshCw } from 'lucide-react'
 import { useTranslation } from 'react-i18next'
 import BrandLogo from '@renderer/components/BrandLogo'

 interface WorkspaceStatusProps {
   state: 'checking' | 'blocked'
   onRetry: () => void
 }

 export default function WorkspaceStatus({
   state,
   onRetry
 }: WorkspaceStatusProps): React.JSX.Element {
   const { t } = useTranslation('auth')

   const text = (key: string, fallback: string): string =>
     t(`workspace.${key}`, { defaultValue: fallback })

   if (state === 'checking') {
     return (
       <div
         className="flex min-h-dvh items-center justify-center bg-app font-app text-content"
         aria-hidden="true"
       >
         <div className="flex items-center gap-3">
           <BrandLogo size="md" decorative />

           <span className="text-xl font-bold tracking-tight">
             MetaBase
           </span>
         </div>
       </div>
     )
   }

   return (
     <main className="flex min-h-dvh items-center justify-center bg-app px-5 font-app text-content">
       <section className="mb-panel w-full max-w-sm rounded-app-xl border border-line bg-surface p-5 text-center shadow-app-md">
         <div className="mx-auto flex size-12 items-center justify-center rounded-app-lg bg-danger/10 text-danger">
           <AlertCircle
             size={26}
             aria-hidden="true"
           />
         </div>

         <h1 className="mt-5 text-lg font-bold">
           {text('blocked', 'Access restricted')}
         </h1>

         <p className="mt-3 text-xs leading-6 text-content-secondary">
           {text(
             'blockedDescription',
             'Your license or session could not be verified.'
           )}
         </p>

         <button
           type="button"
           onClick={onRetry}
           className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-app-md border border-line px-5 text-sm font-medium transition-colors hover:bg-surface-secondary"
         >
           <RefreshCw
             size={16}
             aria-hidden="true"
           />

           {text('retry', 'Check again')}
         </button>
       </section>
     </main>
   )
 }
