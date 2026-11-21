// src\renderer\src\features\purchasing\components\PurchasingWorkflowFeedback.tsx
import { useTranslation } from 'react-i18next'

export interface PurchasingWorkflowFeedbackProps {
  readonly saving?: boolean
  readonly loading?: boolean
  readonly error?: string | null
  readonly success?: string | null
}

export default function PurchasingWorkflowFeedback({ saving, loading, error, success }: PurchasingWorkflowFeedbackProps) {
  const { t } = useTranslation('purchasing')
  return <div aria-live="polite" className="space-y-2 text-sm">
    {(saving || loading) && <p role="status" className="text-content-secondary">{t(saving ? 'messages.saving' : 'messages.loading')}</p>}
    {error && <p role="alert" className="rounded-lg border border-line p-3 text-content">{t(error)}</p>}
    {!error && success && <p role="status" className="rounded-lg border border-line p-3 text-content">{t(success)}</p>}
  </div>
}
