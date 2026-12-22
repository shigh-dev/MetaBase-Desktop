// src/renderer/src/features/password-recovery/PasswordRecoveryPanel.tsx

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertCircle, Check, ChevronDown, KeyRound, ShieldCheck, Smartphone, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import QRCodeStyling from 'qr-code-styling'
import jsQR from 'jsqr'
import metabaseLogo from '../../../../../resources/metabase.png'
import { isAuthPasswordInput } from '../../../../shared/contracts/auth'
import { RECOVERY_METHODS as M, isRecoveryCode, isRecoveryQr } from '../../../../shared/contracts/password-recovery'
import type { EnrollmentResult, RecoveryError, RecoveryQr, RecoveryStatus } from '../../../../shared/contracts/password-recovery'
import RecoveryCodeInput from './components/RecoveryCodeInput'
import { invokeRecovery, RECOVERY_NS } from './translations'

const primary = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-md bg-brand px-4 py-2 text-sm font-semibold text-on-brand hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const secondary = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-app-md border border-line px-3 py-2 text-sm font-medium text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const inputClass = 'h-11 w-full rounded-app-md border border-line bg-field px-3 text-sm text-content outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:opacity-50'

function BrandedQr({ qr, label }: { qr: RecoveryQr; label: string }): React.JSX.Element {
  const fallbackRef = useRef<HTMLCanvasElement>(null)
  const styledRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const fallback = fallbackRef.current
    const container = styledRef.current

    if (!fallback || !container || !isRecoveryQr(qr)) return

    const ctx = fallback.getContext('2d')

    if (!ctx) return

    let disposed = false
    let animation: Animation | undefined

    const moduleSize = 6
    const quietZone = 4
    const extent = (qr.size + quietZone * 2) * moduleSize

    // Keep the original, unmodified QR available immediately.
    fallback.style.display = 'block'
    container.replaceChildren()

    fallback.width = extent
    fallback.height = extent

    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, extent, extent)

    ctx.fillStyle = '#000000'

    for (let y = 0; y < qr.size; y++) {
      for (let x = 0; x < qr.size; x++) {
        if (qr.cells[y * qr.size + x] === '1') {
          ctx.fillRect(
            (x + quietZone) * moduleSize,
            (y + quietZone) * moduleSize,
            moduleSize,
            moduleSize
          )
        }
      }
    }

    async function renderStyledQr(): Promise<void> {
      try {
        if (!ctx || !container || !fallback) return

        // Decode in memory; keep the existing matrix-only IPC contract.
        const pixels = ctx.getImageData(0, 0, extent, extent)
        const decoded = jsQR(pixels.data, extent, extent, {
          inversionAttempts: 'dontInvert'
        })

        pixels.data.fill(0)

        if (!decoded?.data || disposed) return

        const uri = new URL(decoded.data)

        if (
          uri.protocol !== 'otpauth:' ||
          uri.hostname !== 'totp' ||
          !uri.searchParams.get('secret')
        ) {
          return
        }

        const size = 600
        const dark = '#18243a'

        const styled = new QRCodeStyling({
          type: 'svg',
          shape: 'square',
          width: size,
          height: size,
          margin: 52,
          data: decoded.data,
          image: metabaseLogo,

          qrOptions: {
            errorCorrectionLevel: 'H'
          },

          dotsOptions: {
            type: 'extra-rounded',
            color: dark
          },

          cornersSquareOptions: {
            type: 'extra-rounded',
            color: dark
          },

          cornersDotOptions: {
            type: 'dot',
            color: dark
          },

          backgroundOptions: {
            color: '#ffffff'
          },

          imageOptions: {
            hideBackgroundDots: true,
            imageSize: 0.20,
            margin: 8,
            saveAsBlob: false
          }
        })

        // Wait for the local logo and SVG to finish drawing before swapping.
        const rendered = await styled.getRawData('svg')

        if (disposed || !rendered) return

        styled.append(container)

        const svg = container.querySelector('svg')

        if (!svg) {
          container.replaceChildren()
          return
        }

        svg.setAttribute('aria-hidden', 'true')
        svg.style.display = 'block'
        svg.style.width = '100%'
        svg.style.height = '100%'

        const logo = svg.querySelector('image')

        if (
          logo &&
          !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ) {
          logo.style.transformBox = 'fill-box'
          logo.style.transformOrigin = 'center'

          animation = logo.animate(
            [
              { transform: 'scale(0.94)' },
              { transform: 'scale(1)' },
              { transform: 'scale(0.94)' }
            ],
            {
              duration: 2400,
              iterations: Infinity,
              easing: 'ease-in-out'
            }
          )
        }

        fallback.style.display = 'none'
        ctx.clearRect(0, 0, extent, extent)
      } catch {
        // Never log the enrollment URI. Keep the original QR on failure.
        if (!disposed) {
          animation?.cancel()
          container?.replaceChildren()
        }
      }
    }

    void renderStyledQr()

    return () => {
      disposed = true
      animation?.cancel()
      container.replaceChildren()
      ctx.clearRect(0, 0, extent, extent)
      fallback.width = 0
      fallback.height = 0
    }
  }, [qr])

  return (
    <div
      role="img"
      aria-label={label}
      dir="ltr"
      className="relative isolate mx-auto aspect-square w-full max-w-[300px] overflow-hidden rounded-lg bg-white"
    >
      <canvas
        ref={fallbackRef}
        aria-hidden
        className="block size-full"
        style={{ imageRendering: 'pixelated' }}
      />

      <div
        ref={styledRef}
        aria-hidden
        className="absolute inset-0"
      />
    </div>
  )
}

