// src/renderer/src/features/sales/components/SalesOrderWorkflowFeedback.tsx
import { useTranslation } from 'react-i18next'

function isTranslationKey(value: string): boolean {
  return /^(?:errors|states|messages)\.[A-Za-z][A-Za-z0-9_.]*$/.test(value)
}

export default function SalesOrderWorkflowFeedback({
  loading = false, error = null, success = null
}: {
  readonly loading?: boolean
  readonly error?: string | null
  readonly success?: string | null
}): React.JSX.Element | null {
  const { t } = useTranslation('sales')
  if (!loading && !error && !success) return null
  const fallback = t('errors.INTERNAL_ERROR')
  const errorKey = error && isTranslationKey(error) ? error : 'errors.INTERNAL_ERROR'
  const successKey = success && isTranslationKey(success) ? success : ''
  return <div
    role={error ? 'alert' : 'status'}
    aria-live={error ? 'assertive' : 'polite'}
    aria-busy={loading}
    className={`rounded-app-md border px-3 py-2 text-sm ${error ?
      'border-red-500/40 bg-surface text-red-600' :
      'border-line bg-surface text-content-secondary'}`}
  >
    {error ? t(errorKey, { defaultValue: fallback }) :
      loading ? t('states.loading') :
        successKey ? t(successKey, { defaultValue: t('actions.save') }) :
          t('actions.save')}
  </div>
}
