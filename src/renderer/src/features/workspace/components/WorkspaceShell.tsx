// src/renderer/src/features/workspace/components/WorkspaceShell.tsx

import {
  useCallback,
  useState
} from 'react'
import type { ReactNode } from 'react'

import type {
  WorkspaceContextResult
} from '../../../../../shared/contracts/workspace'

import WorkspaceSidebar from './WorkspaceSidebar'
import WorkspaceHeader from './WorkspaceHeader'

type WorkspaceLanguage = 'fa' | 'ps' | 'en'

interface WorkspaceShellProps {
  language: WorkspaceLanguage
  username: string
  context?: WorkspaceContextResult
  branch?: { label: string; navigation: (onNavigate?: () => void) => ReactNode; preferences: ReactNode; closeLabel: string }
  lockAction: ReactNode
  logoutAction: ReactNode
  onSettingsError: () => void
  children: ReactNode
}

export default function WorkspaceShell({
  language,
  username,
  context,
  branch,
  lockAction,
  logoutAction,
  onSettingsError,
  children
}: WorkspaceShellProps): React.JSX.Element {
  const [mobileNavigationOpen, setMobileNavigationOpen] =
    useState(false)

  const closeNavigation = useCallback((): void => {
    setMobileNavigationOpen(false)
  }, [])

  const openNavigation = useCallback((): void => {
    setMobileNavigationOpen(true)
  }, [])

  return (
    <div
      dir={language === 'en' ? 'ltr' : 'rtl'}
      className="flex min-h-dvh bg-app font-app text-content"
    >
      <WorkspaceSidebar
        context={context}
        branch={branch}
        lockAction={lockAction}
        logoutAction={logoutAction}
        mobileOpen={mobileNavigationOpen}
        onClose={closeNavigation}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <WorkspaceHeader
          username={username}
          context={context}
          branch={branch}
          lockAction={lockAction}
          logoutAction={logoutAction}
          onSettingsError={onSettingsError}
          onOpenNavigation={openNavigation}
        />

        <main
          id="workspace-content"
          className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-8 lg:py-10"
        >
          {children}
        </main>

        <footer className="border-t border-line px-5 py-4 text-center text-[11px] text-content-muted sm:px-8">
          MetaBase
        </footer>
      </div>
    </div>
  )
}