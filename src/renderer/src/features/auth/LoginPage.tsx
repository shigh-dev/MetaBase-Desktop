// src/renderer/src/features/auth/LoginPage.tsx

import { memo, useEffect, useReducer, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'
import BackupInspectLink from '../backup/components/BackupInspectLink'
import { useTranslation } from 'react-i18next'
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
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
import PasswordRecoveryFlow from '../password-recovery/PasswordRecoveryFlow'
import { ensureRecoveryTranslations, RECOVERY_NS } from '../password-recovery/translations'

type PageMode =
  | 'checking'
  | 'login'
  | 'change-password'
  | 'recover-password'
  | 'blocked'

interface StartupDecision {
  state:
    | 'REGISTRATION_REQUIRED'
    | 'LICENSE_REQUIRED'
    | 'LOGIN_REQUIRED'
    | 'BLOCKED'
}

const inputClass =
  'h-[54px] w-full rounded-app-md border border-line bg-field py-3 pl-12 text-sm text-content outline-none transition-colors placeholder:text-content-muted focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:cursor-not-allowed disabled:opacity-50'

const submitClass =
  'mt-7 flex min-h-[54px] w-full items-center justify-center gap-3 rounded-app-md bg-brand px-5 text-sm font-semibold text-on-brand transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50'

const controlClass =
  'inline-flex h-11 items-center justify-center gap-2 rounded-app-md border border-line bg-surface text-sm font-medium text-content-secondary transition-colors hover:bg-surface-secondary hover:text-content disabled:cursor-wait disabled:opacity-60'

const SLIDE_INTERVAL_MS = 5_000
const SLIDE_FADE_MS = 450
const SLIDE_LOAD_TIMEOUT_MS = 10_000

const slideAssets = import.meta.glob<string>(
  '../../../../../resources/loginPage/slider{1,2,3,4,5,6}.png',
  { eager: true, query: '?url', import: 'default' }
)

const slides = Object.entries(slideAssets)
  .sort(([left], [right]) => left.localeCompare(right))
  .map(([, url]) => url)

const COPY = {
  fa: {
    checking: 'در حال بررسی وضعیت برنامه',
    signingIn: 'در حال ورود',
    changing: 'در حال تغییر رمز عبور',
    username: 'نام کاربری خود را وارد کنید',
    password: 'رمز عبور خود را وارد کنید',
    gallery: 'تصاویر معرفی برنامه'
  },
  ps: {
    checking: 'د پروګرام حالت کتل کېږي',
    signingIn: 'ننوتل روان دي',
    changing: 'پټنوم بدلېږي',
    username: 'خپل کارن نوم ولیکئ',
    password: 'خپل پټنوم ولیکئ',
    gallery: 'د پروګرام انځورونه'
  },
  en: {
    checking: 'Checking application status',
    signingIn: 'Signing in',
    changing: 'Updating password',
    username: 'Enter your username',
    password: 'Enter your password',
    gallery: 'Product gallery'
  }
} as const

type LoginCopy = (typeof COPY)[keyof typeof COPY]

interface SlideState {
  active: number | null
  pending: number | null
  ready: boolean
  failed: number[]
}

type SlideAction =
  | { type: 'select'; index: number }
  | { type: 'loaded'; index: number }
  | { type: 'commit'; index: number }
  | { type: 'failed'; index: number }

function nextSlide(from: number, failed: number[], count: number): number | null {
  for (let step = 1; step <= count; step += 1) {
    const index = (from + step) % count
    if (index !== from && !failed.includes(index)) return index
  }
  return null
}

function slideReducer(state: SlideState, action: SlideAction): SlideState {
  const index = action.index

  switch (action.type) {
    case 'select':
      if (index < 0 || index >= slides.length || state.pending !== null || index === state.active || state.failed.includes(index)) return state
      return { ...state, pending: index, ready: false }
    case 'loaded':
      if (state.pending !== index || state.ready) return state
      if (state.active === null) return { ...state, active: index, pending: null, ready: false }
      return { ...state, ready: true }
    case 'commit':
      if (state.pending !== index || !state.ready) return state
      return { ...state, active: index, pending: null, ready: false }
    case 'failed': {
      if (state.pending !== index && state.active !== index) return state
      const failed = state.failed.includes(index) ? state.failed : [...state.failed, index]
      const active = state.active === index ? null : state.active
      if (state.pending !== null && state.pending !== index) {
        return { ...state, active, failed }
      }
      return {
        active,
        pending: active === null ? nextSlide(index, failed, slides.length) : null,
        ready: false,
        failed
      }
    }
  }
}

function useMediaMatch(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)

  useEffect(() => {
    const media = window.matchMedia(query)
    const update = (): void => setMatches(media.matches)
    media.addEventListener('change', update)
    update()
    return () => media.removeEventListener('change', update)
  }, [query])

  return matches
}

