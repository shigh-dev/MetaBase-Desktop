import { RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import WorkspaceLayout from '../workspace/WorkspaceLayout'
import type { WorkspaceContextResult } from '../../../../shared/contracts/workspace'
import { ensureProfileTranslations } from './routes'
import { useUserProfile } from './hooks/useUserProfile'
import ProfileHero from './components/ProfileHero'
import ProfileEditForm from './components/ProfileEditForm'
import ProfileAccountDetails from './components/ProfileAccountDetails'

function ProfileContent({workspace}: {workspace: WorkspaceContextResult}): React.JSX.Element {
  const {t,i18n} = useTranslation('user-profile')
  const {profile,loading,busy,error,reload,update,media} = useUserProfile(workspace.user.id)
  const language = i18n.language.startsWith('fa') ? 'fa' : i18n.language.startsWith('ps') ? 'ps' : 'en'
  const identity = `${workspace.tenant.id}:${workspace.user.id}:${workspace.device.id}`
  return <section className="mx-auto max-w-5xl space-y-3" aria-busy={loading || busy} aria-label={t('title')}>
    {error && <div role="alert" className="flex items-center justify-between gap-3 rounded-app-md border border-line bg-surface p-3 text-sm text-danger"><span>{t(error)}</span><button type="button" disabled={busy || loading} onClick={()=>void reload()} title={t('retry')} aria-label={t('retry')} className="inline-flex size-9 shrink-0 items-center justify-center rounded-app-sm border border-line text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"><RefreshCw size={16} aria-hidden="true"/></button></div>}
    {loading && !profile ? <div role="status" className="flex min-h-48 items-center justify-center text-sm text-content-muted">{t('loading')}</div> : profile && <>
      <ProfileHero profile={profile} identity={identity} busy={busy || loading} onMedia={(kind,operation)=>void media(kind,operation,language,profile.profileVersion)}/>
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <ProfileEditForm profile={profile} busy={busy || loading} onSave={update}/><ProfileAccountDetails profile={profile} roles={workspace.roles}/>
      </div>
    </>}
  </section>
}
export default function UserProfilePage(): React.JSX.Element {
  ensureProfileTranslations()
  return <WorkspaceLayout>{({workspace})=><ProfileContent key={`${workspace.tenant.id}:${workspace.user.id}:${workspace.device.id}`} workspace={workspace}/>}</WorkspaceLayout>
}
