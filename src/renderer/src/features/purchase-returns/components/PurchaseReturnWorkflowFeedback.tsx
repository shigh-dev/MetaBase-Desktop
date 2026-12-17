// src/renderer/src/features/purchase-returns/components/PurchaseReturnWorkflowFeedback.tsx
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export interface PurchaseReturnWorkflowFeedbackProps {
  readonly saving?: boolean
  readonly loading?: boolean
  readonly error?: string | null
  readonly success?: string | null
}

export default function PurchaseReturnWorkflowFeedback({ saving, loading, error, success }: PurchaseReturnWorkflowFeedbackProps): React.JSX.Element | null {
  const { t } = useTranslation('purchaseReturns')
  if (!saving && !loading && !error && !success) return null
  return <div aria-live="polite" aria-busy={!!(saving || loading)} className="space-y-2 text-sm">
    {(saving || loading) && <p role="status" className="flex items-center gap-2 text-content-secondary"><Loader2 size={16} aria-hidden className="shrink-0 motion-safe:animate-spin"/>{t(saving ? 'messages.saving' : 'messages.loading')}</p>}
    {error && <p role="alert" className="flex items-start gap-2 rounded-app-md border border-line p-3"><AlertCircle size={17} aria-hidden className="shrink-0"/>{t(error, { defaultValue: t('errors.INTERNAL_ERROR') })}</p>}
    {!error && !saving && !loading && success && <p role="status" className="flex items-center gap-2 rounded-app-md border border-line p-3"><CheckCircle2 size={17} aria-hidden className="shrink-0"/>{t(success, { defaultValue: t('messages.saved') })}</p>}
  </div>
}
