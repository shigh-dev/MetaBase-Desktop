// src\renderer\src\features\purchase-returns\components\PurchaseReturnWorkflowFeedback.tsx
import { useTranslation } from 'react-i18next'

export interface PurchaseReturnWorkflowFeedbackProps {
  readonly saving?: boolean
  readonly loading?: boolean
  readonly error?: string | null
  readonly success?: string | null
}

export default function PurchaseReturnWorkflowFeedback({ saving, loading, error, success }:
  PurchaseReturnWorkflowFeedbackProps): React.JSX.Element {
  const { t } = useTranslation('purchaseReturns')
  return <div aria-live="polite" className="space-y-2 text-sm">
    {(saving || loading) && <p role="status" className="text-content-secondary">
      {t(saving ? 'messages.saving' : 'messages.loading', {
        defaultValue: saving ? 'Saving…' : 'Loading…'
      })}
    </p>}
    {error && <p role="alert" className="rounded-lg border border-line p-3">
      {t(error, { defaultValue: error })}</p>}
    {!error && success && <p role="status" className="rounded-lg border border-line p-3">
      {t(success, { defaultValue: success })}</p>}
  </div>
}
