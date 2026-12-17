// src/renderer/src/features/purchasing/components/PurchasingWorkflowFeedback.tsx
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export interface PurchasingWorkflowFeedbackProps {
  readonly saving?: boolean
  readonly loading?: boolean
  readonly error?: string | null
  readonly success?: string | null
}

export default function PurchasingWorkflowFeedback({ saving, loading, error, success }: PurchasingWorkflowFeedbackProps) {
  const { t } = useTranslation('purchasing')
  if (!saving && !loading && !error && !success) return null
  return <div className="space-y-2 text-sm" aria-live="polite" aria-busy={!!(saving || loading)}>
    {(saving || loading) && <p role="status" className="flex items-center gap-2 text-content-secondary">
      <Loader2 size={16} className="shrink-0 motion-safe:animate-spin" aria-hidden/>{t(saving ? 'messages.saving' : 'messages.loading')}
    </p>}
    {error && <p role="alert" className="flex items-start gap-2 rounded-app-md border border-line p-3 text-content">
      <AlertCircle size={17} className="shrink-0" aria-hidden/>{t(error, { defaultValue: t('errors.INTERNAL_ERROR') })}
    </p>}
    {!error && success && !saving && !loading && <p role="status" className="flex items-center gap-2 rounded-app-md border border-line p-3 text-content">
      <CheckCircle2 size={17} className="shrink-0" aria-hidden/>{t(success)}
    </p>}
  </div>
}
