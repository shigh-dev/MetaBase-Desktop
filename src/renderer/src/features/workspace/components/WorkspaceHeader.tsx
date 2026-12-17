// src/renderer/src/features/workspace/components/WorkspaceHeader.tsx
import UpdateNotification from '@renderer/features/update/components/UpdateNotification'

import type { ReactNode } from 'react'
import {
  Menu,
  UserRound
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ensureProfileTranslations } from '../../user-profile/routes'
import { useProfileImage } from '../../user-profile/hooks/useProfileImage'

import type {
  WorkspaceContextResult
} from '../../../../../shared/contracts/workspace'

import {
  navigationLanguage
} from '../../../app/navigation/types'

import BrandLogo from '@renderer/components/BrandLogo'
import WorkspacePreferences from './WorkspacePreferences'

interface WorkspaceHeaderProps {
  username: string
  context?: WorkspaceContextResult
  branch?: { label: string; preferences: ReactNode }
  lockAction: ReactNode
  logoutAction: ReactNode
  onSettingsError: () => void
  onOpenNavigation: () => void
}

function LocalProfile({context, username}: {context: WorkspaceContextResult; username: string}): React.JSX.Element {
  ensureProfileTranslations()
  const { t } = useTranslation('user-profile')
  const avatar = useProfileImage(`${context.tenant.id}:${context.user.id}:${context.device.id}`, 'avatar', context.user.avatarRevision, context.user.hasAvatar, true)
  const displayName = context.user.displayName.trim() || username
  return (<Link to="/profile" title={t('title')} aria-label={t('title')} className="flex min-w-0 max-w-full items-center gap-2 rounded-lg border-s border-line ps-3 pe-1 py-1 hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-brand">
          <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-surface-secondary text-content-secondary">
            {avatar.src ? <img src={avatar.src} alt="" className="size-full object-cover"/> : <UserRound size={18} strokeWidth={1.8} aria-hidden="true" />}
          </div>
          <div className="min-w-0 max-w-36 sm:max-w-48">
            <p dir="auto" title={displayName} className="truncate text-sm font-semibold leading-5 text-content">
              {displayName}
            </p>
            <p dir="auto" title={context.user.username} className="truncate text-[11px] leading-4 text-content-muted">
              {context.user.username}
            </p>
          </div>
        </Link>)
}

export default function WorkspaceHeader({
  username,
  context,
  branch,
  lockAction,
  logoutAction,
  onSettingsError,
  onOpenNavigation
}: WorkspaceHeaderProps): React.JSX.Element {
  const { i18n } = useTranslation('auth')

  const language = navigationLanguage(i18n.language)

  const menuLabel =
    language === 'fa'
      ? 'بازکردن منو'
      : language === 'ps'
        ? 'مېنو پرانیستل'
        : 'Open navigation'



  return (
    <header className="relative z-20 flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2.5 sm:px-6 [--mb-surface:#ffffff] [--mb-surface-secondary:#f4f4f5] [--mb-surface-hover:#eaeaec] [--mb-text:#18181b] [--mb-text-secondary:#52525b] [--mb-text-muted:#71717a] [--mb-border:#e4e4e7] [--mb-border-strong:#a1a1aa] [--mb-primary:#52525b] [--mb-focus:#52525b] dark:[--mb-surface:#101012] dark:[--mb-surface-secondary:#18181b] dark:[--mb-surface-hover:#242428] dark:[--mb-text:#f4f4f5] dark:[--mb-text-secondary:#d4d4d8] dark:[--mb-text-muted:#a1a1aa] dark:[--mb-border:#303036] dark:[--mb-border-strong:#71717a] dark:[--mb-primary:#d4d4d8] dark:[--mb-focus:#d4d4d8] text-content">
      <div className="flex min-w-0 flex-1 basis-full flex-wrap items-center gap-x-4 gap-y-2 md:basis-0">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            title={menuLabel}
            aria-label={menuLabel}
            aria-haspopup="dialog"
            onClick={onOpenNavigation}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-line text-content-secondary transition-colors hover:bg-surface-hover hover:text-content focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none lg:hidden"
          >
            <Menu size={20} strokeWidth={1.8} aria-hidden="true" />
          </button>

          <div className="shrink-0 md:hidden">
            <BrandLogo size="sm" decorative />
          </div>
        </div>
      </div>

      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-2 ms-auto justify-end">
      {!branch&&context?.roles.some(r=>r.code==="OWNER"&&r.scope==="TENANT")&&<UpdateNotification/>}
        {branch ? branch.preferences : <WorkspacePreferences onError={onSettingsError} />}

        {branch ? <p dir="auto" className="max-w-48 truncate text-sm font-semibold" title={branch.label}>{branch.label}</p> : context && <LocalProfile context={context} username={username}/>}

        <div className="flex shrink-0 items-center gap-0.5 lg:hidden">
          {lockAction}
          {logoutAction}
        </div>
      </div>
    </header>
  )
}
