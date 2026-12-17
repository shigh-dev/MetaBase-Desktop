// src/renderer/src/features/workspace/WorkspaceLayout.tsx
// src\renderer\src\features\workspace\WorkspaceLayout.tsx

import { createContext, lazy, Suspense, useContext, useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { Outlet, useLocation } from 'react-router'
import { useTranslation } from 'react-i18next'
import { AlertCircle, LockKeyhole, LogOut, ShieldAlert } from 'lucide-react'

import type { AuthLoginResult } from '../../../../shared/contracts/auth'

import type { LicenseStatusResult } from '../../../../shared/contracts/license'

import type { WorkspaceContextResult } from '../../../../shared/contracts/workspace'

import { hasNavigationPermission } from '../../app/navigation/registry'

import { navigationLanguage } from '../../app/navigation/types'

import type { NavigationLanguage, NavigationPermission } from '../../app/navigation/types'

import { closePrintPreview, usePrintSelection } from '../printing/printing.store'
import { SettingsProvider } from '../settings/SettingsProvider'

import WorkspaceShell from './components/WorkspaceShell'
import WorkspaceStatus from './components/WorkspaceStatus'

import { useWorkspaceSession } from './hooks/useWorkspaceSession'

import { useWorkspaceContext } from './hooks/useWorkspaceContext'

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

const PrintPreview = lazy(() => import('../printing/PrintPreview'))
function PrintingHost(){const selection=usePrintSelection();return selection?<Suspense fallback={null}><PrintPreview/></Suspense>:null}

const WorkspaceLayoutContext = createContext<WorkspaceLayoutState | null>(null)

function WorkspaceContentLoading({
  language
}: {
  language: NavigationLanguage
}): React.JSX.Element {
  const label =
    language === 'fa'
      ? 'در حال بارگذاری صفحه…'
      : language === 'ps'
        ? 'پاڼه بارېږي…'
        : 'Loading page…'

  return (
    <div
      role="status"
      className="flex min-h-32 items-center justify-center gap-3 text-sm text-content-secondary"
    >
      <span
        aria-hidden="true"
        className="size-5 animate-spin rounded-full border-2 border-line border-t-brand motion-reduce:animate-none"
      />
      <span>{label}</span>
    </div>
  )
}

export function WorkspaceRoot(): React.JSX.Element {
  const { t, i18n } = useTranslation('auth')
  const printLocation=useLocation()
  useEffect(()=>{closePrintPreview();return ()=>closePrintPreview()},[printLocation.key])
  useEffect(()=>window.api.businessEvents.subscribe(({topics})=>{if(topics.some(topic=>['auth','permissions','license','*'].includes(topic)))closePrintPreview()}),[])

  const { pageState, snapshot, busy, error, inspect, performAction, reportSettingsError } =
    useWorkspaceSession()

  const {
    state: contextState,
    context,
    refresh
  } = useWorkspaceContext(pageState === 'ready' && snapshot ? snapshot.auth.identity : null)

  useEffect(()=>{closePrintPreview()},[pageState,contextState,context?.activeBranchId])

  useEffect(() => {
    if (pageState !== 'ready' || contextState !== 'ready') return
    return window.api.businessEvents.subscribe(({ topics }) => {
      if (topics.includes('user-profile') || topics.includes('*')) void refresh(true)
    })
  }, [pageState, contextState, refresh])

  const location = useLocation()
  const previousLocationKey = useRef(location.key)

  useEffect(() => {
    if (previousLocationKey.current === location.key) return

    previousLocationKey.current = location.key

    if (pageState === 'ready' && contextState === 'ready') {
      void refresh(true)
    }
  }, [location.key, pageState, contextState, refresh])

  const language = navigationLanguage(i18n.language)

  const text = (key: string, fallback: string): string =>
    t(`workspace.${key}`, {
      defaultValue: fallback
    })

  if (pageState !== 'ready' || !snapshot) {
    return (
      <WorkspaceStatus
        state={pageState === 'checking' ? 'checking' : 'blocked'}
        onRetry={() => void inspect()}
      />
    )
  }

  if (contextState !== 'ready' || !context) {
    return (
      <WorkspaceStatus
        state={contextState === 'blocked' ? 'blocked' : 'checking'}
        onRetry={() => void refresh()}
      />
    )
  }

  const { auth, license } = snapshot

  const lock = (): void => {
    closePrintPreview()
    void performAction('lock')
  }

  const logout = (): void => {
    closePrintPreview()
    void performAction('logout')
  }

  const lockAction = (
    <button
      type="button"
      title={text('lock', 'Lock')}
      aria-label={text('lock', 'Lock')}
      onClick={lock}
      disabled={busy}
      className="inline-flex size-10 items-center justify-center rounded-app-md text-content-secondary transition-colors hover:bg-surface-secondary hover:text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
    >
      <LockKeyhole size={19} aria-hidden="true" />
    </button>
  )

  const logoutAction = (
    <button
      type="button"
      title={text('logout', 'Sign out')}
      aria-label={text('logout', 'Sign out')}
      onClick={logout}
      disabled={busy}
      className="inline-flex size-10 items-center justify-center rounded-app-md text-content-secondary transition-colors hover:bg-surface-secondary hover:text-danger focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
    >
      <LogOut size={19} aria-hidden="true" />
    </button>
  )

  const errorMessage =
    error === 'action'
      ? text('actionError', 'The operation could not be completed.')
      : error === 'settings'
        ? text('settingsError', 'Unable to change settings.')
        : null

  const layoutState: WorkspaceLayoutState = {
    auth,
    license,
    workspace: context,
    language,
    busy,
    onLock: lock,
    onLogout: logout
  }

  return (
    <SettingsProvider
      key={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}`}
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
            className="mb-4 flex items-start gap-2 rounded-app-md border border-line bg-surface p-4 text-xs text-danger"
          >
            <AlertCircle size={16} className="shrink-0" aria-hidden="true" />

            {errorMessage}
          </div>
        )}

        <WorkspaceLayoutContext.Provider value={layoutState}>
          <Suspense fallback={<WorkspaceContentLoading language={language} />}>
            <Outlet />
          </Suspense>
          <PrintingHost/>
        </WorkspaceLayoutContext.Provider>
      </WorkspaceShell>
    </SettingsProvider>
  )
}

export default function WorkspaceLayout({
  requiredPermission,
  children
}: WorkspaceLayoutProps): React.JSX.Element {
  const state = useContext(WorkspaceLayoutContext)

  if (!state) {
    throw new Error('WORKSPACE_ROOT_REQUIRED')
  }

  const { workspace, language } = state

  const permitted =
    requiredPermission === undefined || hasNavigationPermission(workspace, requiredPermission)

  if (permitted) {
    return <>{children(state)}</>
  }

  const accessDeniedLabel =
    language === 'fa' ? 'دسترسی غیرمجاز' : language === 'ps' ? 'لاسرسی نشته' : 'Access denied'

  const accessDeniedDescription =
    language === 'fa'
      ? 'برای استفاده از این بخش مجوز لازم را ندارید.'
      : language === 'ps'
        ? 'تاسو دې برخې ته د لاسرسي اجازه نه لرئ.'
        : 'You do not have permission to access this section.'

  return (
    <section
      role="alert"
      className="mb-panel mx-auto mt-12 max-w-lg rounded-app-lg border border-line bg-surface p-5 text-center"
    >
      <div className="mx-auto flex size-12 items-center justify-center rounded-app-lg bg-danger/10 text-danger">
        <ShieldAlert size={26} aria-hidden="true" />
      </div>

      <h1 className="mt-5 text-lg font-bold text-content">{accessDeniedLabel}</h1>

      <p className="mt-3 text-sm leading-7 text-content-secondary">{accessDeniedDescription}</p>
    </section>
  )
}
