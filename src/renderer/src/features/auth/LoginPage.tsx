// src/renderer/src/features/auth/LoginPage.tsx

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useTranslation } from 'react-i18next'
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Languages,
  LockKeyhole,
  Moon,
  ShieldCheck,
  Sun,
  UserRound
} from 'lucide-react'

import {
  AUTH_METHODS,
  isAuthChangePasswordRequest,
  isAuthLoginRequest
} from '../../../../shared/contracts/auth'
import type {
  AuthLoginResult,
  AuthStatus,
  AuthChangePasswordResult
} from '../../../../shared/contracts/auth'

import { setLanguage } from '../../i18n'
import { useTheme } from '../../theme/theme-provider'
import { ensureAuthTranslations } from './routes'
import BrandLogo from '@renderer/components/BrandLogo'

type PageMode =
  | 'checking'
  | 'login'
  | 'change-password'
  | 'blocked'

interface StartupDecision {
  state:
    | 'REGISTRATION_REQUIRED'
    | 'LICENSE_REQUIRED'
    | 'LOGIN_REQUIRED'
    | 'BLOCKED'
}

const inputClass =
  'h-12 w-full rounded-xl border border-line bg-field px-4 text-sm text-content outline-none transition-colors placeholder:text-content-muted focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:opacity-50'

function knownError(error: unknown): string {
  const code =
    error instanceof Error ? error.message : 'UNAVAILABLE'

  switch (code) {
    case 'AUTH_REQUIRED':
    case 'INVALID_PAYLOAD':
      return 'INVALID_CREDENTIALS'

    case 'RATE_LIMITED':
      return 'RATE_LIMITED'

    case 'ACCESS_DENIED':
      return 'ACCESS_DENIED'

    default:
      return 'UNAVAILABLE'
  }
}

