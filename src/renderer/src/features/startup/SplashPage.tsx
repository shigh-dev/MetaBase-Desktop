// src/renderer/src/features/startup/SplashPage.tsx

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { ArrowRight, LockKeyhole, RefreshCw } from 'lucide-react'
import metabaseLogo from '../../../../../resources/metabase.png'

import { STARTUP_DESTINATIONS, STARTUP_METHODS, isStartupResult } from '../../../../shared/contracts/startup/startup'
import type { StartupReason } from '../../../../shared/contracts/startup/startup'

const MINIMUM_SPLASH_MS = 3_600
const STARTUP_TIMEOUT_MS = 60_000

const COPY = {
  fa: {
    subtitle: 'سیستم مدیریت فروشگاهی',
    blocked: 'دسترسی محدود',
    description: 'وضعیت امنیتی برنامه قابل تأیید نیست.',
    retry: 'بررسی دوباره',
    database: 'دیتابیس محلی آماده نشد. وضعیت فایل‌ها و دسترسی ذخیره‌سازی را بررسی کنید.',
    migration: 'ساختار یا تاریخچه دیتابیس ناسازگار است؛ اطلاعات موجود حذف نشده است.',
    recovery: 'دیتابیس قبلی این نصب یافت نشد. نسخه پشتیبان معتبر را بازیابی کنید یا از مسیر بازنشانی مجاز استفاده کنید.',
    identity: 'هویت امنیتی این نصب با دیتابیس مطابقت ندارد.',
    timeout: 'آماده‌سازی برنامه بیش از زمان انتظار طول کشید.'
  },
  ps: {
    subtitle: 'د پلورنځي د مدیریت سیستم',
    blocked: 'محدود لاسرسی',
    description: 'د پروګرام امنیتي حالت نه شي تاییدېدای.',
    retry: 'بیا کتنه',
    database: 'ځايي ډیټابېس چمتو نه شو. د فایلونو او ذخیرې لاسرسی وګورئ.',
    migration: 'د ډیټابېس جوړښت یا تاریخچه ناسمه ده؛ موجود معلومات نه دي ړنګ شوي.',
    recovery: 'د دې نصب پخوانی ډیټابېس ونه موندل شو. معتبره بیک‌اپ بېرته را وګرځوئ یا اجازه لرونکې بیا تنظیمونه وکاروئ.',
    identity: 'د نصب امنیتي پېژندنه له ډیټابېس سره سمون نه لري.',
    timeout: 'د پروګرام چمتو کول تر ټاکلي وخت زیات وخت ونیو.'
  },
  en: {
    subtitle: 'Retail Management System',
    blocked: 'Access restricted',
    description: 'The application security state could not be verified.',
    retry: 'Check again',
    database: 'The local database could not be prepared. Check the files and storage access.',
    migration: 'The database schema or migration history is inconsistent; existing data has not been deleted.',
    recovery: 'The previous database for this installation is missing. Restore a valid backup or use an authorized reset.',
    identity: 'The installation security identity does not match the database.',
    timeout: 'Application preparation exceeded the waiting time.'
  }
} as const

