// src/renderer/src/features/workspace/WorkspaceLayout.tsx

import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertCircle,
  LockKeyhole,
  LogOut,
  ShieldAlert
} from 'lucide-react'

import type {
  AuthLoginResult
} from '../../../../shared/contracts/auth'

import type {
  LicenseStatusResult
} from '../../../../shared/contracts/license'

import type {
  WorkspaceContextResult
} from '../../../../shared/contracts/workspace'

import {
  hasNavigationPermission
} from '../../app/navigation/registry'

import {
  navigationLanguage
} from '../../app/navigation/types'

import type {
  NavigationLanguage,
  NavigationPermission
} from '../../app/navigation/types'

import {
  SettingsProvider
} from '../settings/SettingsProvider'

import WorkspaceShell from './components/WorkspaceShell'
import WorkspaceStatus from './components/WorkspaceStatus'

import {
  useWorkspaceSession
} from './hooks/useWorkspaceSession'

import {
  useWorkspaceContext
} from './hooks/useWorkspaceContext'

export interface WorkspaceLayoutState {
  readonly auth: AuthLoginResult
  readonly license: LicenseStatusResult
  readonly workspace: WorkspaceContextResult
  readonly language: NavigationLanguage
  readonly busy: boolean
  readonly onLock: () => void
  readonly onLogout: () => void
}

interface WorkspaceLayoutProps {
  requiredPermission?: NavigationPermission
  children: (state: WorkspaceLayoutState) => ReactNode
}

export default function WorkspaceLayout({
  requiredPermission,
  children
}: WorkspaceLayoutProps): React.JSX.Element {
  const { t, i18n } = useTranslation('auth')

  const {
    pageState,
    snapshot,
    busy,
    error,
    inspect,
    performAction,
    reportSettingsError
  } = useWorkspaceSession()

  const {
    state: contextState,
    context,
    refresh
  } = useWorkspaceContext(
    pageState === 'ready' && snapshot
      ? snapshot.auth.identity
      : null
  )

  const language =
    navigationLanguage(i18n.language)

  const text = (
    key: string,
    fallback: string
  ): string =>
    t(`workspace.${key}`, {
      defaultValue: fallback
    })

  if (pageState !== 'ready' || !snapshot) {
    return (
      <WorkspaceStatus
        state={
          pageState === 'checking'
            ? 'checking'
            : 'blocked'
        }
        onRetry={() => void inspect()}
      />
    )
  }

  if (contextState !== 'ready' || !context) {
    return (
      <WorkspaceStatus
        state={
          contextState === 'blocked'
            ? 'blocked'
            : 'checking'
        }
        onRetry={() => void refresh()}
      />
    )
  }

  const { auth, license } = snapshot

  const lock = (): void => {
    void performAction('lock')
  }

  const logout = (): void => {
    void performAction('logout')
  }

  const lockAction = (
    <button
      type="button"
      title={text('lock', 'Lock')}
      aria-label={text('lock', 'Lock')}
      onClick={lock}
      disabled={busy}
      className="inline-flex size-10 items-center justify-center rounded-xl text-content-secondary transition-colors hover:bg-surface-secondary hover:text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
    >
      <LockKeyhole
        size={19}
        aria-hidden="true"
      />
    </button>
  )

  const logoutAction = (
    <button
      type="button"
      title={text('logout', 'Sign out')}
      aria-label={text('logout', 'Sign out')}
      onClick={logout}
      disabled={busy}
      className="inline-flex size-10 items-center justify-center rounded-xl text-content-secondary transition-colors hover:bg-surface-secondary hover:text-danger focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
    >
      <LogOut
        size={19}
        aria-hidden="true"
      />
    </button>
  )

  const errorMessage =
    error === 'action'
      ? text(
          'actionError',
          'The operation could not be completed.'
        )
      : error === 'settings'
        ? text(
            'settingsError',
            'Unable to change settings.'
          )
        : null

  const permitted =
    requiredPermission === undefined ||
    hasNavigationPermission(
      context,
      requiredPermission
    )

  const accessDeniedLabel =
    language === 'fa'
      ? 'دسترسی غیرمجاز'
      : language === 'ps'
        ? 'لاسرسی نشته'
        : 'Access denied'

  const accessDeniedDescription =
    language === 'fa'
      ? 'برای استفاده از این بخش مجوز لازم را ندارید.'
      : language === 'ps'
        ? 'تاسو دې برخې ته د لاسرسي اجازه نه لرئ.'
        : 'You do not have permission to access this section.'

  return (
    <SettingsProvider
      key={`${auth.identity.tenantId}:${auth.identity.userId}`}
      identity={{
        userId: auth.identity.userId,
        tenantId: auth.identity.tenantId,
        deviceId: auth.identity.deviceId
      }}
      onCompanyChanged={() => {
        void refresh(true)
      }}
    >
      <WorkspaceShell
        language={language}
        username={auth.identity.username}
        context={context}
        lockAction={lockAction}
        logoutAction={logoutAction}
        onSettingsError={reportSettingsError}
      >
        {errorMessage && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-2 rounded-xl border border-line bg-surface p-4 text-xs text-danger"
          >
            <AlertCircle
              size={16}
              className="shrink-0"
              aria-hidden="true"
            />

            {errorMessage}
          </div>
        )}

        {permitted ? (
          children({
            auth,
            license,
            workspace: context,
            language,
            busy,
            onLock: lock,
            onLogout: logout
          })
        ) : (
          <section
            role="alert"
            className="mx-auto mt-12 max-w-lg rounded-2xl border border-line bg-surface p-8 text-center"
          >
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-danger/10 text-danger">
              <ShieldAlert
                size={26}
                aria-hidden="true"
              />
            </div>

            <h1 className="mt-5 text-lg font-bold text-content">
              {accessDeniedLabel}
            </h1>

            <p className="mt-3 text-sm leading-7 text-content-secondary">
              {accessDeniedDescription}
            </p>
          </section>
        )}
      </WorkspaceShell>
    </SettingsProvider>
  )
}