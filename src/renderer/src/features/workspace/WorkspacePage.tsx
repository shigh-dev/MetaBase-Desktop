// src/renderer/src/features/workspace/WorkspacePage.tsx

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router'
import { useTranslation } from 'react-i18next'
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  KeyRound,
  Languages,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  UserRound
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import {
  AUTH_METHODS
} from '../../../../shared/contracts/auth'
import type {
  AuthLoginResult,
  AuthStatus
} from '../../../../shared/contracts/auth'
import {
  LICENSE_METHODS
} from '../../../../shared/contracts/license'
import type {
  LicenseStatusResult
} from '../../../../shared/contracts/license'

import { setLanguage } from '../../i18n'
import { useTheme } from '../../theme/theme-provider'
import { ensureAuthTranslations } from '../auth/routes'
import BrandLogo from '@renderer/components/BrandLogo'

type PageState = 'checking' | 'ready' | 'blocked'

interface WorkspaceSnapshot {
  auth: AuthLoginResult
  license: LicenseStatusResult
}

interface InformationCardProps {
  icon: LucideIcon
  title: string
  value: string
  description: string
  children?: ReactNode
}

function InformationCard({
  icon: Icon,
  title,
  value,
  description,
  children
}: InformationCardProps): React.JSX.Element {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <Icon size={21} strokeWidth={1.8} aria-hidden="true" />
        </div>

        {children}
      </div>

      <div className="mt-5">
        <h2 className="text-xs font-medium text-content-secondary">
          {title}
        </h2>

        <p className="mt-2 break-words text-base font-semibold text-content">
          {value}
        </p>

        <p className="mt-2 text-xs leading-6 text-content-muted">
          {description}
        </p>
      </div>
    </section>
  )
}

function formatDate(
  value: string | undefined,
  language: string
): string {
  if (!value) return '—'

  const date = new Date(value)

  if (!Number.isFinite(date.getTime())) {
    return '—'
  }

  const locale =
    language === 'ps' ? 'ps-AF' :
    language === 'fa' ? 'fa-AF' :
    'en-US'

  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(date)
  } catch {
    return date.toISOString()
  }
}