function LoadingBars(): React.JSX.Element {
  return (
    <span dir="ltr" className="inline-flex h-5 items-center gap-1" aria-hidden="true">
      {[0, 1, 2].map((index) => (
        <span key={index} className="h-4 w-1 rounded-full bg-current motion-safe:animate-pulse" style={{ animationDelay: `${index * 160}ms`, animationDuration: '900ms' }} />
      ))}
    </span>
  )
}

const LoginSlider = memo(function LoginSlider({
  copy,
  running
}: {
  copy: LoginCopy
  running: boolean
}): React.JSX.Element {
  const reducedMotion = useMediaMatch('(prefers-reduced-motion: reduce)')
  const [visible, setVisible] = useState(() => !document.hidden && document.hasFocus())
  const [hovered, setHovered] = useState(false)
  const [state, dispatch] = useReducer(slideReducer, {
    active: null,
    pending: slides.length > 0 ? 0 : null,
    ready: false,
    failed: []
  })

  const { active, pending, ready, failed } = state
  const canRotate = slides.length - failed.length > 1
  const autoPlay = running && visible && !hovered && !reducedMotion

  useEffect(() => {
    const update = (): void => setVisible(!document.hidden && document.hasFocus())
    document.addEventListener('visibilitychange', update)
    window.addEventListener('focus', update)
    window.addEventListener('blur', update)
    update()
    return () => {
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('focus', update)
      window.removeEventListener('blur', update)
    }
  }, [])

  useEffect(() => {
    if (pending === null) return
    const timer = window.setTimeout(() => {
      dispatch({ type: ready ? 'commit' : 'failed', index: pending })
    }, ready ? (reducedMotion ? 0 : SLIDE_FADE_MS) : SLIDE_LOAD_TIMEOUT_MS)
    return () => window.clearTimeout(timer)
  }, [pending, ready, reducedMotion])

  useEffect(() => {
    if (!autoPlay || !canRotate || active === null || pending !== null) return
    const next = nextSlide(active, failed, slides.length)
    if (next === null) return
    const timer = window.setTimeout(() => dispatch({ type: 'select', index: next }), SLIDE_INTERVAL_MS)
    return () => window.clearTimeout(timer)
  }, [active, pending, failed, autoPlay, canRotate])

  const layers = [active, pending].filter((index): index is number => index !== null)

  return (
    <aside
      aria-label={copy.gallery}
      className="relative isolate my-3 w-3/4 min-h-0 min-w-0 self-stretch justify-self-center overflow-hidden rounded-app-md"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {layers.map((index) => (
        <img
          key={index}
          src={slides[index]}
          alt=""
          aria-hidden="true"
          draggable={false}
          decoding="async"
          onLoad={() => dispatch({ type: 'loaded', index })}
          onError={() => dispatch({ type: 'failed', index })}
          className={`pointer-events-none absolute inset-0 h-full w-full select-none object-cover motion-safe:transition-opacity motion-safe:duration-[450ms] motion-safe:ease-out ${index === active || ready ? 'opacity-100' : 'opacity-0'}`}
        />
      ))}

    </aside>
  )
})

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
  const { t: recoveryText } = useTranslation(RECOVERY_NS)
  const { resolved: resolvedTheme, setMode } = useTheme()
  const wideLayout = useMediaMatch('(min-width: 1024px)')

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
  const [recoverySaved, setRecoverySaved] = useState(false)
  const [languageOpen, setLanguageOpen] = useState(false)
  const [settingsPending, setSettingsPending] = useState(false)
  const languageRoot = useRef<HTMLDivElement>(null)
  const languageTrigger = useRef<HTMLButtonElement>(null)

  const text = (key: string, fallback: string): string =>
    t(key, { defaultValue: fallback })

  const language = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'

  const copy = COPY[language]

  const languageOptions = [
    { value: 'fa', label: 'دری' },
    { value: 'ps', label: 'پښتو' },
    { value: 'en', label: 'English' }
  ] as const

  useEffect(() => {
    if (!languageOpen) return
    const onPointerDown = (event: PointerEvent): void => {
      if (event.target instanceof Node && !languageRoot.current?.contains(event.target)) {
        setLanguageOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [languageOpen])

  async function chooseLanguage(next: 'fa' | 'ps' | 'en'): Promise<void> {
    setLanguageOpen(false)
    languageTrigger.current?.focus()
    if (next === language || settingsPending) return
    setSettingsPending(true)
    try {
      await setLanguage(next)
    } catch {
      setError('SETTINGS')
    } finally {
      setSettingsPending(false)
    }
  }

  async function toggleTheme(): Promise<void> {
    if (settingsPending) return
    setLanguageOpen(false)
    setSettingsPending(true)
    try {
      await setMode(resolvedTheme === 'dark' ? 'light' : 'dark')
    } catch {
      setError('SETTINGS')
    } finally {
      setSettingsPending(false)
    }
  }

  useEffect(() => {
    ensureAuthTranslations()
    ensureRecoveryTranslations()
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
    setRecoverySaved(false)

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
    <div
      dir={language === 'en' ? 'ltr' : 'rtl'}
      className="mb-auth-shell min-h-dvh bg-app font-app text-content"
    >
      <main className={`grid min-h-dvh grid-cols-1 ${mode === 'recover-password' ? '' : 'lg:grid-cols-[1.08fr_.92fr]'}`}>
        <section className="flex min-h-dvh min-w-0 flex-col px-5 py-3.5 sm:px-9 sm:py-7 lg:px-10">
          <header className={`flex flex-wrap items-center gap-3 ${mode === 'recover-password' ? 'justify-end' : 'justify-between'}`}>
            {mode !== 'recover-password' && <div className="flex min-w-0 items-center gap-3">
              <BrandLogo size="lg" decorative className="size-10! sm:size-12!" />
              <h1 dir="ltr" className="text-xl font-bold tracking-tight sm:text-2xl">MetaBase</h1>
            </div>}

            <div className="flex flex-wrap items-center gap-2">
              {mode !== 'recover-password' && <BackupInspectLink entry="login"/>}
              <div
                ref={languageRoot}
                className="relative z-20"
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && languageOpen) {
                    event.preventDefault()
                    setLanguageOpen(false)
                    languageTrigger.current?.focus()
                  }
                }}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setLanguageOpen(false)
                }}
              >
                <button
                  ref={languageTrigger}
                  type="button"
                  aria-label={`${text('controls.language', 'Language')}: ${languageOptions.find((option) => option.value === language)?.label ?? language}`}
                  aria-expanded={languageOpen}
                  aria-controls={languageOpen ? 'login-language-options' : undefined}
                  aria-disabled={settingsPending}
                  onClick={() => {
                    if (!settingsPending) setLanguageOpen((value) => !value)
                  }}
                  className={`${controlClass} px-3`}
                >
                  <Languages size={17} aria-hidden="true" />
                  <span>{languageOptions.find((option) => option.value === language)?.label}</span>
                  <ChevronDown size={14} aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${languageOpen ? 'rotate-180' : ''}`} />
                </button>

                {languageOpen && (
                  <div
                    id="login-language-options"
                    role="group"
                    aria-label={text('controls.language', 'Language')}
                    className="absolute end-0 top-full mt-2 w-44 rounded-app-lg border border-white/70 bg-white/85 p-1.5 shadow-lg backdrop-blur-md dark:border-white/10 dark:bg-[#18181b]/90"
                  >
                    {languageOptions.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        lang={option.value}
                        aria-pressed={language === option.value}
                        onClick={() => void chooseLanguage(option.value)}
                        className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3 text-start text-sm transition-colors ${language === option.value ? 'bg-black/5 font-semibold text-content dark:bg-white/10' : 'text-content-secondary hover:bg-black/5 hover:text-content dark:hover:bg-white/10'}`}
                      >
                        <span dir="auto">{option.label}</span>
                        {language === option.value && <Check size={16} aria-hidden="true" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={settingsPending}
                aria-label={resolvedTheme === 'dark' ? text('controls.light', 'Light') : text('controls.dark', 'Dark')}
                title={resolvedTheme === 'dark' ? text('controls.light', 'Light') : text('controls.dark', 'Dark')}
                onClick={() => void toggleTheme()}
                className={`${controlClass} w-11 px-0`}
              >
                {resolvedTheme === 'dark'
                  ? <Moon size={20} aria-hidden="true" />
                  : <Sun size={20} aria-hidden="true" />}
              </button>
            </div>
          </header>

          <div className="flex flex-1 items-center justify-center py-5 sm:py-12">
            <div className="mb-panel w-full max-w-[420px] rounded-app-xl border border-line bg-surface p-4 shadow-app-md sm:p-9 dark:shadow-none">
              {mode === 'checking' ? (
                <div role="status" aria-label={copy.checking} className="flex min-h-36 items-center justify-center text-content-secondary">
                  <LoadingBars />
                </div>
              ) : mode === 'blocked' ? (
                <div className="flex min-h-56 flex-col items-center justify-center gap-3 text-center">
                  <div className="flex size-12 items-center justify-center rounded-app-lg bg-danger/10 text-danger">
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
                    className="min-h-10 rounded-app-md border border-line px-5 text-sm font-medium transition-colors hover:bg-surface-secondary"
                  >
                    {text('actions.retry', 'Check again')}
                  </button>
                </div>
              ) : mode === 'recover-password' ? (
                <PasswordRecoveryFlow
                  onBack={() => { setError(null); setPageMode('login') }}
                  onComplete={(ownerUsername) => {
                    setUsername(ownerUsername)
                    setPassword('')
                    setVisible(false)
                    setError(null)
                    setRecoverySaved(true)
                    setPageMode('login')
                  }}
                />
              ) : mode === 'login' ? (
                <form onSubmit={(event) => void login(event)} noValidate aria-busy={submitting}>
                  <div className="mb-4">
                    <div className="mb-3 flex size-12 items-center justify-center rounded-app-lg border border-line bg-surface-secondary text-content" aria-hidden="true">
                      <ShieldCheck size={24} strokeWidth={1.7} />
                    </div>
                    <h2 className="text-[30px] font-semibold leading-tight tracking-tight sm:text-[32px]">
                      {text('login.title', 'Sign in')}
                    </h2>

                    <p className="mt-3 text-sm leading-6 text-content-secondary">
                      {text(
                        'login.description',
                        'Enter your account credentials.'
                      )}
                    </p>
                  </div>

                  <div className="space-y-3">
                    <label className="block space-y-2">
                      <span className="flex items-center gap-2 text-sm font-medium text-content">
                        {text('fields.username', 'Username')}
                      </span>

                      <span dir="ltr" className="group relative block">
                        <UserRound size={19} strokeWidth={1.7} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-content-muted group-focus-within:text-content" />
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
                          disabled={submitting}
                          placeholder={copy.username}
                          required
                          className={`${inputClass} pr-4`}
                        />
                      </span>
                    </label>

                    <label className="block space-y-2">
                      <span className="flex items-center gap-2 text-sm font-medium text-content">
                        {text('fields.password', 'Password')}
                      </span>

                      <span dir="ltr" className="group relative block">
                        <LockKeyhole size={19} strokeWidth={1.7} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-content-muted group-focus-within:text-content" />
                        <input
                          type={visible ? 'text' : 'password'}
                          value={password}
                          onChange={(event) => {
                            setPassword(event.target.value)
                            setError(null)
                          }}
                          autoComplete="current-password"
                          maxLength={512}
                          disabled={submitting}
                          placeholder={copy.password}
                          dir="ltr"
                          required
                          className={`${inputClass} pr-14`}
                        />

                        <button
                          type="button"
                          disabled={submitting}
                          aria-pressed={visible}
                          onClick={() => setVisible((value) => !value)}
                          aria-label={text(
                            'actions.togglePassword',
                            'Show or hide password'
                          )}
                          className="absolute inset-y-1 right-1 flex w-11 items-center justify-center rounded-lg text-content-muted transition-colors hover:bg-surface-secondary hover:text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
                        >
                          {visible
                            ? <EyeOff size={18} aria-hidden="true" />
                            : <Eye size={18} aria-hidden="true" />}
                        </button>
                      </span>
                    </label>
                  </div>

                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setPassword('')
                        setVisible(false)
                        setError(null)
                        setRecoverySaved(false)
                        setPageMode('recover-password')
                      }}
                      className="rounded-app-md py-1 text-sm font-medium text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
                    >
                      {recoveryText('forgot')}
                    </button>
                  </div>

                  {recoverySaved && (
                    <p role="status" className="mt-3 flex items-center gap-2 text-sm text-brand">
                      <Check size={17} aria-hidden="true" />{recoveryText('saved')}
                    </p>
                  )}

                  {error && (
                    <div role="alert" className="mt-5 flex items-start gap-3 rounded-app-md border border-danger/20 bg-danger/5 px-3.5 py-3 text-xs leading-6 text-danger">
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
                    className={submitClass}
                  >
                    <span>{submitting ? copy.signingIn : text('actions.login', 'Sign in')}</span>
                    {submitting ? <LoadingBars /> : <ArrowRight size={19} strokeWidth={1.8} className="rtl:rotate-180" aria-hidden="true" />}
                  </button>
                </form>
              ) : (
                <form
                  onSubmit={(event) => void changePassword(event)}
                  noValidate
                  aria-busy={submitting}
                >
                  <div className="mb-4">
                    <div className="mb-3 flex size-12 items-center justify-center rounded-app-lg border border-line bg-surface-secondary text-content" aria-hidden="true">
                      <KeyRound size={24} strokeWidth={1.7} />
                    </div>
                    <h2 className="text-2xl font-semibold tracking-tight">
                      {text('password.title', 'Change password')}
                    </h2>

                    <p className="mt-2 text-sm leading-6 text-content-secondary">
                      {text(
                        'password.description',
                        'Update your password to continue.'
                      )}
                    </p>
                  </div>

                  <div className="space-y-3">
                    <label className="block space-y-2">
                      <span className="text-sm font-medium text-content">
                        {text('fields.currentPassword', 'Current password')}
                      </span>
                      <span dir="ltr" className="group relative block">
                        <LockKeyhole size={19} strokeWidth={1.7} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-content-muted group-focus-within:text-content" />
                        <input
                          type="password"
                          value={currentPassword}
                          onChange={(e) => {
                            setCurrentPassword(e.target.value)
                            setError(null)
                          }}
                          autoComplete="current-password"
                          maxLength={512}
                          disabled={submitting}
                          dir="ltr"
                          required
                          className={`${inputClass} pr-4`}
                        />
                      </span>
                    </label>

                    <label className="block space-y-2">
                      <span className="text-sm font-medium text-content">
                        {text('fields.newPassword', 'New password')}
                      </span>
                      <span dir="ltr" className="group relative block">
                        <KeyRound size={19} strokeWidth={1.7} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-content-muted group-focus-within:text-content" />
                        <input
                          type="password"
                          value={newPassword}
                          onChange={(e) => {
                            setNewPassword(e.target.value)
                            setError(null)
                          }}
                          autoComplete="new-password"
                          disabled={submitting}
                          dir="ltr"
                          minLength={8}
                          maxLength={128}
                          required
                          className={`${inputClass} pr-4`}
                        />
                      </span>
                    </label>

                    <label className="block space-y-2">
                      <span className="text-sm font-medium text-content">
                        {text('fields.confirmPassword', 'Confirm password')}
                      </span>
                      <span dir="ltr" className="group relative block">
                        <ShieldCheck size={19} strokeWidth={1.7} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-content-muted group-focus-within:text-content" />
                        <input
                          type="password"
                          value={confirmPassword}
                          maxLength={128}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value)
                            setError(null)
                          }}
                          autoComplete="new-password"
                          disabled={submitting}
                          dir="ltr"
                          required
                          className={`${inputClass} pr-4`}
                        />
                      </span>
                    </label>
                  </div>

                  {error && (
                    <p role="alert" className="mt-5 flex items-start gap-3 rounded-app-md border border-danger/20 bg-danger/5 px-3.5 py-3 text-xs leading-6 text-danger">
                      <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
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
                    className={submitClass}
                  >
                    {submitting ? <LoadingBars /> : <Check size={17} aria-hidden="true" />}
                    {submitting ? copy.changing : text('actions.changePassword', 'Update password')}
                  </button>
                </form>
              )}
              {error === 'SETTINGS' && (mode === 'checking' || mode === 'blocked') && (
                <p role="alert" className="mt-4 text-sm text-danger">{text('errors.SETTINGS', 'Unable to update settings.')}</p>
              )}
            </div>
          </div>

        </section>

        {wideLayout && mode !== 'recover-password' && (
          mode === 'login' || mode === 'change-password' ? (
            <LoginSlider copy={copy} running={mode === 'login' && !submitting} />
          ) : (
            <div aria-hidden="true" />
          )
        )}
      </main>
    </div>
  )
}
