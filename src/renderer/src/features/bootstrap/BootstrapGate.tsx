// src/renderer/src/features/bootstrap/BootstrapGate.tsx

// src/renderer/src/features/bootstrap/BootstrapGate.tsx

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertCircle,
  ArrowUpLeftFromCircle,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Globe2,
  Languages,
  Layers3,
  LoaderCircle,
  LockKeyhole,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  WifiOff
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { BootstrapStatus } from '../../../../shared/contracts/bootstrap'
import {
  registerFeatureTranslations,
  setLanguage
} from '../../i18n'
import type { Language } from '../../i18n'
import { useTheme } from '../../theme/theme-provider'
import fa from '../../i18n/bootstrap/fa'
import ps from '../../i18n/bootstrap/ps'
import en from '../../i18n/bootstrap/en'

type ViewState =
  | BootstrapStatus['state']
  | 'LOADING'
  | 'REQUEST_FAILED'

type SettingName = 'language' | 'theme'

interface StateAppearance {
  icon: LucideIcon
  iconClass: string
  badgeClass: string
  dotClass: string
}

const STATE_APPEARANCE: Record<ViewState, StateAppearance> = {
  LOADING: {
    icon: LoaderCircle,
    iconClass: 'bg-brand-soft text-brand',
    badgeClass: 'border-brand/20 bg-brand-soft text-brand',
    dotClass: 'bg-brand'
  },
  SETUP_REQUIRED: {
    icon: Building2,
    iconClass: 'bg-brand-soft text-brand',
    badgeClass: 'border-brand/20 bg-brand-soft text-brand',
    dotClass: 'bg-brand'
  },
  DEVICE_ENROLLMENT_REQUIRED: {
    icon: Monitor,
    iconClass: 'bg-amber-500/10 text-warning',
    badgeClass: 'border-amber-500/20 bg-amber-500/10 text-warning',
    dotClass: 'bg-warning'
  },
  LOGIN_REQUIRED: {
    icon: LockKeyhole,
    iconClass: 'bg-brand-soft text-brand',
    badgeClass: 'border-brand/20 bg-brand-soft text-brand',
    dotClass: 'bg-brand'
  },
  APP_READY: {
    icon: CheckCircle2,
    iconClass: 'bg-emerald-500/10 text-success',
    badgeClass: 'border-emerald-500/20 bg-emerald-500/10 text-success',
    dotClass: 'bg-success'
  },
  BLOCKED: {
    icon: AlertCircle,
    iconClass: 'bg-red-500/10 text-danger',
    badgeClass: 'border-red-500/20 bg-red-500/10 text-danger',
    dotClass: 'bg-danger'
  },
  REQUEST_FAILED: {
    icon: AlertCircle,
    iconClass: 'bg-red-500/10 text-danger',
    badgeClass: 'border-red-500/20 bg-red-500/10 text-danger',
    dotClass: 'bg-danger'
  }
}

function isLanguage(value: string): value is Language {
  return value === 'fa' || value === 'ps' || value === 'en'
}

function formatDate(
  value: string | undefined,
  language: Language
): string | null {
  if (!value) return null

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return null

  try {
    return new Intl.DateTimeFormat(language, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date)
  } catch {
    return null
  }
}

