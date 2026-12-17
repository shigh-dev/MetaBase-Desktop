// src/renderer/src/features/auth/LockPage.tsx

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useTranslation } from 'react-i18next'
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  LogOut,
  UserRound
} from 'lucide-react'

import {
  AUTH_METHODS,
  isAuthUnlockRequest
} from '../../../../shared/contracts/auth'
import type { AuthStatus } from '../../../../shared/contracts/auth'
import { ensureAuthTranslations } from './routes'
import BrandLogo from '@renderer/components/BrandLogo'

type LockMode = 'checking' | 'locked' | 'blocked'

interface StartupDecision {
  state:
    | 'REGISTRATION_REQUIRED'
    | 'LICENSE_REQUIRED'
    | 'LOGIN_REQUIRED'
    | 'LOCK_REQUIRED'
    | 'APP_READY'
    | 'BLOCKED'
}

function errorCode(error: unknown): string {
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

export default function LockPage(): React.JSX.Element {
  const navigate = useNavigate()
  const { t } = useTranslation('auth')

  const [mode, setMode] = useState<LockMode>('checking')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  const text = (key: string, fallback: string): string =>
    t(key, { defaultValue: fallback })

  useEffect(() => {
    ensureAuthTranslations()
  }, [])

  useEffect(() => {
    let active = true

    setMode('checking')
    setError(null)
    setPassword('')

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

      if (startup.state === 'BLOCKED') {
        setMode('blocked')
        return
      }

      const status = await window.api.rpc.invoke<AuthStatus>(
        AUTH_METHODS.STATUS,
        null
      )

      if (!active) return

      if (status.state === 'ANONYMOUS') {
        navigate('/login', { replace: true })
        return
      }

      if (status.state === 'AUTHENTICATED') {
        navigate(
          status.identity.mustChangePassword
            ? '/login'
            : '/workspace',
          { replace: true }
        )
        return
      }

      if (status.state === 'LOCKED') {
        setUsername(status.identity.username)
        setMode('locked')
        return
      }

      setMode('blocked')
    }

    void inspect().catch(() => {
      if (active) {
        setMode('blocked')
      }
    })

    return () => {
      active = false
    }
  }, [attempt, navigate])

  async function unlock(
    event: FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault()

    if (
      submitting ||
      mode !== 'locked' ||
      !isAuthUnlockRequest({ password })
    ) {
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      const result = await window.api.rpc.invoke<AuthStatus>(
        AUTH_METHODS.UNLOCK,
        { password }
      )

      setPassword('')
      setVisible(false)

      if (result.state !== 'AUTHENTICATED') {
        throw new Error('AUTH_REQUIRED')
      }

      navigate(
        result.identity.mustChangePassword
          ? '/login'
          : '/workspace',
        { replace: true }
      )
    } catch (reason: unknown) {
      setPassword('')
      setError(errorCode(reason))
    } finally {
      setSubmitting(false)
    }
  }

  async function logout(): Promise<void> {
    if (submitting || mode !== 'locked') return

    setSubmitting(true)
    setError(null)

    try {
      const result = await window.api.rpc.invoke<{
        state: 'ANONYMOUS'
      }>(
        AUTH_METHODS.LOGOUT,
        null
      )

      if (result.state !== 'ANONYMOUS') {
        throw new Error('UNAVAILABLE')
      }

      setUsername('')
      setPassword('')

      navigate('/login', { replace: true })
    } catch (reason: unknown) {
      setError(errorCode(reason))
    } finally {
      setSubmitting(false)
    }
  }

  function retry(): void {
    setAttempt((value) => value + 1)
  }

  return (
    <div className="mb-auth-shell relative flex min-h-dvh flex-col overflow-hidden bg-app font-app text-content">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-4 sm:px-10">
        <div className="flex items-center gap-3">
          <BrandLogo size="md" decorative />

          <span className="text-base font-bold tracking-tight">
            MetaBase
          </span>
        </div>

        {mode === 'locked' && (
          <button
            type="button"
            onClick={() => void logout()}
            disabled={submitting}
            className="inline-flex min-h-9 items-center gap-2 rounded-app-md px-3 text-xs font-medium text-content-secondary transition-colors hover:bg-surface-secondary hover:text-content disabled:opacity-50"
          >
            <LogOut size={17} aria-hidden="true" />
            {text('actions.logout', 'Sign out')}
          </button>
        )}
      </header>

      <main className="flex flex-1 items-center justify-center px-5 py-6">
        <section className="w-full max-w-[400px] mb-panel p-5">
          {mode === 'checking' ? (
            <div
              className="min-h-96"
              aria-hidden="true"
            />
          ) : mode === 'blocked' ? (
            <div className="mb-panel rounded-app-xl border border-line bg-surface p-5 text-center shadow-app-md">
              <div className="mx-auto flex size-12 items-center justify-center rounded-app-lg bg-danger/10 text-danger">
                <LockKeyhole size={28} aria-hidden="true" />
              </div>

              <h1 className="mt-4 text-lg font-bold">
                {text('errors.blocked', 'Access restricted')}
              </h1>

              <p className="mt-3 text-xs leading-6 text-content-secondary">
                {text(
                  'errors.security',
                  'The security state could not be verified.'
                )}
              </p>

              <button
                type="button"
                onClick={retry}
                className="mt-4 min-h-10 rounded-app-md border border-line px-5 text-sm font-medium transition-colors hover:bg-surface-secondary"
              >
                {text('actions.retry', 'Check again')}
              </button>
            </div>
          ) : (
            <div className="text-center">
              <div className="mb-panel mx-auto flex size-14 items-center justify-center rounded-app-xl border border-line bg-surface shadow-app-sm">
                <UserRound
                  size={32}
                  strokeWidth={1.5}
                  className="text-content-secondary"
                  aria-hidden="true"
                />
              </div>

              <h1 className="mt-4 text-xl font-bold">
                {username}
              </h1>

              <p className="mt-2 flex items-center justify-center gap-2 text-xs text-content-muted">
                <LockKeyhole size={14} aria-hidden="true" />
                {text('lock.title', 'Session locked')}
              </p>

              <form
                onSubmit={(event) => void unlock(event)}
                className="mb-panel mt-4 rounded-app-xl border border-line bg-surface p-4 shadow-app-md sm:p-5"
              >
                <label className="block text-start">
                  <span className="mb-2 block text-xs font-semibold text-content-secondary">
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
                      maxLength={512}
                      autoComplete="current-password"
                      dir="ltr"
                      autoFocus
                      required
                      aria-label={text('fields.password', 'Password')}
                      className="h-12 w-full rounded-app-md border border-line bg-field px-4 pe-12 text-sm text-content outline-none transition-colors focus:border-brand focus:ring-2 focus:ring-brand/15"
                    />

                    <button
                      type="button"
                      onClick={() => setVisible((value) => !value)}
                      aria-label={text(
                        'actions.togglePassword',
                        'Show or hide password'
                      )}
                      className="absolute inset-y-0 end-0 flex w-12 items-center justify-center text-content-muted hover:text-content"
                    >
                      {visible
                        ? <EyeOff size={18} aria-hidden="true" />
                        : <Eye size={18} aria-hidden="true" />}
                    </button>
                  </span>
                </label>

                {error && (
                  <p
                    role="alert"
                    className="mt-4 flex items-start gap-2 text-start text-xs leading-6 text-danger"
                  >
                    <AlertCircle
                      size={16}
                      className="mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    {text(
                      `errors.${error}`,
                      'Unable to unlock this session.'
                    )}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    !isAuthUnlockRequest({ password })
                  }
                  className="mt-4 flex min-h-10 w-full items-center justify-center gap-2 rounded-app-md bg-brand px-5 text-sm font-semibold text-on-brand transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {text('actions.unlock', 'Unlock')}
                  <ArrowRight
                    size={18}
                    className="rtl:rotate-180"
                    aria-hidden="true"
                  />
                </button>
              </form>
            </div>
          )}
        </section>
      </main>

      <footer className="px-6 py-4 text-center text-[11px] text-content-muted">
        MetaBase
      </footer>
    </div>
  )
}