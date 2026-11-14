// src/renderer/src/features/startup/SplashPage.tsx

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import {
  ArrowRight,
  LockKeyhole,
  RefreshCw,
  ShieldCheck
} from 'lucide-react'

interface StartupDecision {
  state:
    | 'REGISTRATION_REQUIRED'
    | 'LICENSE_REQUIRED'
    | 'LOGIN_REQUIRED'
    | 'BLOCKED'
  checkedAt: string
  reason: string | null
}

const STARTUP_ROUTES = {
  REGISTRATION_REQUIRED: '/registration',
  LICENSE_REQUIRED: '/license',
  LOGIN_REQUIRED: '/login'
} as const

const COPY = {
  fa: {
    blocked: 'دسترسی محدود',
    description: 'وضعیت امنیتی برنامه قابل تأیید نیست.',
    retry: 'بررسی دوباره'
  },
  ps: {
    blocked: 'محدود لاسرسی',
    description: 'د پروګرام امنیتي حالت نه شي تاییدېدای.',
    retry: 'بیا کتنه'
  },
  en: {
    blocked: 'Access restricted',
    description: 'The application security state could not be verified.',
    retry: 'Check again'
  }
} as const

export default function SplashPage(): React.JSX.Element {
  const navigate = useNavigate()
  const { i18n } = useTranslation()

  const [blocked, setBlocked] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const language = i18n.language.startsWith('ps')
    ? 'ps'
    : i18n.language.startsWith('en')
      ? 'en'
      : 'fa'

  const copy = COPY[language]

  useEffect(() => {
    let active = true
    let settled = false

    const fail = (): void => {
      if (!active || settled) return

      settled = true
      setBlocked(true)
    }

    const timeout = window.setTimeout(fail, 12_000)

    void window.api.rpc.invoke<StartupDecision>(
      'startup.status',
      null
    )
      .then((result) => {
        if (!active || settled) return

        if (
          !result ||
          typeof result !== 'object' ||
          typeof result.state !== 'string'
        ) {
          fail()
          return
        }

        if (result.state === 'BLOCKED') {
          fail()
          return
        }

        const destination =
          STARTUP_ROUTES[
            result.state as keyof typeof STARTUP_ROUTES
          ]

        if (!destination) {
          fail()
          return
        }

        settled = true

        navigate(destination, { replace: true })
      })
      .catch(fail)
      .finally(() => {
        window.clearTimeout(timeout)
      })

    return () => {
      active = false
      window.clearTimeout(timeout)
    }
  }, [navigate, attempt])

  function retry(): void {
    setBlocked(false)
    setAttempt((value) => value + 1)
  }

  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-app font-app text-content">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute start-1/2 top-1/2 -z-10 size-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand/5 blur-3xl sm:size-[700px]"
      />

      <main className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="flex size-[76px] items-center justify-center rounded-[22px] bg-brand text-on-brand shadow-app-md">
          <ShieldCheck
            size={38}
            strokeWidth={1.7}
            aria-hidden="true"
          />
        </div>

        <h1 className="mt-6 text-3xl font-bold tracking-tight sm:text-4xl">
          MetaBase
        </h1>

        <p className="mt-2 text-xs font-medium tracking-widest text-content-muted">
          DESKTOP
        </p>

        {blocked && (
          <section
            role="alert"
            className="mt-12 flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border border-line bg-surface p-6 shadow-app-sm"
          >
            <LockKeyhole
              size={23}
              className="text-danger"
              aria-hidden="true"
            />

            <h2 className="text-base font-semibold">
              {copy.blocked}
            </h2>

            <p className="text-xs leading-6 text-content-secondary">
              {copy.description}
            </p>

            <button
              type="button"
              onClick={retry}
              className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-xl border border-line bg-surface-secondary px-4 text-xs font-semibold transition-colors hover:border-line-strong"
            >
              <RefreshCw size={15} aria-hidden="true" />
              {copy.retry}
              <ArrowRight
                size={15}
                className="rtl:rotate-180"
                aria-hidden="true"
              />
            </button>
          </section>
        )}
      </main>

      <footer className="px-6 py-7 text-center text-[11px] text-content-muted">
        MetaBase Desktop
      </footer>
    </div>
  )
}