export function BootstrapGate(): React.JSX.Element {
  const { t, i18n } = useTranslation('bootstrap')
  const { mode, setMode } = useTheme()

  const [translationsReady, setTranslationsReady] = useState(false)
  const [status, setStatus] = useState<BootstrapStatus | null>(null)
  const [checking, setChecking] = useState(true)
  const [requestFailed, setRequestFailed] = useState(false)

  const [pendingSetting, setPendingSetting] = useState<SettingName | null>(null)
  const [settingError, setSettingError] = useState<SettingName | null>(null)

  const requestSequence = useRef(0)

  const currentLanguage: Language = isLanguage(i18n.language)
    ? i18n.language
    : 'fa'

  const checkStatus = useCallback(async (): Promise<void> => {
    const requestId = ++requestSequence.current

    setChecking(true)
    setRequestFailed(false)

    try {
      const result = await window.api.bootstrap.getStatus()

      if (requestId !== requestSequence.current) return

      setStatus(result)
    } catch (error: unknown) {
      if (requestId !== requestSequence.current) return

      console.error('[MetaBase] Bootstrap status failed:', error)

      setStatus(null)
      setRequestFailed(true)
    } finally {
      if (requestId === requestSequence.current) {
        setChecking(false)
      }
    }
  }, [])

  useEffect(() => {
    registerFeatureTranslations('bootstrap', { fa, ps, en })
    setTranslationsReady(true)

    void checkStatus()

    return () => {
      requestSequence.current += 1
    }
  }, [checkStatus])

  const viewState: ViewState = checking
    ? 'LOADING'
    : requestFailed
      ? 'REQUEST_FAILED'
      : status?.state ?? 'REQUEST_FAILED'

  const appearance = STATE_APPEARANCE[viewState]
  const StatusIcon = appearance.icon

  const ThemeIcon =
    mode === 'light' ? Sun : mode === 'dark' ? Moon : Monitor

  const checkedAt = useMemo(
    () => formatDate(status?.checkedAt, currentLanguage),
    [status?.checkedAt, currentLanguage]
  )

  function handleLanguageChange(
    event: ChangeEvent<HTMLSelectElement>
  ): void {
    const language = event.currentTarget.value

    if (!isLanguage(language) || pendingSetting) return

    setPendingSetting('language')
    setSettingError(null)

    void setLanguage(language)
      .catch((error: unknown) => {
        console.error('[MetaBase] Language update failed:', error)
        setSettingError('language')
      })
      .finally(() => {
        setPendingSetting(null)
      })
  }

  function handleThemeChange(
    event: ChangeEvent<HTMLSelectElement>
  ): void {
    const nextMode = event.currentTarget.value

    if (
      pendingSetting ||
      (nextMode !== 'light' &&
        nextMode !== 'dark' &&
        nextMode !== 'system')
    ) {
      return
    }

    setPendingSetting('theme')
    setSettingError(null)

    void setMode(nextMode)
      .catch((error: unknown) => {
        console.error('[MetaBase] Theme update failed:', error)
        setSettingError('theme')
      })
      .finally(() => {
        setPendingSetting(null)
      })
  }

  if (!translationsReady) {
    return (
      <div
        className="mb-auth-shell flex min-h-dvh items-center justify-center bg-app text-brand"
        role="status"
        aria-label="MetaBase"
      >
        <div className="flex items-center gap-3">
          <LoaderCircle
            className="size-7 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          <span className="text-xl font-bold tracking-tight">
            MetaBase
          </span>
        </div>
      </div>
    )
  }

  return (
    <div
      className="relative isolate min-h-dvh w-full overflow-x-hidden bg-app font-app text-content"
    >
      <a
        href="#bootstrap-main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-surface focus:px-4 focus:py-3 focus:text-content focus:shadow-app-md"
      >
        {t('accessibility.skip')}
      </a>

      <div
        className="pointer-events-none absolute -top-40 end-[-180px] -z-10 size-[520px] rounded-full bg-brand/5 blur-3xl sm:size-[700px]"
        aria-hidden="true"
      />

      <div className="mx-auto flex min-h-dvh w-full max-w-7xl flex-col px-5 py-4 sm:px-8 sm:py-5 lg:px-12 lg:py-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-app-lg bg-brand text-on-brand shadow-app-sm">
              <Layers3
                size={24}
                strokeWidth={2}
                aria-hidden="true"
              />
            </div>

            <div className="flex min-w-0 flex-col gap-0.5">
              <strong className="truncate text-lg font-bold tracking-tight text-content">
                MetaBase
              </strong>
              <span className="text-[11px] font-medium text-content-muted">
                {t('brand.edition')}
              </span>
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-app-md border border-line bg-surface px-3 shadow-app-sm transition-colors hover:border-line-strong focus-within:ring-2 focus-within:ring-brand/30 sm:flex-none">
              <Languages
                className="size-4 shrink-0 text-content-secondary"
                aria-hidden="true"
              />

              <select
                value={currentLanguage}
                onChange={handleLanguageChange}
                disabled={pendingSetting !== null}
                aria-label={t('controls.language')}
                className="h-11 min-w-0 flex-1 cursor-pointer appearance-none border-0 bg-transparent text-xs font-semibold text-content outline-none disabled:cursor-wait disabled:opacity-60 sm:w-22 sm:flex-none"
              >
                <option value="fa">{t('controls.fa')}</option>
                <option value="ps">{t('controls.ps')}</option>
                <option value="en">{t('controls.en')}</option>
              </select>

              <ChevronDown
                className="size-3.5 shrink-0 text-content-muted"
                aria-hidden="true"
              />
            </div>

            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-app-md border border-line bg-surface px-3 shadow-app-sm transition-colors hover:border-line-strong focus-within:ring-2 focus-within:ring-brand/30 sm:flex-none">
              <ThemeIcon
                className="size-4 shrink-0 text-content-secondary"
                aria-hidden="true"
              />

              <select
                value={mode}
                onChange={handleThemeChange}
                disabled={pendingSetting !== null}
                aria-label={t('controls.theme')}
                className="h-11 min-w-0 flex-1 cursor-pointer appearance-none border-0 bg-transparent text-xs font-semibold text-content outline-none disabled:cursor-wait disabled:opacity-60 sm:w-21 sm:flex-none"
              >
                <option value="system">{t('controls.system')}</option>
                <option value="light">{t('controls.light')}</option>
                <option value="dark">{t('controls.dark')}</option>
              </select>

              <ChevronDown
                className="size-3.5 shrink-0 text-content-muted"
                aria-hidden="true"
              />
            </div>
          </div>
        </header>

        {settingError && (
          <div
            className="mt-5 flex items-center gap-2 self-end rounded-app-md border border-red-500/20 bg-red-500/5 px-4 py-3 text-xs text-danger"
            role="alert"
          >
            <AlertCircle
              className="size-4 shrink-0"
              aria-hidden="true"
            />
            <span>{t(`controls.${settingError}Error`)}</span>
          </div>
        )}

        <main
          id="bootstrap-main"
          className="grid w-full flex-1 grid-cols-1 items-center gap-10 py-12 sm:gap-14 sm:py-16 lg:grid-cols-2 lg:gap-16 xl:gap-24"
        >
          <section className="mx-auto flex w-full max-w-xl flex-col items-start lg:mx-0">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-brand/15 bg-brand-soft px-3 py-2 text-xs font-semibold text-brand">
              <ShieldCheck
                className="size-4"
                aria-hidden="true"
              />
              <span>{t('hero.eyebrow')}</span>
            </div>

            <h1 className="max-w-xl text-2xl leading-tight font-bold tracking-tight text-content sm:text-3xl sm:leading-tight xl:text-4xl xl:leading-[1.3]">
              {t('hero.title')}
            </h1>

            <p className="mt-5 max-w-lg text-sm leading-7 text-content-secondary sm:text-base sm:leading-8">
              {t('hero.description')}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-2 text-xs font-medium text-content-secondary">
                <WifiOff
                  className="size-4 text-brand"
                  aria-hidden="true"
                />
                {t('hero.offline')}
              </div>

              <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-2 text-xs font-medium text-content-secondary">
                <ShieldCheck
                  className="size-4 text-brand"
                  aria-hidden="true"
                />
                {t('hero.security')}
              </div>

              <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-2 text-xs font-medium text-content-secondary">
                <Globe2
                  className="size-4 text-brand"
                  aria-hidden="true"
                />
                {t('hero.languages')}
              </div>
            </div>
          </section>

          <section
            className="relative mx-auto w-full max-w-xl overflow-hidden rounded-[24px] border border-line bg-surface p-4 shadow-app-md sm:p-5 xl:p-10"
            aria-labelledby="bootstrap-status-title"
            aria-busy={checking}
          >
            <div
              className="absolute inset-x-0 top-0 h-1 bg-brand"
              aria-hidden="true"
            />

            <div className="flex flex-wrap items-start justify-between gap-4">
              <div
                className={`flex size-16 shrink-0 items-center justify-center rounded-2xl ${appearance.iconClass}`}
              >
                <StatusIcon
                  size={29}
                  strokeWidth={1.8}
                  className={
                    checking
                      ? 'animate-spin motion-reduce:animate-none'
                      : undefined
                  }
                  aria-hidden="true"
                />
              </div>

              <span
                className={`inline-flex min-h-8 items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-bold ${appearance.badgeClass}`}
              >
                <span
                  className={`size-1.5 shrink-0 rounded-full ${appearance.dotClass}`}
                  aria-hidden="true"
                />
                {t(`states.${viewState}.label`)}
              </span>
            </div>

            <div
              className="mt-4"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              <h2
                id="bootstrap-status-title"
                className="text-2xl leading-snug font-bold tracking-tight text-content sm:text-2xl"
              >
                {t(`states.${viewState}.title`)}
              </h2>

              <p className="mt-3 text-sm leading-7 text-content-secondary">
                {t(`states.${viewState}.description`)}
              </p>
            </div>

            <div className="mt-7 flex items-start gap-3 rounded-app-md border border-line bg-surface-secondary p-4">
              <ShieldCheck
                className="mt-0.5 size-[18px] shrink-0 text-brand"
                aria-hidden="true"
              />

              <p className="text-xs leading-6 text-content-secondary">
                {status?.reason && !checking && !requestFailed
                  ? t(`reasons.${status.reason}`)
                  : t(`states.${viewState}.hint`)}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                void checkStatus()
              }}
              disabled={checking}
              className="mt-4 flex min-h-10 w-full items-center justify-center gap-2.5 rounded-app-md bg-brand px-5 py-3 text-sm font-semibold text-on-brand shadow-app-sm transition-[background-color,transform,opacity] hover:bg-brand-hover active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand disabled:cursor-wait disabled:opacity-65 disabled:active:scale-100"
            >
              {checking ? (
                <LoaderCircle
                  className="size-[18px] animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <ArrowUpLeftFromCircle
                  className="size-[18px]"
                  aria-hidden="true"
                />
              )}

              <span>
                {checking
                  ? t('controls.checking')
                  : t('controls.retry')}
              </span>
            </button>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-5 text-[11px] text-content-muted">
              <span className="inline-flex items-center gap-2">
                <Clock3
                  className="size-4"
                  aria-hidden="true"
                />
                {t('status.lastCheck')}
              </span>

              <time
                dateTime={status?.checkedAt}
                className="font-medium tabular-nums"
              >
                {checkedAt ?? t('status.notAvailable')}
              </time>
            </div>
          </section>
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-5 text-[11px] text-content-muted">
          <div className="inline-flex items-center gap-2">
            <span
              className="size-2 rounded-full bg-success"
              aria-hidden="true"
            />
            {t('footer.local')}
          </div>

          <span>{t('footer.copyright')}</span>
        </footer>
      </div>
    </div>
  )
}
