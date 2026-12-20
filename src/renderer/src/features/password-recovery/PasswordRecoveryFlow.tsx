// src/renderer/src/features/password-recovery/PasswordRecoveryFlow.tsx

import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertCircle, ArrowLeft, Check, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import BrandLogo from '@renderer/components/BrandLogo'
import { isNewAuthPassword } from '../../../../shared/contracts/auth'
import { RECOVERY_METHODS as M, isRecoveryCode } from '../../../../shared/contracts/password-recovery'
import type {
  RecoveryError, RecoveryGrant, RecoveryResetResult, RecoveryStatus
} from '../../../../shared/contracts/password-recovery'
import RecoveryCodeInput from './components/RecoveryCodeInput'
import { invokeRecovery, RECOVERY_NS } from './translations'

const actionClass = 'flex min-h-11 w-full items-center justify-center gap-2 rounded-app-md bg-brand px-4 py-2.5 text-sm font-semibold text-on-brand hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50'
const backClass = 'flex min-h-10 items-center justify-center gap-2 rounded-app-md px-3 text-sm font-medium text-content-secondary hover:bg-surface-secondary hover:text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'
const fieldClass = 'h-12 w-full rounded-app-md border border-line bg-field px-3 text-sm text-content outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:opacity-50'

interface Props {
  onBack: () => void
  onComplete: (username: string) => void
}

