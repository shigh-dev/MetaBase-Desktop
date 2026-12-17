// src/renderer/src/features/inventory/components/InventoryWorkflowFeedback.tsx
import { AlertTriangle, CheckCircle2, LoaderCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export interface InventoryWorkflowFeedbackProps {
  readonly saving: boolean
  readonly error?: string | null
  readonly message?: string | null
}

export default function InventoryWorkflowFeedback({
  saving,
  error,
  message
}: InventoryWorkflowFeedbackProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  return (
    <div
      className={saving || error || message ? 'space-y-2 text-sm' : undefined}
    >
      <div role="status" aria-live="polite" aria-atomic="true">
        {saving ? (
          <p className="flex items-center gap-2 rounded-app-sm border border-line bg-surface-secondary p-3 text-content-secondary">
            <LoaderCircle
              size={16}
              className="shrink-0 motion-safe:animate-spin"
              aria-hidden="true"
            />
            {t('messages.saving')}
          </p>
        ) : message && !error ? (
          <p className="flex items-center gap-2 rounded-app-sm border border-line p-3 text-content">
            <CheckCircle2 size={16} className="shrink-0" aria-hidden="true" />
            {t(message)}
          </p>
        ) : null}
      </div>
      {error && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-app-sm border border-line p-3 text-danger"
        >
          <AlertTriangle size={18} className="shrink-0" aria-hidden="true" />
          {t(error)}
        </p>
      )}
    </div>
  )
}

export interface InventoryExplicitConfirmationProps {
  readonly checked: boolean
  readonly onChange: (checked: boolean) => void
  readonly disabled?: boolean
}

export function InventoryExplicitConfirmation({
  checked,
  onChange,
  disabled = false
}: InventoryExplicitConfirmationProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  return (
    <label
      className={`flex min-h-10 items-start gap-3 rounded-app-md border p-3 text-sm ${checked ? 'border-brand bg-brand-soft' : 'border-line bg-surface'} ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
    >
      <input
        type="checkbox"
        className="mt-0.5 size-4 shrink-0 accent-brand focus-visible:outline-2 focus-visible:outline-brand"
        checked={checked}
        disabled={disabled}
        onChange={(event) => {
          if (!disabled) onChange(event.target.checked)
        }}
      />
      <span>{t('forms.confirmAction')}</span>
    </label>
  )
}