export default function SplashPage(): React.JSX.Element {
  const navigate = useNavigate()
  const { i18n } = useTranslation()

  const [failure, setFailure] = useState<StartupReason | 'TIMEOUT' | null>(null)
  const [attempt, setAttempt] = useState(0)

  const language = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'

  const copy = COPY[language]
  const description =
    failure === 'TIMEOUT' ? copy.timeout :
    failure === 'DATABASE_MIGRATION_REQUIRED' ? copy.migration :
    failure === 'DATABASE_UNAVAILABLE' || failure === 'DATABASE_INTEGRITY_FAILED' ? copy.database :
    failure === 'INSTALLATION_RESET_REQUIRES_RECOVERY' ? copy.recovery :
    failure === 'INSTALLATION_IDENTITY_MISMATCH' ? copy.identity :
    copy.description

  useEffect(() => {
    let active = true
    let settled = false
    let transitionTimer: number | undefined
    const startedAt = performance.now()

    const fail = (reason: StartupReason | 'TIMEOUT' = 'STARTUP_UNAVAILABLE'): void => {
      if (!active || settled) return

      settled = true
      setFailure(reason)
    }

    const timeout = window.setTimeout(() => fail('TIMEOUT'), STARTUP_TIMEOUT_MS)

    void window.api.rpc.invoke<unknown>(STARTUP_METHODS.STATUS, null)
      .then((result) => {
        if (!active || settled) return

        if (!isStartupResult(result)) {
          fail()
          return
        }
        if (result.state === 'BLOCKED') {
          fail(result.reason ?? 'STARTUP_UNAVAILABLE')
          return
        }

        const destination = STARTUP_DESTINATIONS[result.state]

        settled = true
        const remaining = Math.max(0, MINIMUM_SPLASH_MS - (performance.now() - startedAt))

        if (remaining === 0) {
          navigate(destination, { replace: true })
          return
        }

        transitionTimer = window.setTimeout(() => {
          if (active) {
            navigate(destination, { replace: true })
          }
        }, remaining)
      })
      .catch(() => fail())
      .finally(() => {
        window.clearTimeout(timeout)
      })

    return () => {
      active = false
      window.clearTimeout(timeout)
      if (transitionTimer !== undefined) {
        window.clearTimeout(transitionTimer)
      }
    }
  }, [navigate, attempt])

  function retry(): void {
    setFailure(null)
    setAttempt((value) => value + 1)
  }

  return (
    <>
      <style>{`
        @keyframes splash-logo-left {
          0% { transform: translateX(-34px) scale(0.94); opacity: 0; }
          20% { transform: translateX(-28px) scale(0.98); opacity: 1; }
          48% { transform: translateX(0) scale(1); opacity: 1; }
          100% { transform: translateX(0) scale(1); opacity: 1; }
        }

        @keyframes splash-logo-right {
          0% { transform: translateX(34px) scale(0.94); opacity: 0; }
          20% { transform: translateX(28px) scale(0.98); opacity: 1; }
          48% { transform: translateX(0) scale(1); opacity: 1; }
          100% { transform: translateX(0) scale(1); opacity: 1; }
        }

        @keyframes splash-logo-whole {
          0%, 42% { opacity: 0; transform: scale(0.985); }
          52% { opacity: 1; transform: scale(1.03); }
          64% { opacity: 1; transform: scale(1); }
          100% { opacity: 1; transform: scale(1); }
        }

        @keyframes splash-spark-burst {
          0%, 42% { opacity: 0; transform: translate(-50%, -50%) scale(0.2); }
          49% { opacity: 1; transform: translate(-50%, -50%) scale(1.15); }
          56% { opacity: 0.88; transform: translate(-50%, -50%) scale(1.65); }
          74%, 100% { opacity: 0; transform: translate(-50%, -50%) scale(2.1); }
        }

        @keyframes splash-spark-core {
          0%, 44% { opacity: 0; transform: translate(-50%, -50%) scale(0.15); }
          50% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
          58% { opacity: 0.6; transform: translate(-50%, -50%) scale(1.8); }
          72%, 100% { opacity: 0; transform: translate(-50%, -50%) scale(2.4); }
        }

        @keyframes splash-loader-line {
          0%, 100% { transform: scaleX(0.22); opacity: 0.35; }
          50% { transform: scaleX(1); opacity: 1; }
        }

        @keyframes splash-loader-beam-1 {
          0%, 100% { transform: translateY(10px) scaleY(0.35); opacity: 0.25; }
          45% { transform: translateY(-3px) scaleY(1); opacity: 1; }
          70% { transform: translateY(4px) scaleY(0.55); opacity: 0.55; }
        }

        @keyframes splash-loader-beam-2 {
          0%, 100% { transform: translateY(4px) scaleY(0.5); opacity: 0.38; }
          35% { transform: translateY(-8px) scaleY(1.18); opacity: 1; }
          68% { transform: translateY(2px) scaleY(0.65); opacity: 0.65; }
        }

        @keyframes splash-loader-beam-3 {
          0%, 100% { transform: translateY(8px) scaleY(0.45); opacity: 0.32; }
          55% { transform: translateY(-11px) scaleY(1.26); opacity: 1; }
          78% { transform: translateY(3px) scaleY(0.58); opacity: 0.58; }
        }

        @keyframes splash-loader-beam-4 {
          0%, 100% { transform: translateY(2px) scaleY(0.55); opacity: 0.45; }
          38% { transform: translateY(-6px) scaleY(1.1); opacity: 1; }
          72% { transform: translateY(5px) scaleY(0.62); opacity: 0.62; }
        }

        @keyframes splash-loader-beam-5 {
          0%, 100% { transform: translateY(10px) scaleY(0.35); opacity: 0.24; }
          50% { transform: translateY(-4px) scaleY(1); opacity: 0.95; }
          75% { transform: translateY(4px) scaleY(0.52); opacity: 0.5; }
        }
      `}</style>

      <div className="flex min-h-dvh flex-col bg-app font-app text-content dark:bg-[#050507]">
        <main className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
          <div className="relative flex h-32 w-32 items-center justify-center sm:h-36 sm:w-36">
            <img
              src={metabaseLogo}
              alt=""
              aria-hidden="true"
              draggable={false}
              className="absolute inset-0 h-full w-full select-none object-contain"
              style={{
                clipPath: 'inset(0 50% 0 0)',
                animation: 'splash-logo-left 1600ms cubic-bezier(0.2, 0.9, 0.2, 1) both'
              }}
            />

            <img
              src={metabaseLogo}
              alt=""
              aria-hidden="true"
              draggable={false}
              className="absolute inset-0 h-full w-full select-none object-contain"
              style={{
                clipPath: 'inset(0 0 0 50%)',
                animation: 'splash-logo-right 1600ms cubic-bezier(0.2, 0.9, 0.2, 1) both'
              }}
            />

            <img
              src={metabaseLogo}
              alt=""
              aria-hidden="true"
              draggable={false}
              className="absolute inset-0 h-full w-full select-none object-contain"
              style={{ animation: 'splash-logo-whole 1600ms cubic-bezier(0.2, 0.9, 0.2, 1) both' }}
            />

            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full dark:bg-[#fb923c]/20 bg-amber-400/25 blur-[6px]"
              style={{ animation: 'splash-spark-core 900ms ease-out 650ms both' }}
            />

            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 h-20 w-20 -translate-x-1/2 -translate-y-1/2 opacity-0"
              style={{ animation: 'splash-spark-burst 1000ms ease-out 650ms both' }}
            >
              <span className="absolute left-1/2 top-1/2 h-[2px] w-16 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-r from-transparent via-amber-400 to-transparent rotate-0 dark:via-orange-300" />
              <span className="absolute left-1/2 top-1/2 h-[2px] w-16 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-r from-transparent via-amber-400 to-transparent rotate-45 dark:via-orange-300" />
              <span className="absolute left-1/2 top-1/2 h-[2px] w-16 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-r from-transparent via-amber-400 to-transparent rotate-90 dark:via-orange-300" />
              <span className="absolute left-1/2 top-1/2 h-[2px] w-16 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-r from-transparent via-amber-400 to-transparent rotate-[135deg] dark:via-orange-300" />
            </div>
          </div>

          <h1 dir="ltr" className="mt-6 text-4xl font-bold tracking-tight sm:text-5xl">
            MetaBase <span className="font-medium">Desktop</span>
          </h1>

          <p className="mt-3 text-base font-medium leading-relaxed text-content-secondary sm:text-lg">
            {copy.subtitle}
          </p>

          {failure ? (
            <section role="alert" className="mt-9 flex w-full max-w-sm flex-col items-center gap-3">
              <LockKeyhole size={24} className="text-danger" aria-hidden="true" />

              <h2 className="text-base font-semibold">{copy.blocked}</h2>

              <p className="text-sm leading-7 text-content-secondary">
                {description}
              </p>
              <p dir="ltr" className="text-xs text-content-secondary break-all">{failure}</p>

              <button
                type="button"
                onClick={retry}
                className="mt-1 inline-flex min-h-11 items-center gap-2 px-3 text-sm font-semibold text-brand transition-colors hover:text-brand-hover"
              >
                <RefreshCw size={16} aria-hidden="true" />
                {copy.retry}
                <ArrowRight size={16} className="rtl:rotate-180" aria-hidden="true" />
              </button>
            </section>
          ) : (
            <div role="status" aria-label="Loading" className="mt-10 flex w-full max-w-[240px] flex-col items-center">
              <div className="relative flex h-16 w-full items-center justify-center">
                <div
                  aria-hidden="true"
                  className="absolute left-1/2 top-1/2 h-px w-40 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-r from-transparent via-brand/35 to-transparent dark:via-white/20"
                  style={{ animation: 'splash-loader-line 1800ms ease-in-out infinite' }}
                />

                <div className="relative flex h-14 items-end gap-2">
                  <span
                    aria-hidden="true"
                    className="w-2 rounded-full bg-gradient-to-t from-brand/20 via-brand to-brand/45 dark:from-slate-500/20 dark:via-slate-200 dark:to-slate-400/45"
                    style={{ height: '36px', animation: 'splash-loader-beam-1 1200ms ease-in-out infinite' }}
                  />
                  <span
                    aria-hidden="true"
                    className="w-2 rounded-full bg-gradient-to-t from-brand/20 via-brand to-brand/45 dark:from-slate-500/20 dark:via-slate-200 dark:to-slate-400/45"
                    style={{ height: '46px', animation: 'splash-loader-beam-2 1200ms ease-in-out 80ms infinite' }}
                  />
                  <span
                    aria-hidden="true"
                    className="w-2 rounded-full bg-gradient-to-t from-brand/20 via-brand to-brand/45 dark:from-slate-500/20 dark:via-slate-200 dark:to-slate-400/45"
                    style={{ height: '54px', animation: 'splash-loader-beam-3 1200ms ease-in-out 140ms infinite' }}
                  />
                  <span
                    aria-hidden="true"
                    className="w-2 rounded-full bg-gradient-to-t from-brand/20 via-brand to-brand/45 dark:from-slate-500/20 dark:via-slate-200 dark:to-slate-400/45"
                    style={{ height: '46px', animation: 'splash-loader-beam-4 1200ms ease-in-out 220ms infinite' }}
                  />
                  <span
                    aria-hidden="true"
                    className="w-2 rounded-full bg-gradient-to-t from-brand/20 via-brand to-brand/45 dark:from-slate-500/20 dark:via-slate-200 dark:to-slate-400/45"
                    style={{ height: '36px', animation: 'splash-loader-beam-5 1200ms ease-in-out 300ms infinite' }}
                  />
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </>
  )
}
