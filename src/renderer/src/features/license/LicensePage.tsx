// src/renderer/src/features/license/LicensePage.tsx

import {
  useCallback,
  useEffect,
  useState
} from 'react'
import type { FormEvent } from 'react'

import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Languages,
  LockKeyhole,
  Monitor,
  Moon,
  Sun
} from 'lucide-react'

import {
  LICENSE_METHODS,
  isLicenseActivationRequest,
  isLicenseIssuanceRequestV1
} from '../../../../shared/contracts/license'

import type {
  LicenseActivationResult,
  LicenseIssuanceRequestV1,
  LicenseStatus,
  LicenseStatusResult
} from '../../../../shared/contracts/license'

import {
  registerFeatureTranslations,
  setLanguage
} from '../../i18n'

import type {
  TranslationDictionary
} from '../../i18n'

import {
  useTheme
} from '../../theme/theme-provider'
import BrandLogo from '@renderer/components/BrandLogo'

const dictionaries = import.meta.glob<TranslationDictionary>(
  '../../i18n/license/{fa,ps,en}.ts',
  {
    eager: true,
    import: 'default'
  }
)

const fa = dictionaries['../../i18n/license/fa.ts']
const ps = dictionaries['../../i18n/license/ps.ts']
const en = dictionaries['../../i18n/license/en.ts']

if (fa && ps && en) {
  registerFeatureTranslations('license', {
    fa,
    ps,
    en
  })
}

type ViewState =
  | 'unknown'
  | 'activation'
  | 'blocked'

function canReplaceLicense(
  state: LicenseStatus
): boolean {
  return (
    state === 'REQUIRED' ||
    state === 'EXPIRED' ||
    state === 'INVALID' ||
    state === 'REVOKED'
  )
}