export default function LoginPage(): React.JSX.Element {
  const navigate = useNavigate()
  const { t, i18n } = useTranslation('auth')
  const { mode: themeMode, setMode } = useTheme()

  const [mode, setPageMode] = useState<PageMode>('checking')
  const [attempt, setAttempt] = useState(0)

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const text = (key: string, fallback: string): string =>
    t(key, { defaultValue: fallback })

  const language = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'

  useEffect(() => {
    ensureAuthTranslations()
  }, [])

  useEffect(() => {
    let active = true

    setPageMode('checking')
    setError(null)

    const inspect = async (): Promise<void> => {
      const startup =
        await window.api.rpc.invoke<StartupDecision>(
          'startup.status',
          null
        )

      if (!active) return

      if (startup.state === 'REGISTRATION_REQUIRED') {
        navigate('/registration', { replace: true })
        return
      }

      if (startup.state === 'LICENSE_REQUIRED') {
        navigate('/license', { replace: true })
        return
      }

      if (startup.state !== 'LOGIN_REQUIRED') {
        setPageMode('blocked')
        return
      }

      const status = await window.api.rpc.invoke<AuthStatus>(
        AUTH_METHODS.STATUS,
        null
      )

      if (!active) return

      if (status.state === 'LOCKED') {
        navigate('/lock', { replace: true })
        return
      }

      if (status.state === 'AUTHENTICATED') {
        if (status.identity.mustChangePassword) {
          setPageMode('change-password')
          return
        }

        navigate('/workspace', { replace: true })
        return
      }

      if (status.state === 'ANONYMOUS') {
        setPageMode('login')
        return
      }

      setPageMode('blocked')
    }

    void inspect().catch(() => {
      if (active) {
        setPageMode('blocked')
      }
    })

    return () => {
      active = false
    }
  }, [navigate, attempt])

  async function login(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (submitting || mode !== 'login') return

    const request = {
      username: username.trim().toLowerCase(),
      password
    }

    if (!isAuthLoginRequest(request)) {
      setError('INVALID_CREDENTIALS')
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      const result = await window.api.rpc.invoke<AuthLoginResult>(
        AUTH_METHODS.LOGIN,
        request
      )

      if (result.state !== 'AUTHENTICATED') {
        throw new Error('AUTH_REQUIRED')
      }

      setPassword('')
      setVisible(false)

      if (result.identity.mustChangePassword) {
        setPageMode('change-password')
        return
      }

      navigate('/workspace', { replace: true })
    } catch (reason: unknown) {
      setError(knownError(reason))
    } finally {
      setSubmitting(false)
    }
  }

  async function changePassword(
    event: FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault()

    if (submitting || mode !== 'change-password') return

    const request = {
      currentPassword,
      newPassword
    }

    if (
      newPassword !== confirmPassword ||
      !isAuthChangePasswordRequest(request)
    ) {
      setError('PASSWORD_POLICY')
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      const result =
        await window.api.rpc.invoke<AuthChangePasswordResult>(
          AUTH_METHODS.CHANGE_PASSWORD,
          request
        )

      if (result.state !== 'ANONYMOUS') {
        throw new Error('UNAVAILABLE')
      }

      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPassword('')

      navigate('/login', { replace: true })
      setPageMode('login')
      setAttempt((value) => value + 1)
    } catch (reason: unknown) {
      setError(knownError(reason))
    } finally {
      setSubmitting(false)
    }
  }

  function retry(): void {
    setError(null)
    setAttempt((value) => value + 1)
  }

  return (
    <div className="min-h-dvh bg-app font-app text-content">
      <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-5 py-6 sm:px-8 lg:px-12">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandLogo size="md" decorative />

            <div>
              <div className="text-lg font-bold tracking-tight">
                MetaBase
              </div>
              <div className="text-[11px] text-content-muted">
                DESKTOP
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3">
              <Languages size={16} aria-hidden="true" />
              <select
                value={language}
                aria-label={text('controls.language', 'Language')}
                onChange={(event) => {
                  const next = event.target.value

                  if (
                    next === 'fa' ||
                    next === 'ps' ||
                    next === 'en'
                  ) {
                    void setLanguage(next).catch(() => {
                      setError('SETTINGS')
                    })
                  }
                }}
                className="max-w-24 bg-transparent text-xs outline-none"
              >
                <option value="fa">دری</option>
                <option value="ps">پښتو</option>
                <option value="en">English</option>
              </select>
            </label>

            <label className="flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3">
              {themeMode === 'dark'
                ? <Moon size={16} aria-hidden="true" />
                : <Sun size={16} aria-hidden="true" />}

              <select
                value={themeMode}
                aria-label={text('controls.theme', 'Appearance')}
                onChange={(event) => {
                  const next = event.target.value

                  if (
                    next === 'light' ||
                    next === 'dark' ||
                    next === 'system'
                  ) {
                    void setMode(next).catch(() => {
                      setError('SETTINGS')
                    })
                  }
                }}
                className="max-w-24 bg-transparent text-xs outline-none"
              >
                <option value="system">
                  {text('controls.system', 'System')}
                </option>
                <option value="light">
                  {text('controls.light', 'Light')}
                </option>
                <option value="dark">
                  {text('controls.dark', 'Dark')}
                </option>
              </select>
            </label>
          </div>
        </header>

        <main className="grid flex-1 items-center gap-12 py-12 lg:grid-cols-[1fr_1fr] lg:gap-20">
          <section className="hidden max-w-md lg:block">
            <div className="mb-7 flex size-14 items-center justify-center rounded-2xl bg-brand-soft text-brand">
              <Building2 size={27} strokeWidth={1.7} aria-hidden="true" />
            </div>

            <h1 className="text-4xl font-bold leading-tight tracking-tight">
              {text('hero.title', 'Your business. One workspace.')}
            </h1>

            <p className="mt-5 max-w-sm text-sm leading-7 text-content-secondary">
              {text(
                'hero.description',
                'Secure access to your business, branches and daily operations.'
              )}
            </p>

            <div className="mt-9 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-xs text-content-secondary">
              <LockKeyhole size={15} className="text-brand" aria-hidden="true" />
              {text('hero.security', 'Protected local access')}
            </div>
          </section>

          <section className="mx-auto w-full max-w-md">
            <div className="rounded-3xl border border-line bg-surface p-6 shadow-app-md sm:p-9">
              {mode === 'checking' ? (
                <div className="min-h-80" aria-hidden="true" />
              ) : mode === 'blocked' ? (
                <div className="flex min-h-80 flex-col items-center justify-center gap-5 text-center">
                  <div className="flex size-14 items-center justify-center rounded-2xl bg-danger/10 text-danger">
                    <LockKeyhole size={26} aria-hidden="true" />
                  </div>

                  <h2 className="text-lg font-bold">
                    {text('errors.blocked', 'Access restricted')}
                  </h2>

                  <p className="text-xs leading-6 text-content-secondary">
                    {text(
                      'errors.security',
                      'The security state could not be verified.'
                    )}
                  </p>

                  <button
                    type="button"
                    onClick={retry}
                    className="min-h-11 rounded-xl border border-line px-5 text-sm font-medium transition-colors hover:bg-surface-secondary"
                  >
                    {text('actions.retry', 'Check again')}
                  </button>
                </div>
              ) : mode === 'login' ? (
                <form onSubmit={(event) => void login(event)} noValidate>
                  <div className="mb-7">
                    <div className="mb-4 flex size-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
                      <KeyRound size={21} aria-hidden="true" />
                    </div>

                    <h2 className="text-2xl font-bold tracking-tight">
                      {text('login.title', 'Sign in')}
                    </h2>

                    <p className="mt-2 text-sm text-content-secondary">
                      {text(
                        'login.description',
                        'Enter your account credentials.'
                      )}
                    </p>
                  </div>

                  <div className="space-y-5">
                    <label className="block space-y-2">
                      <span className="flex items-center gap-2 text-xs font-semibold text-content-secondary">
                        <UserRound size={15} aria-hidden="true" />
                        {text('fields.username', 'Username')}
                      </span>

                      <input
                        value={username}
                        onChange={(event) => {
                          setUsername(event.target.value)
                          setError(null)
                        }}
                        maxLength={32}
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        dir="ltr"
                        autoFocus
                        required
                        className={inputClass}
                      />
                    </label>

                    <label className="block space-y-2">
                      <span className="flex items-center gap-2 text-xs font-semibold text-content-secondary">
                        <LockKeyhole size={15} aria-hidden="true" />
                        {text('fields.password', 'Password')}
                      </span>

                      <span className="relative block">
                        <input
                          type={visible ? 'text' : 'password'}
                          value={password}
                          onChange={(event) => {
                            setPassword(event.target.value)
                            setError(null)
                          }}
                          autoComplete="current-password"
                          maxLength={512}
                          dir="ltr"
                          required
                          className={`${inputClass} pe-12`}
                        />

                        <button
                          type="button"
                          onClick={() => setVisible((value) => !value)}
                          aria-label={text(
                            'actions.togglePassword',
                            'Show or hide password'
                          )}
                          className="absolute inset-y-0 end-0 flex w-12 items-center justify-center text-content-muted transition-colors hover:text-content"
                        >
                          {visible
                            ? <EyeOff size={18} aria-hidden="true" />
                            : <Eye size={18} aria-hidden="true" />}
                        </button>
                      </span>
                    </label>
                  </div>

                  {error && (
                    <div role="alert" className="mt-5 flex items-start gap-2 text-xs leading-6 text-danger">
                      <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                      {text(`errors.${error}`, 'Sign-in failed.')}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={
                      submitting ||
                      !isAuthLoginRequest({
                        username: username.trim(),
                        password
                      })
                    }
                    className="mt-7 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-on-brand transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {text('actions.login', 'Sign in')}
                    <ArrowRight size={18} className="rtl:rotate-180" aria-hidden="true" />
                  </button>
                </form>
              ) : (
                <form
                  onSubmit={(event) => void changePassword(event)}
                  noValidate
                >
                  <div className="mb-7">
                    <BrandLogo size="md" decorative />

                    <h2 className="text-xl font-bold">
                      {text('password.title', 'Change password')}
                    </h2>

                    <p className="mt-2 text-sm leading-6 text-content-secondary">
                      {text(
                        'password.description',
                        'Update your password to continue.'
                      )}
                    </p>
                  </div>

                  <div className="space-y-4">
                    <label className="block space-y-2">
                      <span className="text-xs font-semibold text-content-secondary">
                        {text('fields.currentPassword', 'Current password')}
                      </span>
                      <input
                        type="password"
                        value={currentPassword}
                        onChange={(e) => {
                          setCurrentPassword(e.target.value)
                          setError(null)
                        }}
                        autoComplete="current-password"
                        dir="ltr"
                        required
                        className={inputClass}
                      />
                    </label>

                    <label className="block space-y-2">
                      <span className="text-xs font-semibold text-content-secondary">
                        {text('fields.newPassword', 'New password')}
                      </span>
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => {
                          setNewPassword(e.target.value)
                          setError(null)
                        }}
                        autoComplete="new-password"
                        dir="ltr"
                        minLength={8}
                        maxLength={128}
                        required
                        className={inputClass}
                      />
                    </label>

                    <label className="block space-y-2">
                      <span className="text-xs font-semibold text-content-secondary">
                        {text('fields.confirmPassword', 'Confirm password')}
                      </span>
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value)
                          setError(null)
                        }}
                        autoComplete="new-password"
                        dir="ltr"
                        required
                        className={inputClass}
                      />
                    </label>
                  </div>

                  {error && (
                    <p role="alert" className="mt-4 flex items-center gap-2 text-xs text-danger">
                      <AlertCircle size={15} aria-hidden="true" />
                      {text(`errors.${error}`, 'Unable to change password.')}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={
                      submitting ||
                      newPassword !== confirmPassword ||
                      !isAuthChangePasswordRequest({
                        currentPassword,
                        newPassword
                      })
                    }
                    className="mt-7 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-on-brand hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Check size={17} aria-hidden="true" />
                    {text('actions.changePassword', 'Update password')}
                  </button>
                </form>
              )}
            </div>

            <p className="mt-6 text-center text-xs text-content-muted">
              {text('footer.local', 'Secure desktop access')}
            </p>
          </section>
        </main>

        <footer className="border-t border-line py-4 text-center text-xs text-content-muted">
          MetaBase Desktop
        </footer>
      </div>
    </div>
  )
}