// src/renderer/src/features/workspace/components/WorkspaceHeader.tsx

import type { ReactNode } from 'react'
import {
  MapPin,
  Menu,
  UserRound
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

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
  context: WorkspaceContextResult
  lockAction: ReactNode
  logoutAction: ReactNode
  onSettingsError: () => void
  onOpenNavigation: () => void
}

export default function WorkspaceHeader({
  username,
  context,
  lockAction,
  logoutAction,
  onSettingsError,
  onOpenNavigation
}: WorkspaceHeaderProps): React.JSX.Element {
  const { t, i18n } = useTranslation('auth')

  const language = navigationLanguage(i18n.language)

  const workspaceLabel = t('workspace.workspace', {
    defaultValue: 'Workspace'
  })

  const menuLabel =
    language === 'fa'
      ? 'بازکردن منو'
      : language === 'ps'
        ? 'مېنو پرانیستل'
        : 'Open navigation'

  const activeBranch = context.branches.find(
    (branch) =>
      branch.id === context.activeBranchId
  )

  const activeLegalEntity = activeBranch
    ? context.legalEntities.find(
        (entity) =>
          entity.id === activeBranch.legalEntityId
      )
    : null

  return (
    <header className="flex min-h-19 flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 sm:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          aria-label={menuLabel}
          aria-haspopup="dialog"
          onClick={onOpenNavigation}
          className="flex size-10 shrink-0 items-center justify-center rounded-xl text-content-secondary transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand lg:hidden"
        >
          <Menu size={21} aria-hidden="true" />
        </button>

        <div className="md:hidden">
          <BrandLogo size="sm" decorative />
        </div>

        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-content">
            MetaBase
          </p>

          <p className="truncate text-xs text-content-muted">
            {workspaceLabel}
          </p>
        </div>

        <div className="ms-3 hidden min-w-0 border-s border-line ps-4 lg:block">
          <p
            title={context.tenant.name}
            className="max-w-52 truncate text-sm font-semibold text-content"
          >
            {context.tenant.name}
          </p>

          {activeLegalEntity && (
            <p
              title={activeLegalEntity.name}
              className="max-w-52 truncate text-xs text-content-muted"
            >
              {activeLegalEntity.name}
            </p>
          )}
        </div>

        {activeBranch && (
          <div
            title={activeBranch.name}
            className="hidden max-w-48 items-center gap-2 rounded-xl bg-surface-secondary px-3 py-2 text-content-secondary xl:flex"
          >
            <MapPin
              size={15}
              className="shrink-0"
              aria-hidden="true"
            />

            <span className="truncate text-xs font-medium">
              {activeBranch.name}
            </span>
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
        <WorkspacePreferences
          onError={onSettingsError}
        />

        <div className="ms-1 flex min-w-0 items-center gap-2 border-s border-line ps-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
            <UserRound
              size={18}
              aria-hidden="true"
            />
          </div>

          <span
            title={username}
            className="hidden max-w-32 truncate text-xs font-semibold sm:block"
          >
            {username}
          </span>
        </div>

        <div className="flex items-center gap-1 lg:hidden">
          {lockAction}
          {logoutAction}
        </div>
      </div>
    </header>
  )
}