export default function LicensePage(): React.JSX.Element {
  const navigate = useNavigate()
  const { t, i18n } = useTranslation('license')
  const { mode, setMode } = useTheme()

  const [view, setView] =
    useState<ViewState>('unknown')

  const [status, setStatus] =
    useState<LicenseStatus>('REQUIRED')

  const [request, setRequest] =
    useState<LicenseIssuanceRequestV1 | null>(null)

  const [licenseKey, setLicenseKey] =
    useState('')

  const [submitting, setSubmitting] =
    useState(false)

  const [error, setError] =
    useState<string | null>(null)

  const text = (
    key: string,
    fallback: string
  ): string =>
    t(key, {
      defaultValue: fallback
    })

  const language = (
    ['fa', 'ps', 'en'].includes(i18n.language)
      ? i18n.language
      : 'fa'
  ) as 'fa' | 'ps' | 'en'

  const requestText = request
    ? JSON.stringify(request, null, 2)
    : null

  const checkStatus =
    useCallback(async (): Promise<void> => {
      setView('unknown')
      setRequest(null)
      setError(null)

      try {
        const response =
          await window.api.rpc.invoke<LicenseStatusResult>(
            LICENSE_METHODS.STATUS,
            null
          )

        setStatus(response.state)

        if (response.state === 'ACTIVE') {
          navigate('/login', {
            replace: true
          })
          return
        }

        if (!canReplaceLicense(response.state)) {
          setView('blocked')
          return
        }

        setView('activation')

        try {
          const issuanceRequest =
            await window.api.rpc.invoke<unknown>(
              LICENSE_METHODS.REQUEST,
              null
            )

          if (
            !isLicenseIssuanceRequestV1(
              issuanceRequest
            )
          ) {
            throw new Error('INVALID_REQUEST')
          }

          setRequest(issuanceRequest)
        } catch {
          setError('UNAVAILABLE')
        }
      } catch {
        setStatus('BLOCKED')
        setView('blocked')
      }
    }, [navigate])

  useEffect(() => {
    void checkStatus()
  }, [checkStatus])

  async function submit(
    event: FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault()

    if (
      submitting ||
      view !== 'activation'
    ) {
      return
    }

    const normalized = licenseKey.trim()

    if (
      !isLicenseActivationRequest({
        licenseKey: normalized
      })
    ) {
      setError('INVALID_PAYLOAD')
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      const result =
        await window.api.rpc.invoke<LicenseActivationResult>(
          LICENSE_METHODS.ACTIVATE,
          {
            licenseKey: normalized
          }
        )

      if (result.state !== 'ACTIVE') {
        throw new Error('UNAVAILABLE')
      }

      setLicenseKey('')

      navigate('/login', {
        replace: true
      })
    } catch (reason: unknown) {
      const code = reason instanceof Error
        ? reason.message
        : 'UNAVAILABLE'

      setError(
        [
          'INVALID_PAYLOAD',
          'ACCESS_DENIED',
          'UNAVAILABLE'
        ].includes(code)
          ? code
          : 'UNAVAILABLE'
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mb-auth-shell min-h-dvh bg-app font-app text-content">
      <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-5 py-4 sm:px-8 lg:px-12">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandLogo size="md" decorative />

            <div>
              <div className="text-lg font-bold tracking-tight">
                MetaBase
              </div>

              <div className="text-[11px] text-content-muted">
                {text(
                  'header.subtitle',
                  'Activation'
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="flex h-10 items-center gap-2 rounded-app-md border border-line bg-surface px-3">
              <Languages
                size={16}
                aria-hidden="true"
              />

              <select
                value={language}
                aria-label={text(
                  'controls.language',
                  'Language'
                )}
                onChange={(event) => {
                  void setLanguage(
                    event.target.value as
                      'fa' | 'ps' | 'en'
                  ).catch(() => {
                    setError('SETTINGS')
                  })
                }}
                className="max-w-23 bg-transparent text-xs outline-none"
              >
                <option value="fa">دری</option>
                <option value="ps">پښتو</option>
                <option value="en">English</option>
              </select>
            </label>

            <label className="flex h-10 items-center gap-2 rounded-app-md border border-line bg-surface px-3">
              {mode === 'dark' ? (
                <Moon
                  size={16}
                  aria-hidden="true"
                />
              ) : (
                <Sun
                  size={16}
                  aria-hidden="true"
                />
              )}

              <select
                value={mode}
                aria-label={text(
                  'controls.theme',
                  'Appearance'
                )}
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
                className="max-w-22 bg-transparent text-xs outline-none"
              >
                <option value="system">
                  {text(
                    'controls.system',
                    'System'
                  )}
                </option>

                <option value="light">
                  {text(
                    'controls.light',
                    'Light'
                  )}
                </option>

                <option value="dark">
                  {text(
                    'controls.dark',
                    'Dark'
                  )}
                </option>
              </select>
            </label>
          </div>
        </header>

        <main className="flex flex-1 items-center justify-center py-6">
          <div className="w-full max-w-[540px]">
            <div className="mb-3 text-center">
              <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-app-lg bg-brand-soft text-brand">
                <KeyRound
                  size={29}
                  strokeWidth={1.7}
                  aria-hidden="true"
                />
              </div>

              <h1 className="text-2xl font-bold tracking-tight sm:text-2xl">
                {text(
                  'hero.title',
                  'Activate MetaBase'
                )}
              </h1>

              <p className="mt-3 text-sm leading-7 text-content-secondary">
                {text(
                  'hero.description',
                  'A valid offline license is required before sign-in.'
                )}
              </p>
            </div>

            <section className="mb-panel rounded-app-xl border border-line bg-surface p-4 shadow-app-md sm:p-9">
              {view === 'unknown' ? (
                <div
                  className="min-h-36"
                  aria-hidden="true"
                />
              ) : view === 'blocked' ? (
                <div className="flex min-h-36 flex-col items-center justify-center gap-3 text-center">
                  <LockKeyhole
                    size={30}
                    className="text-danger"
                    aria-hidden="true"
                  />

                  <h2 className="text-base font-semibold">
                    {text(
                      'errors.blocked',
                      'Activation is restricted'
                    )}
                  </h2>

                  <p className="text-xs text-content-secondary">
                    {text(
                      `status.${status}`,
                      'Device or installation verification failed.'
                    )}
                  </p>

                  <button
                    type="button"
                    onClick={() => {
                      void checkStatus()
                    }}
                    className="rounded-app-md border border-line px-5 py-2.5 text-sm hover:bg-surface-secondary"
                  >
                    {text(
                      'actions.retry',
                      'Check again'
                    )}
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(event) => {
                    void submit(event)
                  }}
                >
                  <div className="mb-3 flex items-center gap-3">
                    <div className="flex size-10 items-center justify-center rounded-app-md bg-brand-soft text-brand">
                      <KeyRound
                        size={19}
                        aria-hidden="true"
                      />
                    </div>

                    <div>
                      <h2 className="text-base font-semibold">
                        {text(
                          'form.title',
                          'License key'
                        )}
                      </h2>

                      <p className="mt-1 text-xs text-content-muted">
                        {text(
                          'form.subtitle',
                          'Paste your signed license'
                        )}
                      </p>
                    </div>
                  </div>

                  <textarea
                    value={licenseKey}
                    onChange={(event) => {
                      setLicenseKey(
                        event.target.value
                      )
                      setError(null)
                    }}
                    maxLength={8192}
                    rows={5}
                    dir="ltr"
                    spellCheck={false}
                    autoCapitalize="none"
                    autoCorrect="off"
                    autoComplete="off"
                    aria-label={text(
                      'form.title',
                      'License key'
                    )}
                    placeholder="MB1.••••••••.••••••••"
                    disabled={submitting}
                    className="w-full resize-y rounded-app-md border border-line bg-field px-4 py-3 font-mono text-xs leading-6 text-content outline-none placeholder:text-content-muted focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:opacity-60"
                  />

                  {status !== 'REQUIRED' && (
                    <p className="mt-3 text-xs text-warning">
                      {text(
                        `status.${status}`,
                        'Your previous license needs replacement.'
                      )}
                    </p>
                  )}

                  {error && (
                    <div
                      role="alert"
                      className="mt-4 flex items-start gap-2 text-xs leading-6 text-danger"
                    >
                      <AlertCircle
                        size={16}
                        className="shrink-0"
                        aria-hidden="true"
                      />

                      {text(
                        `errors.${error}`,
                        'License activation failed.'
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={
                      submitting ||
                      !isLicenseActivationRequest({
                        licenseKey:
                          licenseKey.trim()
                      })
                    }
                    className="mt-4 flex min-h-10 w-full items-center justify-center gap-2 rounded-app-md bg-brand px-5 text-sm font-semibold text-on-brand transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <CheckCircle2
                      size={18}
                      aria-hidden="true"
                    />

                    {text(
                      'actions.activate',
                      'Activate license'
                    )}
                  </button>
                </form>
              )}
            </section>

            {view === 'activation' && requestText && (
              <details className="mb-panel mt-5 rounded-app-lg border border-line bg-surface px-5 py-3">
                <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-content">
                  <Monitor
                    size={17}
                    className="text-brand"
                    aria-hidden="true"
                  />

                  {text(
                    'request.title',
                    'Device activation request'
                  )}
                </summary>

                <p className="mt-4 text-xs leading-6 text-content-secondary">
                  {text(
                    'request.description',
                    'Share these public identifiers with your license issuer.'
                  )}
                </p>

                <textarea
                  value={requestText}
                  readOnly
                  rows={12}
                  dir="ltr"
                  spellCheck={false}
                  aria-label={text(
                    'request.title',
                    'Device activation request'
                  )}
                  className="mt-3 w-full resize-y rounded-app-md border border-line bg-surface-secondary p-3 font-mono text-[11px] leading-5 text-content"
                />

                <code
                  dir="ltr"
                  className="mt-3 block break-all text-[11px] text-content-muted"
                >
                  %APPDATA%\MetaBase\activation-request.json
                </code>
              </details>
            )}
          </div>
        </main>

        <footer className="border-t border-line py-3 text-center text-xs text-content-muted">
          MetaBase
        </footer>
      </div>
    </div>
  )
}