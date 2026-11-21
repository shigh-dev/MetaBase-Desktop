import { useTranslation } from 'react-i18next'

export interface InventoryWorkflowFeedbackProps {
  readonly saving: boolean
  readonly error?: string | null
  readonly message?: string | null
}
export default function InventoryWorkflowFeedback({ saving, error, message }: InventoryWorkflowFeedbackProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  return <div aria-live="polite" className="space-y-2 text-sm">
    {saving && <p role="status" className="text-content-secondary">{t('messages.saving')}</p>}
    {error && <p role="alert" className="text-danger">{t(error)}</p>}
    {message && !error && <p role="status" className="text-content-secondary">{t(message)}</p>}
  </div>
}

export interface InventoryExplicitConfirmationProps {
  readonly checked: boolean
  readonly onChange: (checked: boolean) => void
  readonly disabled?: boolean
}
export function InventoryExplicitConfirmation({ checked, onChange, disabled = false }: InventoryExplicitConfirmationProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  return <label className="flex min-h-11 items-center gap-3 rounded-xl border border-line p-3 text-sm">
    <input type="checkbox" className="size-4 accent-brand" checked={checked} disabled={disabled}
      onChange={(event) => onChange(event.target.checked)} />{t('forms.confirmAction')}
  </label>
}
