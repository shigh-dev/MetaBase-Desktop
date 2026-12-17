// src/renderer/src/features/workspace/components/WorkspaceHeader.tsx
import UpdateNotification from '@renderer/features/update/components/UpdateNotification'

import type { ReactNode } from 'react'
import {
  Menu,
  PanelLeftOpen, PanelLeftClose, Building2,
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
import { UiIconButton } from '@renderer/components/ui/UiButton'
import WorkspacePreferences from './WorkspacePreferences'

interface WorkspaceHeaderProps {
  username: string
  context?: WorkspaceContextResult
  branch?: { label: string; preferences: ReactNode }
  lockAction: ReactNode
  logoutAction: ReactNode
  onSettingsError: () => void
  onOpenNavigation: () => void
  desktopOpen: boolean
  onToggleDesktop: () => void
}

function LocalProfile({context, username}: {context: WorkspaceContextResult; username: string}): React.JSX.Element {
  ensureProfileTranslations()
  const { t } = useTranslation('user-profile')
  const avatar = useProfileImage(`${context.tenant.id}:${context.user.id}:${context.device.id}`, 'avatar', context.user.avatarRevision, context.user.hasAvatar, true)
  const displayName = context.user.displayName.trim() || username
  return (<Link to="/profile" title={t('title')} aria-label={t('title')} className="flex min-w-0 max-w-full items-center gap-2 rounded-lg border-s border-line ps-3 pe-1 py-1 hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-brand">
          <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-surface-secondary text-content-secondary">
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
  onOpenNavigation,
  desktopOpen,
  onToggleDesktop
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
    <header className="sticky top-0 z-20 flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2.5 sm:px-6 text-content">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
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

          <UiIconButton variant="ghost" className="hidden lg:inline-flex" label={desktopOpen ? (language=== "en" ? "Close navigation" : language==="ps" ? "مېنو بندول" : "بستن منو") : menuLabel} icon={desktopOpen?<PanelLeftClose size={19}/>:<PanelLeftOpen size={19}/>} onClick={onToggleDesktop} aria-expanded={desktopOpen}/>
          <div className="shrink-0 lg:hidden">
            <BrandLogo size="sm" decorative />
          </div>
        </div>
        {context && <div className="hidden min-w-0 items-center gap-2 text-sm font-medium text-content-secondary sm:flex"><Building2 size={16} className="shrink-0 text-brand" aria-hidden="true"/><span className="truncate" dir="auto" title={context.tenant.name}>{context.tenant.name}</span></div>}
      </div>

      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1 ms-auto justify-end">
      {!branch&&context?.roles.some(r=>r.code==="OWNER"&&r.scope==="TENANT")&&<UpdateNotification/>}
        {branch ? branch.preferences : <WorkspacePreferences onError={onSettingsError} />}

        {branch ? <p dir="auto" className="max-w-48 truncate text-sm font-semibold" title={branch.label}>{branch.label}</p> : context && <LocalProfile context={context} username={username}/>}

        <div className={`flex shrink-0 items-center gap-0.5 ${desktopOpen?"lg:hidden":""}`}>
          {lockAction}
          {logoutAction}
        </div>
      </div>
    </header>
  )
}
