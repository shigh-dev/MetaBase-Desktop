// src\renderer\src\features\sales\components\SalesOrderWorkflowFeedback.tsx
import { useTranslation } from 'react-i18next'

export default function SalesOrderWorkflowFeedback({loading = false, error = null,
  success = null}: {readonly loading?: boolean; readonly error?: string | null;
  readonly success?: string | null}): React.JSX.Element | null {
  const {t} = useTranslation('sales')
  if (!loading && !error && !success) return null
  return <div role={error ? 'alert' : 'status'} aria-live={error ? 'assertive' : 'polite'}
    className="rounded-xl border border-line bg-surface-secondary p-3 text-sm">
    {loading ? t('states.loading', {defaultValue: 'Processing…'}) :
      error ? t(error, {defaultValue: t('errors.INTERNAL_ERROR', {defaultValue: 'Operation failed.'})}) :
      t(success ?? '', {defaultValue: 'Saved.'})}
  </div>
}
