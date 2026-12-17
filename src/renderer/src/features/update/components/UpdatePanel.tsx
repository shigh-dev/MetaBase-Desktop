// src/renderer/src/features/update/components/UpdatePanel.tsx
import { RefreshCw } from 'lucide-react'
import { useUpdate } from '../hooks/useUpdate'
export default function UpdatePanel() {
  const { state: s, t, error, busy, run, methods } = useUpdate()
  const phase = s?.phase
  const message = error || s?.error
  const loading = phase === 'downloading'
  const verifying = phase === 'verifying'
  const canCheck =
    !phase || ['idle', 'available', 'current', 'error', 'ready'].includes(phase)
  const action =
    'min-h-10 rounded-app-md px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50'
  return (
    <section
      id="updates"
      className="mb-panel min-w-0 rounded-app-lg border border-line bg-surface p-4 text-content"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">{t.title}</h2>
          {s && (
            <p className="mt-1 text-sm text-content-secondary">
              {t.idle} <bdi dir="ltr">v{s.current}</bdi>
            </p>
          )}
        </div>
        {canCheck && (
          <button
            type="button"
            className={
              action +
              ' inline-flex items-center gap-2 border border-line hover:bg-surface-secondary'
            }
            disabled={busy}
            onClick={() => void run(methods.check)}
          >
            <RefreshCw size={16} />
            {t.check}
          </button>
        )}
      </div>
      {phase && phase !== 'idle' && (
        <p role="status" className="mt-3 flex flex-wrap items-center gap-1.5 rounded-app-md bg-surface-secondary px-3 py-2 text-sm font-medium">
          {t[phase]}{' '}
          {s?.latest && phase !== 'current' && <bdi dir="ltr">v{s.latest}</bdi>}
        </p>
      )}
      {message && (
        <p role="alert" className="mt-2 rounded-app-md border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
          {message in t ? t[message as keyof typeof t] : t.error}
        </p>
      )}
      {s?.detail && phase === 'error' && (
        <p className="mt-2 text-xs text-content-secondary">
          {t.diagnostic}: <bdi dir="ltr" className="break-all">{s.detail}</bdi>
        </p>
      )}
      {s && (phase === 'available' || loading || verifying || phase === 'ready') && (
        <>
          {s.notes && (
            <p
              dir="auto"
              className="my-3 max-h-48 overflow-y-auto rounded-app-md border border-line bg-surface-secondary p-3 whitespace-pre-wrap break-words text-sm text-content-secondary"
            >
              {s.notes}
            </p>
          )}
          {loading && (
            <progress
              className="mt-3 h-2.5 w-full appearance-none overflow-hidden rounded-full bg-surface-secondary [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-bar]:bg-surface-secondary [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-brand"
              max={100}
              value={s.percent || 0}
            />
          )}
          <p
            dir="ltr"
            className="my-3 text-start text-xs tabular-nums text-content-secondary"
          >
            {loading && ((s.transferred || 0) / 1048576).toFixed(1) + ' / '}
            {((s.size || 0) / 1048576).toFixed(1)} MiB{' '}
            {loading &&
              ' · ' +
                (s.percent || 0) +
                '% · ' +
                ((s.speed || 0) / 1048576).toFixed(2) +
                ' MiB/s'}
          </p>
          <button
            type="button"
            className={action + ' bg-brand text-on-brand hover:bg-brand-hover'}
            disabled={busy}
            onClick={() => {
              if (phase === 'ready') {
                if (window.confirm(t.confirm)) void run(methods.install)
              } else void run(loading || verifying ? methods.cancel : methods.download)
            }}
          >
            {phase === 'ready' ? t.install : loading || verifying ? t.cancel : t.download}
          </button>
        </>
      )}
    </section>
  )
}