export default function PasswordRecoveryFlow({ onBack, onComplete }: Props): React.JSX.Element {
  const { t } = useTranslation(RECOVERY_NS)
  const [status, setStatus] = useState<RecoveryStatus['state'] | 'CHECKING'>('CHECKING')
  const [retry, setRetry] = useState(0)
  const [code, setCode] = useState('')
  const [grant, setGrant] = useState<RecoveryGrant | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<RecoveryError | null>(null)
  const mounted = useRef(false)
  const busyRef = useRef(false)
  const grantRef = useRef<string | null>(null)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      const token = grantRef.current
      grantRef.current = null
      if (token) void invokeRecovery(M.CANCEL, { token })
    }
  }, [])

  useEffect(() => {
    let alive = true
    setStatus('CHECKING')
    setError(null)
    void invokeRecovery<RecoveryStatus>(M.STATUS, null).then(result => {
      if (!alive) return
      if (!result.ok) {
        setStatus('UNAVAILABLE')
        setError(result.error)
      } else {
        setStatus(result.data.state)
      }
    })
    return () => { alive = false }
  }, [retry])

  function clearGrant(): void {
    const token = grantRef.current
    grantRef.current = null
    if (token) void invokeRecovery(M.CANCEL, { token })
    setGrant(null)
    setNewPassword('')
    setConfirmation('')
    setVisible(false)
  }

  useEffect(() => {
    if (!grant) return
    const timer = window.setTimeout(() => {
      // Don't race cancellation against a password commit already in progress.
      if (!busyRef.current) {
        clearGrant()
        setCode('')
        setError('EXPIRED')
      }
    }, grant.expiresInMs)
    return () => window.clearTimeout(timer)
  }, [grant])

  async function verify(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busyRef.current || !isRecoveryCode(code)) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    try {
      const result = await invokeRecovery<RecoveryGrant>(M.VERIFY, { code })
      if (!mounted.current) {
        if (result.ok) void invokeRecovery(M.CANCEL, { token: result.data.token })
        return
      }
      setCode('')
      if (!result.ok) {
        setError(result.error)
        return
      }
      grantRef.current = result.data.token
      setGrant(result.data)
    } finally {
      busyRef.current = false
      if (mounted.current) setBusy(false)
    }
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busyRef.current || !grant || !isNewAuthPassword(newPassword) || newPassword !== confirmation) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    try {
      const result = await invokeRecovery<RecoveryResetResult>(M.RESET, {
        token: grant.token, newPassword, confirmPassword: confirmation
      })
      if (!mounted.current) return
      if (!result.ok) {
        if (result.error === 'EXPIRED' || result.error === 'UNAVAILABLE' || result.error === 'ACCESS_DENIED') {
          clearGrant()
          setCode('')
        }
        setError(result.error)
        return
      }
      grantRef.current = null
      setNewPassword('')
      setConfirmation('')
      setGrant(null)
      onComplete(result.data.username)
    } finally {
      busyRef.current = false
      if (mounted.current) setBusy(false)
    }
  }

  function back(): void {
    if (busyRef.current) return
    clearGrant()
    setCode('')
    onBack()
  }

  const issue = error ?? (status === 'DISABLED' ? 'NOT_ENABLED' : status === 'UNAVAILABLE' ? 'UNAVAILABLE' : null)
  return (
    <section className="space-y-5" aria-busy={busy || status === 'CHECKING'}>
      <div className="space-y-2 text-center">
        <BrandLogo size="xl" className="mx-auto size-20!" />
        <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">{t(grant ? 'resetTitle' : 'title')}</h2>
        {!grant && status === 'ACTIVE' && <p className="text-sm leading-relaxed text-content-secondary">{t('codeHint')}</p>}
      </div>

      {status === 'CHECKING' ? (
        <p role="status" className="py-4 text-center text-sm text-content-secondary">{t('checking')}</p>
      ) : status !== 'ACTIVE' ? (
        <div className="space-y-3">
          {issue && <p role="alert" className="flex items-start gap-2 rounded-app-md border border-line p-3 text-sm text-content-secondary"><AlertCircle size={17} className="mt-0.5 shrink-0" />{t(`errors.${issue}`)}</p>}
          {status === 'UNAVAILABLE' && <button type="button" className={actionClass} onClick={() => setRetry(value => value + 1)}>{t('retry')}</button>}
        </div>
      ) : grant ? (
        <form noValidate onSubmit={event => void save(event)} className="space-y-3">
          <label className="block space-y-2">
            <span className="text-sm font-medium">{t('newPassword')}</span>
            <span dir="ltr" className="relative block">
              <input autoFocus dir="ltr" type={visible ? 'text' : 'password'} autoComplete="new-password"
                value={newPassword} maxLength={128} disabled={busy} onChange={event => { setNewPassword(event.target.value); setError(null) }}
                className={fieldClass + ' pe-12'} />
              <button type="button" onClick={() => setVisible(value => !value)} disabled={busy}
                aria-label={t(visible ? 'hidePassword' : 'showPassword')} aria-pressed={visible}
                className="absolute end-1 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-app-md text-content-muted hover:bg-surface-secondary">
                {visible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
              </button>
            </span>
          </label>
          <label className="block space-y-2">
            <span className="text-sm font-medium">{t('confirmPassword')}</span>
            <input dir="ltr" type={visible ? 'text' : 'password'} autoComplete="new-password"
              value={confirmation} maxLength={128} disabled={busy} onChange={event => { setConfirmation(event.target.value); setError(null) }} className={fieldClass} />
          </label>
          {newPassword && (!isNewAuthPassword(newPassword) || (confirmation && confirmation !== newPassword)) &&
            <p className="text-xs text-content-secondary">{t('errors.PASSWORD_POLICY')}</p>}
          {error && <p role="alert" className="flex gap-2 text-sm text-danger"><AlertCircle size={16} className="mt-0.5 shrink-0" />{t(`errors.${error}`)}</p>}
          <button type="submit" disabled={busy || !isNewAuthPassword(newPassword) || newPassword !== confirmation} className={actionClass}>
            <Check size={18} aria-hidden />{t(busy ? 'working' : 'save')}
          </button>
        </form>
      ) : (
        <form onSubmit={event => void verify(event)} noValidate className="space-y-3">
          <RecoveryCodeInput value={code} onChange={value => { setCode(value); setError(null) }}
            label={t('code')} disabled={busy} invalid={error === 'INVALID_CODE'} autoFocus />
          {error && <p role="alert" className="flex items-start gap-2 text-sm text-danger"><AlertCircle size={16} className="mt-0.5 shrink-0" />{t(`errors.${error}`)}</p>}
          {error === 'INVALID_CODE' && <p className="text-xs text-content-secondary">{t('clockHint')}</p>}
          <button type="submit" disabled={busy || !isRecoveryCode(code)} className={actionClass}>
            {busy ? <KeyRound size={18} aria-hidden /> : <ShieldCheck size={19} aria-hidden />}{t(busy ? 'working' : 'verify')}
          </button>
        </form>
      )}
      <button type="button" onClick={back} disabled={busy} className={backClass + ' mx-auto'}>
        <ArrowLeft size={17} aria-hidden className="rtl:rotate-180" />{t('back')}
      </button>
    </section>
  )
}
