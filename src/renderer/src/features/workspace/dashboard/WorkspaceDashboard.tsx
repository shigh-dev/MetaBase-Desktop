
 // src/renderer/src/features/workspace/dashboard/WorkspaceDashboard.tsx

 import { useTranslation } from 'react-i18next'
 import {
   CheckCircle2,
   Clock3,
   KeyRound,
   LockKeyhole,
   LogOut,
   Monitor
 } from 'lucide-react'

 import BrandLogo from '@renderer/components/BrandLogo'
 import DashboardInfoCard from './DashboardInfoCard'

 type WorkspaceLanguage = 'fa' | 'ps' | 'en'

 interface WorkspaceDashboardProps {
   username: string
   language: WorkspaceLanguage
   licenseExpiresAt?: string
   sessionExpiresAt?: string
   busy: boolean
   onLock: () => void
   onLogout: () => void
 }

 function formatDate(
   value: string | undefined,
   language: WorkspaceLanguage
 ): string {
   if (!value) return '—'

   const date = new Date(value)

   if (!Number.isFinite(date.getTime())) {
     return '—'
   }

   const locale =
     language === 'ps'
       ? 'ps-AF'
       : language === 'fa'
         ? 'fa-AF'
         : 'en-US'

   try {
     return new Intl.DateTimeFormat(locale, {
       dateStyle: 'medium',
       timeStyle: 'short'
     }).format(date)
   } catch {
     return date.toISOString()
   }
 }

 export default function WorkspaceDashboard({
   username,
   language,
   licenseExpiresAt,
   sessionExpiresAt,
   busy,
   onLock,
   onLogout
 }: WorkspaceDashboardProps): React.JSX.Element {
   const { t } = useTranslation('auth')

   const text = (key: string, fallback: string): string =>
     t(`workspace.${key}`, { defaultValue: fallback })

   return (
     <>
       <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
         <div>
           <p className="text-xs font-medium text-content-muted">
             {text('overview', 'Overview')}
           </p>

           <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
             {text('welcome', 'Welcome')},{' '}
             <span className="break-all">
               {username}
             </span>
           </h1>

           <p className="mt-3 text-sm text-content-secondary">
             {text(
               'description',
               'Your secure business workspace.'
             )}
           </p>
         </div>

         <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-2 text-xs font-medium text-content-secondary">
           <CheckCircle2
             size={16}
             className="text-brand"
             aria-hidden="true"
           />

           {text('verified', 'Access verified')}
         </div>
       </div>

       <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
         <DashboardInfoCard
           icon={KeyRound}
           title={text('license', 'License')}
           value={text('active', 'Active')}
           description={`${text(
             'licenseExpires',
             'Valid until'
           )}: ${formatDate(
             licenseExpiresAt,
             language
           )}`}
         >
           <CheckCircle2
             size={17}
             className="text-brand"
             aria-hidden="true"
           />
         </DashboardInfoCard>

         <DashboardInfoCard
           icon={Clock3}
           title={text('session', 'Session')}
           value={text('authenticated', 'Authenticated')}
           description={`${text(
             'sessionExpires',
             'Session expires'
           )}: ${formatDate(
             sessionExpiresAt,
             language
           )}`}
         >
           <CheckCircle2
             size={17}
             className="text-brand"
             aria-hidden="true"
           />
         </DashboardInfoCard>

         <DashboardInfoCard
           icon={Monitor}
           title={text('device', 'Device')}
           value={text('linked', 'Verified device')}
           description={text(
             'deviceDescription',
             'Access is bound to this registered installation.'
           )}
         >
           <BrandLogo size="md" decorative />
         </DashboardInfoCard>
       </div>

       <section className="mt-6 rounded-2xl border border-line bg-surface p-5 sm:p-6">
         <div className="flex items-center gap-3">
           <div className="flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
             <LockKeyhole
               size={20}
               aria-hidden="true"
             />
           </div>

           <div>
             <h2 className="text-sm font-semibold">
               {text('accountSecurity', 'Account security')}
             </h2>

             <p className="mt-1 text-xs text-content-muted">
               {text(
                 'accountDescription',
                 'Protect your workspace when leaving the device.'
               )}
             </p>
           </div>
         </div>

         <div className="mt-5 flex flex-wrap gap-3">
           <button
             type="button"
             disabled={busy}
             onClick={onLock}
             className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-xs font-semibold text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-50"
           >
             <LockKeyhole
               size={16}
               aria-hidden="true"
             />

             {text('lock', 'Lock')}
           </button>

           <button
             type="button"
             disabled={busy}
             onClick={onLogout}
             className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-xs font-semibold text-content-secondary transition-colors hover:bg-surface-secondary disabled:opacity-50"
           >
             <LogOut
               size={16}
               aria-hidden="true"
             />

             {text('logout', 'Sign out')}
           </button>
         </div>
       </section>
     </>
   )
 }
