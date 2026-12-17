// src/renderer/src/features/registration/RegistrationPage.tsx

import { useCallback, useEffect, useState } from 'react'
import type { FormEvent, InputHTMLAttributes } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import BackupInspectLink from '../backup/components/BackupInspectLink'
import {
  ArrowLeft, ArrowRight, Building2, Check, Eye, EyeOff,
  KeyRound, Languages, LockKeyhole, Monitor, Moon,
  Sun, UserRound, AlertCircle
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import {
  REGISTRATION_LIMITS,
  REGISTRATION_METHODS,
  isRegistrationPassword,
  isRegistrationRequest
} from '../../../../shared/contracts/registration'

import {
  getPasswordStrength
} from '../../../../shared/contracts/auth'
import type {
  RegistrationAvailability,
  RegistrationRequest,
  RegistrationResult
} from '../../../../shared/contracts/registration'
import {
  registerFeatureTranslations,
  setLanguage
} from '../../i18n'
import type { TranslationDictionary } from '../../i18n'
import { useTheme } from '../../theme/theme-provider'
import BrandLogo from '@renderer/components/BrandLogo'

const dictionaries = import.meta.glob<TranslationDictionary>(
  '../../i18n/registration/{fa,ps,en}.ts',
  { eager: true, import: 'default' }
)

const fa = dictionaries['../../i18n/registration/fa.ts']
const ps = dictionaries['../../i18n/registration/ps.ts']
const en = dictionaries['../../i18n/registration/en.ts']

if (fa && ps && en) {
  registerFeatureTranslations('registration', { fa, ps, en })
}

type Step = 0 | 1 | 2
type Availability = 'unknown' | 'open' | 'blocked'
type FieldGroup = keyof RegistrationRequest

const initialForm: RegistrationRequest = {
  organization: { code: '', name: '', legalName: '' },
  branch: { code: 'MAIN', name: '' },
  administrator: { username: '', password: '' },
  device: { displayName: 'Primary workstation' }
}

const inputStyle =
  'h-11 w-full min-w-0 rounded-xl border border-line bg-field px-3.5 text-sm text-content outline-none transition-colors placeholder:text-content-muted focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:opacity-50'

function Field({
  label,
  icon: Icon,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string
  icon: LucideIcon
}): React.JSX.Element {
  return (
    <label className="block min-w-0 space-y-2">
      <span className="flex items-center gap-2 text-xs font-semibold text-content-secondary">
        <Icon size={15} aria-hidden="true" />
        {label}
      </span>
      <input {...props} className={inputStyle} />
    </label>
  )
}

function errorMessage(code: string): string {
  switch (code) {
    case 'INVALID_PAYLOAD': return 'INVALID_PAYLOAD'
    case 'CONFLICT': return 'CONFLICT'
    case 'RATE_LIMITED': return 'RATE_LIMITED'
    case 'ACCESS_DENIED': return 'ACCESS_DENIED'
    default: return 'UNAVAILABLE'
  }
}

export default function RegistrationPage(): React.JSX.Element {
  const navigate = useNavigate()
  const { t, i18n } = useTranslation('registration')
  const { mode, setMode } = useTheme()

  const [step, setStep] = useState<Step>(0)
  const [form, setForm] = useState<RegistrationRequest>(initialForm)
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [availability, setAvailability] = useState<Availability>('unknown')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const text = (key: string, fallback: string): string =>
    t(key, { defaultValue: fallback })

  const language = (
    ['fa', 'ps', 'en'].includes(i18n.language)
      ? i18n.language
      : 'fa'
  ) as 'fa' | 'ps' | 'en'
    const passwordStrength = getPasswordStrength(
    form.administrator.password
  )

  const passwordMeter = passwordStrength === 'empty'
    ? null
    : {
        weak: { width: '33%', color: 'bg-rose-500', value: 33 },
        medium: { width: '66%', color: 'bg-amber-500', value: 66 },
        strong: { width: '100%', color: 'bg-emerald-500', value: 100 }
      }[passwordStrength]

  const strengthNames = {
    fa: { weak: 'ضعیف', medium: 'متوسط', strong: 'قوی' },
    ps: { weak: 'کمزوری', medium: 'منځنی', strong: 'پیاوړی' },
    en: { weak: 'Weak', medium: 'Medium', strong: 'Strong' }
  } as const

  const passwordStrengthLabel = passwordStrength === 'empty'
    ? ''
    : text(
        `strength.${passwordStrength}`,
        strengthNames[language][passwordStrength]
      )

  const passwordStrengthTitle = text(
    'strength.title',
    language === 'fa'
      ? 'قدرت رمز عبور'
      : language === 'ps'
        ? 'د پټنوم ځواک'
        : 'Password strength'
  )
  const checkAvailability = useCallback(async (): Promise<void> => {
    setAvailability('unknown')
    setError(null)

    try {
      const result =
        await window.api.rpc.invoke<RegistrationAvailability>(
          REGISTRATION_METHODS.STATUS,
          null
        )

      if (result.state === 'CLOSED') {
        navigate('/startup', { replace: true })
        return
      }

      setAvailability(
        result.state === 'OPEN' ? 'open' : 'blocked'
      )
    } catch {
      setAvailability('blocked')
    }
  }, [navigate])

  useEffect(() => {
    void checkAvailability()
  }, [checkAvailability])

  function change(
    group: FieldGroup,
    field: string,
    value: string
  ): void {
    setError(null)

    setForm((current) => ({
      ...current,
      [group]: {
        ...current[group],
        [field]: value
      }
    }))
  }

  const companyValid =
    form.organization.name.trim().length >= 2 &&
    /^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(form.organization.code) &&
    form.branch.name.trim().length >= 2 &&
    /^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(form.branch.code)

    const administratorValid =
    /^[a-z][a-z0-9._-]{2,31}$/.test(form.administrator.username) &&
    isRegistrationPassword(form.administrator.password) &&
    form.administrator.password === confirmPassword

  const deviceValid = form.device.displayName.trim().length >= 2

  const canProceed =
    step === 0 ? companyValid :
    step === 1 ? administratorValid :
    deviceValid

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (submitting || availability !== 'open') return

    if (step !== 2) {
      if (canProceed) {
        setStep((step + 1) as Step)
      }
      return
    }

    if (!companyValid || !administratorValid || !deviceValid) {
      setError('INVALID_PAYLOAD')
      return
    }

    const payload: RegistrationRequest = {
      organization: {
        code: form.organization.code,
        name: form.organization.name.trim(),
        ...(form.organization.legalName?.trim()
          ? { legalName: form.organization.legalName.trim() }
          : {})
      },
      branch: {
        code: form.branch.code,
        name: form.branch.name.trim()
      },
      administrator: {
        username: form.administrator.username,
        password: form.administrator.password
      },
      device: {
        displayName: form.device.displayName.trim()
      }
    }

    if (!isRegistrationRequest(payload)) {
      setError('INVALID_PAYLOAD')
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      const result = await window.api.rpc.invoke<RegistrationResult>(
        REGISTRATION_METHODS.CREATE,
        payload
      )

      if (result.state !== 'LICENSE_REQUIRED') {
        throw new Error('UNAVAILABLE')
      }

      setForm({
        ...initialForm,
        administrator: { username: '', password: '' }
      })
      setConfirmPassword('')

      navigate('/license', {
        replace: true,
        state: { registration: result }
      })
    } catch (reason: unknown) {
      const code = reason instanceof Error
        ? errorMessage(reason.message)
        : 'UNAVAILABLE'

      setError(code)

      if (code === 'CONFLICT') {
        void checkAvailability()
      }
    } finally {
      setSubmitting(false)
    }
  }

  const steps = [
    {
      icon: Building2,
      label: text('steps.company', 'Company')
    },
    {
      icon: UserRound,
      label: text('steps.administrator', 'Administrator')
    },
    {
      icon: Monitor,
      label: text('steps.device', 'Device')
    }
  ]

  const StepIcon = steps[step].icon

  return (
    <div className="mb-auth-shell min-h-dvh bg-app font-app text-content">
      <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-5 py-4 sm:px-8 lg:px-12">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandLogo size="md" decorative />
            <div>
              <div className="text-lg font-bold tracking-tight">MetaBase</div>
              <div className="text-[11px] text-content-muted">
                {text('header.setup', 'Initial setup')}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
              <BackupInspectLink entry="registration"/>
            <label className="flex h-10 items-center gap-2 rounded-app-md border border-line bg-surface px-3">
              <Languages size={16} aria-hidden="true" />
              <select
                value={language}
                aria-label={text('controls.language', 'Language')}
                onChange={(event) => {
                  void setLanguage(
                    event.target.value as 'fa' | 'ps' | 'en'
                  ).catch(() => setError('SETTINGS'))
                }}
                className="max-w-23 bg-transparent text-xs outline-none"
              >
                <option value="fa">دری</option>
                <option value="ps">پښتو</option>
                <option value="en">English</option>
              </select>
            </label>

            <label className="flex h-10 items-center gap-2 rounded-app-md border border-line bg-surface px-3">
              {mode === 'dark'
                ? <Moon size={16} aria-hidden="true" />
                : <Sun size={16} aria-hidden="true" />}
              <select
                value={mode}
                aria-label={text('controls.theme', 'Appearance')}
                onChange={(event) => {
                  const next = event.target.value

                  if (
                    next === 'light' ||
                    next === 'dark' ||
                    next === 'system'
                  ) {
                    void setMode(next).catch(() => setError('SETTINGS'))
                  }
                }}
                className="max-w-22 bg-transparent text-xs outline-none"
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

        <main className="grid flex-1 items-center gap-10 py-6 lg:grid-cols-[.8fr_1.2fr] lg:gap-8">
          <section className="max-w-md">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand">
              <LockKeyhole size={14} aria-hidden="true" />
              {text('hero.badge', 'Secure setup')}
            </div>

            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {text('hero.title', 'Create your workspace')}
            </h1>

            <p className="mt-4 text-sm leading-7 text-content-secondary">
              {text(
                'hero.description',
                'Set up your company, administrator and first device.'
              )}
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {steps.map((item, index) => {
                const Icon = item.icon

                return (
                  <div
                    key={item.label}
                    aria-current={step === index ? 'step' : undefined}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-medium ${
                      step === index
                        ? 'border-brand/30 bg-brand-soft text-brand'
                        : 'border-line bg-surface text-content-muted'
                    }`}
                  >
                    {index < step
                      ? <Check size={15} aria-hidden="true" />
                      : <Icon size={15} aria-hidden="true" />}
                    {item.label}
                  </div>
                )
              })}
            </div>
          </section>

          <section className="mb-panel min-w-0 rounded-app-xl border border-line bg-surface p-4 shadow-app-md sm:p-9">
            {availability === 'blocked' ? (
              <div className="flex min-h-72 flex-col items-center justify-center gap-3 text-center">
                <AlertCircle size={32} className="text-danger" />
                <h2 className="text-lg font-semibold">
                  {text('errors.blocked', 'Setup unavailable')}
                </h2>
                <button
                  type="button"
                  onClick={() => void checkAvailability()}
                  className="rounded-app-md border border-line px-5 py-2.5 text-sm hover:bg-surface-secondary"
                >
                  {text('actions.retry', 'Try again')}
                </button>
              </div>
            ) : availability === 'unknown' ? (
              <div className="min-h-72" aria-hidden="true" />
            ) : (
              <form onSubmit={(event) => void submit(event)}>
                <div className="mb-4 flex items-center gap-3">
                  <div className="flex size-11 items-center justify-center rounded-app-md bg-brand-soft text-brand">
                    <StepIcon size={21} aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-xs text-content-muted">
                      {step + 1} / 3
                    </div>
                    <h2 className="text-xl font-bold">
                      {steps[step].label}
                    </h2>
                  </div>
                </div>

                {step === 0 && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <Field
                        icon={Building2}
                        label={text('fields.companyName', 'Company name')}
                        value={form.organization.name}
                        maxLength={120}
                        required
                        autoFocus
                        onChange={(e) =>
                          change('organization', 'name', e.target.value)
                        }
                      />
                    </div>

                    <Field
                      icon={Building2}
                      label={text('fields.companyCode', 'Company code')}
                      value={form.organization.code}
                      maxLength={32}
                      required
                      dir="ltr"
                      onChange={(e) =>
                        change(
                          'organization',
                          'code',
                          e.target.value.toUpperCase()
                        )
                      }
                    />

                    <Field
                      icon={Building2}
                      label={text('fields.legalName', 'Legal name (optional)')}
                      value={form.organization.legalName ?? ''}
                      maxLength={120}
                      onChange={(e) =>
                        change('organization', 'legalName', e.target.value)
                      }
                    />

                    <Field
                      icon={Building2}
                      label={text('fields.branchName', 'First branch')}
                      value={form.branch.name}
                      maxLength={120}
                      required
                      onChange={(e) =>
                        change('branch', 'name', e.target.value)
                      }
                    />

                    <Field
                      icon={Building2}
                      label={text('fields.branchCode', 'Branch code')}
                      value={form.branch.code}
                      maxLength={32}
                      required
                      dir="ltr"
                      onChange={(e) =>
                        change(
                          'branch',
                          'code',
                          e.target.value.toUpperCase()
                        )
                      }
                    />
                  </div>
                )}

                {step === 1 && (
                  <div className="space-y-3">
                    <Field
                      icon={UserRound}
                      label={text('fields.username', 'Username')}
                      value={form.administrator.username}
                      minLength={3}
                      maxLength={32}
                      autoComplete="username"
                      dir="ltr"
                      required
                      autoFocus
                      onChange={(e) =>
                        change(
                          'administrator',
                          'username',
                          e.target.value.toLowerCase()
                        )
                      }
                    />

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="relative">
                        <Field
                          icon={LockKeyhole}
                          label={text('fields.password', 'Password')}
                          type={showPassword ? 'text' : 'password'}
                          value={form.administrator.password}
                          minLength={REGISTRATION_LIMITS.passwordMin}
                          maxLength={REGISTRATION_LIMITS.passwordMax}
                          autoComplete="new-password"
                          required
                          onChange={(e) =>
                            change(
                              'administrator',
                              'password',
                              e.target.value
                            )
                          }
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={text('actions.togglePassword', 'Show or hide password')}
                          className="absolute bottom-3 end-3 text-content-muted hover:text-content"
                        >
                          {showPassword
                            ? <EyeOff size={18} />
                            : <Eye size={18} />}
                        </button>
                      </div>

                      <Field
                        icon={LockKeyhole}
                        label={text('fields.confirmPassword', 'Confirm password')}
                        type="password"
                        value={confirmPassword}
                        minLength={REGISTRATION_LIMITS.passwordMin}
                        maxLength={REGISTRATION_LIMITS.passwordMax}
                        autoComplete="new-password"
                        required
                        onChange={(e) => setConfirmPassword(e.target.value)}
                      />
                    </div>

                                       {passwordMeter && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="text-content-muted">
                            {passwordStrengthTitle}
                          </span>

                          <span
                            className="font-semibold text-content-secondary"
                            aria-live="polite"
                          >
                            {passwordStrengthLabel}
                          </span>
                        </div>

                        <div
                          role="progressbar"
                          aria-label={passwordStrengthTitle}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={passwordMeter.value}
                          className="h-2 overflow-hidden rounded-full bg-line"
                        >
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${passwordMeter.color}`}
                            style={{ width: passwordMeter.width }}
                          />
                        </div>
                      </div>
                    )}

                    <p className="text-xs text-content-muted">
                      {text(
                        'hints.passwordEight',
                        language === 'fa'
                          ? 'حداقل ۸ کاراکتر؛ قدرت رمز فقط یک راهنماست.'
                          : language === 'ps'
                            ? 'لږ تر لږه ۸ توري؛ د پټنوم ځواک یوازې لارښود دی.'
                            : 'At least 8 characters. Password strength is advisory.'
                      )}
                    </p>
                  </div>
                )}

                {step === 2 && (
                  <div className="space-y-4">
                    <Field
                      icon={Monitor}
                      label={text('fields.deviceName', 'Device name')}
                      value={form.device.displayName}
                      maxLength={120}
                      required
                      autoFocus
                      onChange={(e) =>
                        change('device', 'displayName', e.target.value)
                      }
                    />

                    <div className="flex items-start gap-3 rounded-app-md border border-line bg-surface-secondary p-4">
                      <KeyRound
                        size={19}
                        className="mt-0.5 shrink-0 text-brand"
                        aria-hidden="true"
                      />
                      <p className="text-xs leading-6 text-content-secondary">
                        {text(
                          'hints.license',
                          'After registration, activate your offline license before signing in.'
                        )}
                      </p>
                    </div>

                    <div className="space-y-2 rounded-app-md border border-line p-4 text-xs text-content-secondary">
                      <p>{form.organization.name}</p>
                      <p>{form.branch.name}</p>
                      <p dir="ltr" className="text-start">
                        @{form.administrator.username}
                      </p>
                    </div>
                  </div>
                )}

                {error && (
                  <div role="alert" className="mt-5 flex items-start gap-2 text-xs text-danger">
                    <AlertCircle size={16} aria-hidden="true" />
                    {text(`errors.${error}`, 'Unable to complete this action.')}
                  </div>
                )}

                <div className="mt-4 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={step === 0 || submitting}
                    onClick={() => setStep((step - 1) as Step)}
                    className="inline-flex items-center gap-2 rounded-app-md border border-line px-4 py-3 text-sm disabled:invisible hover:bg-surface-secondary"
                  >
                    <ArrowLeft
                      size={16}
                      className="rtl:rotate-180"
                      aria-hidden="true"
                    />
                    {text('actions.back', 'Back')}
                  </button>

                  <button
                    type="submit"
                    disabled={!canProceed || submitting}
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-app-md bg-brand px-6 py-3 text-sm font-semibold text-on-brand transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {step === 2
                      ? text('actions.create', 'Create workspace')
                      : text('actions.next', 'Continue')}
                    <ArrowRight
                      size={17}
                      className="rtl:rotate-180"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </form>
            )}
          </section>
        </main>

        <footer className="border-t border-line py-3 text-center text-xs text-content-muted">
          MetaBase
        </footer>
      </div>
    </div>
  )
}