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
  const [desktopNavigationOpen, setDesktopNavigationOpen] = useState(true)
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
      className="mb-app-shell flex min-h-dvh bg-app font-app text-content"
    >
      <WorkspaceSidebar
        context={context}
        branch={branch}
        lockAction={lockAction}
        logoutAction={logoutAction}
        mobileOpen={mobileNavigationOpen}
        desktopOpen={desktopNavigationOpen}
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
          desktopOpen={desktopNavigationOpen}
          onToggleDesktop={() => setDesktopNavigationOpen(value => !value)}
        />

        <main
          id="workspace-content"
          className="mx-auto w-full max-w-[1600px] min-w-0 flex-1 px-3 py-4 sm:px-5 lg:px-6"
        >
          {children}
        </main>
      </div>
    </div>
  )
}