export default function WorkspacePage(): React.JSX.Element {
  const navigate = useNavigate()
  const { t, i18n } = useTranslation('auth')
  const { mode: themeMode, setMode } = useTheme()

  const [pageState, setPageState] = useState<PageState>('checking')
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const verificationVersion = useRef(0)
  const actionInProgress = useRef(false)

  const text = (key: string, fallback: string): string =>
    t(`workspace.${key}`, { defaultValue: fallback })

  const language = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'

  const inspect = useCallback(
    async (silent = false): Promise<void> => {
      if (actionInProgress.current) return

      const version = ++verificationVersion.current

      const current = (): boolean =>
        version === verificationVersion.current

      if (!silent) {
        setPageState('checking')
      }

      try {
        const license =
          await window.api.rpc.invoke<LicenseStatusResult>(
            LICENSE_METHODS.STATUS,
            null
          )

        if (!current()) return

        if (license.state !== 'ACTIVE') {
          setSnapshot(null)

          if (
            license.state === 'REQUIRED' ||
            license.state === 'EXPIRED' ||
            license.state === 'INVALID' ||
            license.state === 'REVOKED'
          ) {
            navigate('/license', { replace: true })
          } else {
            setPageState('blocked')
          }

          return
        }

        const auth = await window.api.rpc.invoke<AuthStatus>(
          AUTH_METHODS.STATUS,
          null
        )

        if (!current()) return

        if (auth.state === 'ANONYMOUS') {
          setSnapshot(null)
          navigate('/login', { replace: true })
          return
        }

        if (auth.state === 'LOCKED') {
          setSnapshot(null)
          navigate('/lock', { replace: true })
          return
        }

        if (
          auth.state !== 'AUTHENTICATED' ||
          auth.identity.mustChangePassword
        ) {
          setSnapshot(null)
          navigate('/login', { replace: true })
          return
        }

        setSnapshot({
          auth,
          license
        })

        setError(null)
        setPageState('ready')
      } catch {
        if (!current()) return

        setSnapshot(null)
        setPageState('blocked')
      }
    },
    [navigate]
  )

  useEffect(() => {
    ensureAuthTranslations()

    void inspect()

    const onFocus = (): void => {
      void inspect(true)
    }

    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'visible') {
        void inspect(true)
      }
    }

    const interval = window.setInterval(() => {
      void inspect(true)
    }, 60_000)

    window.addEventListener('focus', onFocus)
    document.addEventListener(
      'visibilitychange',
      onVisibilityChange
    )

    return () => {
      verificationVersion.current += 1

      window.clearInterval(interval)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener(
        'visibilitychange',
        onVisibilityChange
      )
    }
  }, [inspect])

  async function performAction(
    action: 'lock' | 'logout'
  ): Promise<void> {
    if (
      actionInProgress.current ||
      pageState !== 'ready'
    ) {
      return
    }

    actionInProgress.current = true
    verificationVersion.current += 1

    setBusy(true)
    setError(null)

    let failed = false

    try {
      if (action === 'lock') {
        const response =
          await window.api.rpc.invoke<AuthStatus>(
            AUTH_METHODS.LOCK,
            null
          )

        if (response.state !== 'LOCKED') {
          throw new Error('LOCK_FAILED')
        }

        setSnapshot(null)
        navigate('/lock', { replace: true })
      } else {
        const response = await window.api.rpc.invoke<{
          state: 'ANONYMOUS'
        }>(
          AUTH_METHODS.LOGOUT,
          null
        )

        if (response.state !== 'ANONYMOUS') {
          throw new Error('LOGOUT_FAILED')
        }

        setSnapshot(null)
        navigate('/login', { replace: true })
      }
    } catch {
      failed = true
      setError(
        text(
          'actionError',
          'The operation could not be completed.'
        )
      )
    } finally {
      actionInProgress.current = false
      setBusy(false)
    }

    if (failed) {
      await inspect(true)
    }
  }

  const lockButton = (
    <button
      type="button"
      title={text('lock', 'Lock')}
      aria-label={text('lock', 'Lock')}
      onClick={() => void performAction('lock')}
      disabled={busy}
      className="inline-flex size-10 items-center justify-center rounded-xl text-content-secondary transition-colors hover:bg-surface-secondary hover:text-content disabled:opacity-50"
    >
      <LockKeyhole size={19} aria-hidden="true" />
    </button>
  )

  const logoutButton = (
    <button
      type="button"
      title={text('logout', 'Sign out')}
      aria-label={text('logout', 'Sign out')}
      onClick={() => void performAction('logout')}
      disabled={busy}
      className="inline-flex size-10 items-center justify-center rounded-xl text-content-secondary transition-colors hover:bg-surface-secondary hover:text-danger disabled:opacity-50"
    >
      <LogOut size={19} aria-hidden="true" />
    </button>
  )

  if (pageState === 'checking') {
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

  if (pageState === 'blocked' || !snapshot) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-app px-5 font-app text-content">
        <section className="w-full max-w-sm rounded-3xl border border-line bg-surface p-8 text-center shadow-app-md">
          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-danger/10 text-danger">
            <AlertCircle size={26} aria-hidden="true" />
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
            onClick={() => void inspect()}
            className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-5 text-sm font-medium transition-colors hover:bg-surface-secondary"
          >
            <RefreshCw size={16} aria-hidden="true" />
            {text('retry', 'Check again')}
          </button>
        </section>
      </main>
    )
  }

  const { auth, license } = snapshot

  return (
    <div
      dir={language === 'en' ? 'ltr' : 'rtl'}
      className="flex min-h-dvh bg-app font-app text-content"
    >
      <aside className="hidden w-20 shrink-0 flex-col items-center border-e border-line bg-surface py-5 md:flex">
        <BrandLogo size="md" decorative />

        <nav
          className="mt-10 flex flex-1 flex-col items-center gap-3"
          aria-label={text('navigation', 'Main navigation')}
        >
          <NavLink
            to="/workspace"
            end
            title={text('overview', 'Overview')}
            aria-label={text('overview', 'Overview')}
            className={({ isActive }) =>
              `flex size-11 items-center justify-center rounded-xl transition-colors ${
                isActive
                  ? 'bg-brand-soft text-brand'
                  : 'text-content-secondary hover:bg-surface-secondary'
              }`
            }
          >
            <LayoutDashboard size={21} aria-hidden="true" />
          </NavLink>
        </nav>

        <div className="flex flex-col items-center gap-2">
          {lockButton}
          {logoutButton}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-19 items-center justify-between gap-3 border-b border-line bg-surface px-5 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
           <BrandLogo size="md" decorative />

            <div className="min-w-0">
              <div className="truncate text-sm font-bold">
                MetaBase
              </div>

              <p className="text-xs text-content-muted">
                {text('workspace', 'Workspace')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="hidden h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3 sm:flex">
              <Languages size={16} aria-hidden="true" />

              <select
                value={language}
                aria-label={text('language', 'Language')}
                onChange={(event) => {
                  const next = event.target.value

                  if (
                    next === 'fa' ||
                    next === 'ps' ||
                    next === 'en'
                  ) {
                    void setLanguage(next).catch(() => {
                      setError(
                        text(
                          'settingsError',
                          'Unable to change settings.'
                        )
                      )
                    })
                  }
                }}
                className="bg-transparent text-xs outline-none"
              >
                <option value="fa">دری</option>
                <option value="ps">پښتو</option>
                <option value="en">English</option>
              </select>
            </label>

            <label className="hidden h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3 sm:flex">
              {themeMode === 'dark'
                ? <Moon size={16} aria-hidden="true" />
                : <Sun size={16} aria-hidden="true" />}

              <select
                value={themeMode}
                aria-label={text('appearance', 'Appearance')}
                onChange={(event) => {
                  const next = event.target.value

                  if (
                    next === 'light' ||
                    next === 'dark' ||
                    next === 'system'
                  ) {
                    void setMode(next).catch(() => {
                      setError(
                        text(
                          'settingsError',
                          'Unable to change settings.'
                        )
                      )
                    })
                  }
                }}
                className="bg-transparent text-xs outline-none"
              >
                <option value="system">
                  {text('system', 'System')}
                </option>
                <option value="light">
                  {text('light', 'Light')}
                </option>
                <option value="dark">
                  {text('dark', 'Dark')}
                </option>
              </select>
            </label>

            <div className="ms-1 hidden items-center gap-2 border-s border-line ps-3 sm:flex">
              <div className="flex size-9 items-center justify-center rounded-full bg-brand-soft text-brand">
                <UserRound size={18} aria-hidden="true" />
              </div>

              <span className="max-w-32 truncate text-xs font-semibold">
                {auth.identity.username}
              </span>
            </div>

            <div className="flex items-center md:hidden">
              {lockButton}
              {logoutButton}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-8 sm:px-8 lg:py-10">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-content-muted">
                {text('overview', 'Overview')}
              </p>

              <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                {text('welcome', 'Welcome')},{' '}
                <span className="break-all">
                  {auth.identity.username}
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

          {error && (
            <div
              role="alert"
              className="mb-6 flex items-start gap-2 rounded-xl border border-line bg-surface p-4 text-xs text-danger"
            >
              <AlertCircle
                size={16}
                className="shrink-0"
                aria-hidden="true"
              />
              {error}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <InformationCard
              icon={KeyRound}
              title={text('license', 'License')}
              value={text('active', 'Active')}
              description={`${text(
                'licenseExpires',
                'Valid until'
              )}: ${formatDate(
                license.expiresAt,
                language
              )}`}
            >
              <CheckCircle2
                size={17}
                className="text-brand"
                aria-hidden="true"
              />
            </InformationCard>

            <InformationCard
              icon={Clock3}
              title={text('session', 'Session')}
              value={text('authenticated', 'Authenticated')}
              description={`${text(
                'sessionExpires',
                'Session expires'
              )}: ${formatDate(
                auth.session.expiresAt,
                language
              )}`}
            >
              <CheckCircle2
                size={17}
                className="text-brand"
                aria-hidden="true"
              />
            </InformationCard>

            <InformationCard
              icon={Monitor}
              title={text('device', 'Device')}
              value={text('linked', 'Verified device')}
              description={text(
                'deviceDescription',
                'Access is bound to this registered installation.'
              )}
            >
              <BrandLogo size="md" decorative />
            </InformationCard>
          </div>

          <section className="mt-6 rounded-2xl border border-line bg-surface p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <LockKeyhole size={20} aria-hidden="true" />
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
                onClick={() => void performAction('lock')}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 text-xs font-semibold text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-50"
              >
                <LockKeyhole size={16} aria-hidden="true" />
                {text('lock', 'Lock')}
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void performAction('logout')}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-xs font-semibold text-content-secondary transition-colors hover:bg-surface-secondary disabled:opacity-50"
              >
                <LogOut size={16} aria-hidden="true" />
                {text('logout', 'Sign out')}
              </button>
            </div>
          </section>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 sm:hidden">
            <label className="flex min-h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3">
              <Languages size={16} aria-hidden="true" />
              <select
                value={language}
                aria-label={text('language', 'Language')}
                onChange={(event) => {
                  const next = event.target.value

                  if (
                    next === 'fa' ||
                    next === 'ps' ||
                    next === 'en'
                  ) {
                    void setLanguage(next).catch(() =>
                      setError(
                        text('settingsError', 'Unable to change settings.')
                      )
                    )
                  }
                }}
                className="bg-transparent text-xs outline-none"
              >
                <option value="fa">دری</option>
                <option value="ps">پښتو</option>
                <option value="en">English</option>
              </select>
            </label>

            <label className="flex min-h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3">
              {themeMode === 'dark'
                ? <Moon size={16} aria-hidden="true" />
                : <Sun size={16} aria-hidden="true" />}

              <select
                value={themeMode}
                aria-label={text('appearance', 'Appearance')}
                onChange={(event) => {
                  const next = event.target.value

                  if (
                    next === 'light' ||
                    next === 'dark' ||
                    next === 'system'
                  ) {
                    void setMode(next).catch(() =>
                      setError(
                        text('settingsError', 'Unable to change settings.')
                      )
                    )
                  }
                }}
                className="bg-transparent text-xs outline-none"
              >
                <option value="system">
                  {text('system', 'System')}
                </option>
                <option value="light">
                  {text('light', 'Light')}
                </option>
                <option value="dark">
                  {text('dark', 'Dark')}
                </option>
              </select>
            </label>
          </div>
        </main>

        <footer className="border-t border-line px-5 py-4 text-center text-[11px] text-content-muted sm:px-8">
          MetaBase Desktop
        </footer>
      </div>
    </div>
  )
}