type Mode = 'idle' | 'activate' | 'disable' | 'scan'

export default function PasswordRecoveryPanel(): React.JSX.Element {
  const { t } = useTranslation(RECOVERY_NS)
  const [status, setStatus] = useState<RecoveryStatus['state'] | 'CHECKING'>('CHECKING')
  const [mode, setMode] = useState<Mode>('idle')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [enrollment, setEnrollment] = useState<EnrollmentResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<RecoveryError | null>(null)
  const [notice, setNotice] = useState<'activated' | 'disabled' | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const mounted = useRef(false)
  const busyRef = useRef(false)
  const tokenRef = useRef<string | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      const token = tokenRef.current
      tokenRef.current = null
      if (token) void invokeRecovery(M.ENROLL_CANCEL, { token })
    }
  }, [])

  useEffect(() => {
    let alive = true
    setStatus('CHECKING')
    setError(null)
    void invokeRecovery<RecoveryStatus>(M.SETTINGS_STATUS, null).then(result => {
      if (!alive) return
      if (result.ok) setStatus(result.data.state)
      else {
        setStatus('UNAVAILABLE')
        setError(result.error)
      }
    })
    return () => { alive = false }
  }, [refresh])

  useEffect(() => {
    if (mode === 'activate' || mode === 'disable') passwordRef.current?.focus()
  }, [mode])

  function discardEnrollment(): void {
    const token = tokenRef.current
    tokenRef.current = null
    if (token) void invokeRecovery(M.ENROLL_CANCEL, { token })
    setEnrollment(null)
    setCode('')
  }

  useEffect(() => {
    if (!enrollment) return
    const deadline = performance.now() + enrollment.expiresInMs
    const tick = (): void => {
      const remaining = Math.max(0, Math.ceil((deadline - performance.now()) / 1000))
      setSeconds(remaining)
      if (remaining === 0 && !busyRef.current) {
        discardEnrollment()
        setMode('activate')
        setError('EXPIRED')
      }
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [enrollment])

  function open(next: 'activate' | 'disable'): void {
    if (busyRef.current) return
    discardEnrollment()
    setMode(next)
    setPassword('')
    setError(null)
    setNotice(null)
  }

  function close(): void {
    if (busyRef.current) return
    discardEnrollment()
    setPassword('')
    setMode('idle')
    setError(null)
    trigger.current?.focus()
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busyRef.current || !isAuthPasswordInput(password) || mode === 'idle' || mode === 'scan' || (mode === 'disable' && !isRecoveryCode(code))) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    const current = password
    setPassword('')
    try {
      if (mode === 'disable') {
        const result = await invokeRecovery<RecoveryStatus>(M.DISABLE, { password: current, code })
        if (!mounted.current) return
        setCode('')
        if (!result.ok) {
          setError(result.error)
          return
        }
        setStatus(result.data.state)
        setNotice('disabled')
        setMode('idle')
      } else {
        const result = await invokeRecovery<EnrollmentResult>(M.ENROLL_BEGIN, { password: current })
        if (!mounted.current) {
          if (result.ok) void invokeRecovery(M.ENROLL_CANCEL, { token: result.data.token })
          return
        }
        if (!result.ok) {
          setError(result.error)
          return
        }
        if (!isRecoveryQr(result.data.qr)) {
          void invokeRecovery(M.ENROLL_CANCEL, { token: result.data.token })
          setError('UNAVAILABLE')
          return
        }
        tokenRef.current = result.data.token
        setEnrollment(result.data)
        setMode('scan')
      }
    } finally {
      busyRef.current = false
      if (mounted.current) setBusy(false)
    }
  }

  async function confirm(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busyRef.current || !enrollment || !isRecoveryCode(code)) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    try {
      const result = await invokeRecovery<RecoveryStatus>(M.ENROLL_CONFIRM, { token: enrollment.token, code })
      if (!mounted.current) return
      setCode('')
      if (!result.ok) {
        if (result.error !== 'INVALID_CODE') {
          discardEnrollment()
          setMode('activate')
        }
        setError(result.error)
        return
      }
      tokenRef.current = null
      setEnrollment(null)
      setStatus(result.data.state)
      setNotice('activated')
      setMode('idle')
    } finally {
      busyRef.current = false
      if (mounted.current) setBusy(false)
    }
  }

  const statusKey = status === 'ACTIVE' ? 'active' : status === 'DISABLED' ? 'inactive' : status === 'CHECKING' ? 'checking' : 'unavailable'
  const remaining = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  return (
    <section className="mb-panel rounded-app-lg border border-line bg-surface p-4 sm:p-5" aria-busy={busy || status === 'CHECKING'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-app-md bg-brand-soft text-brand">
            <ShieldCheck size={22} aria-hidden />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-content">{t('title')}</h2>
            <p className="text-xs text-content-secondary">{t('enableHint')}</p>
          </div>
        </div>
        <span role="status" className={`inline-flex items-center gap-1.5 rounded-app-md px-2.5 py-1 text-xs font-medium ${status === 'ACTIVE' ? 'bg-brand-soft text-brand' : 'bg-surface-secondary text-content-secondary'}`}>
          {status === 'ACTIVE' && <Check size={14} aria-hidden />}{t(statusKey)}
        </span>
      </div>

      {mode === 'idle' ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {status === 'ACTIVE' ? (
            <button ref={trigger} type="button" className={secondary} onClick={() => open('disable')}>
              <KeyRound size={16} aria-hidden />{t('disable')}
            </button>
          ) : status === 'DISABLED' ? (
            <button ref={trigger} type="button" className={primary} onClick={() => open('activate')}>
              <Smartphone size={16} aria-hidden />{t('activate')}
            </button>
          ) : status === 'UNAVAILABLE' && (
            <button type="button" className={secondary} onClick={() => setRefresh(value => value + 1)}>{t('retry')}</button>
          )}
        </div>
      ) : (
        <div className="mt-4 border-t border-line pt-4">
          {mode === 'scan' && enrollment ? (
            <form onSubmit={event => void confirm(event)} noValidate className="mx-auto max-w-sm space-y-3 text-center">
              <BrandedQr qr={enrollment.qr} label={t('qr')} />
              <p className="text-sm text-content-secondary">{t('scan')}</p>
              <p className="text-xs tabular-nums text-content-muted">{t('countdown', { time: remaining })}</p>
              <RecoveryCodeInput value={code} onChange={value => { setCode(value); setError(null) }} label={t('code')}
                disabled={busy} invalid={error === 'INVALID_CODE'} autoFocus />
              <p className="text-xs text-content-secondary">{t('phoneHint')}</p>
              <div className="flex flex-wrap justify-center gap-2">
                <button type="submit" className={primary} disabled={busy || !isRecoveryCode(code) || seconds === 0}><Check size={16} aria-hidden />{t(busy ? 'working' : 'verify')}</button>
                <button type="button" className={secondary} disabled={busy} onClick={close}><X size={16} aria-hidden />{t('cancel')}</button>
              </div>
            </form>
          ) : (
            <form onSubmit={event => void submitPassword(event)} noValidate className="max-w-sm space-y-3">
              <p className="text-sm text-content-secondary">{t(mode === 'disable' ? 'disableHint' : 'activateHint')}</p>
              <label className="block space-y-2">
                <span className="text-sm font-medium text-content">{t('currentPassword')}</span>
                <input ref={passwordRef} type="password" dir="ltr" autoComplete="current-password" maxLength={512}
                  disabled={busy} value={password} onChange={event => { setPassword(event.target.value); setError(null) }} className={inputClass} />
              </label>
              {mode === 'disable' && <RecoveryCodeInput label={t('code')} value={code}
                onChange={value => { setCode(value); setError(null) }} disabled={busy} invalid={error === 'INVALID_CODE'} />}
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={primary} disabled={busy || !isAuthPasswordInput(password) || (mode === 'disable' && !isRecoveryCode(code))}>
                  <ChevronDown size={16} aria-hidden />{t(busy ? 'working' : mode === 'disable' ? 'disable' : 'continue')}
                </button>
                <button type="button" className={secondary} disabled={busy} onClick={close}><X size={16} aria-hidden />{t('cancel')}</button>
              </div>
            </form>
          )}
        </div>
      )}
      {error && <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-danger"><AlertCircle size={16} className="mt-0.5 shrink-0" />{t(`errors.${error}`)}</p>}
      {notice && <p role="status" className="mt-3 flex items-center gap-2 text-sm text-brand"><Check size={16} aria-hidden />{t(notice)}</p>}
    </section>
  )
}
