// src/renderer/src/features/purchase-returns/components/PurchaseReturnDraftEditor.tsx
import { useTranslation } from 'react-i18next'
import { purchaseReturnUiButton } from
  '../hooks/usePurchaseReturnResources'
import type { PurchaseReturnScope } from '../hooks/usePurchaseReturnResources'
import type { PurchaseReturnRecord } from '../../../../../shared/contracts/purchase-returns'
import PurchaseReturnDraftForm from './PurchaseReturnDraftForm'
import PurchaseReturnWorkflowFeedback from './PurchaseReturnWorkflowFeedback'

export interface PurchaseReturnDraftEditorProps {
  readonly identityKey: string
  readonly scope: PurchaseReturnScope
  readonly canManage: boolean
  readonly returnId: string | null
  readonly detail: { readonly record: PurchaseReturnRecord | null; readonly loading: boolean; readonly error: string | null; readonly refresh: () => void }
  readonly onBusyChange?: (busy: boolean) => void
  readonly onSaved: (record: PurchaseReturnRecord) => void
  readonly onCancel: () => void
}

export default function PurchaseReturnDraftEditor({ identityKey, scope, canManage,
  returnId, detail, onSaved, onCancel, onBusyChange }: PurchaseReturnDraftEditorProps): React.JSX.Element {
  const { t } = useTranslation('purchaseReturns')
  const { record, loading, error, refresh } = detail
  const matching = record && returnId === record.id && record.legalEntityId === scope.legalEntityId &&
    record.branchId === scope.branchId && record.status === 'DRAFT' ? record : null
  if (!canManage) return <p role="alert">{t('errors.ACCESS_DENIED')}</p>
  if (returnId && (loading || error || !matching)) {
    return <section className="mb-panel rounded-app-lg border border-line bg-surface p-4 space-y-3">
      <PurchaseReturnWorkflowFeedback loading={loading}
        error={error ?? (!loading ? 'errors.CONFLICT' : null)}/>
      <div className="flex gap-2">
        <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-9! py-1.5!`} onClick={refresh}
          disabled={loading}>{t('actions.refresh')}</button>
        <button type="button" className={`${purchaseReturnUiButton} rounded-app-md! min-h-9! py-1.5!`} onClick={onCancel}>
          {t('actions.cancel')}</button>
      </div>
    </section>
  }
  return <PurchaseReturnDraftForm key={`${identityKey}:${returnId ?? 'new'}:${record?.version ?? 0}`}
    identityKey={identityKey} scope={scope} canManage={canManage}
    {...(matching ? { initial: matching } : {})} onSaved={onSaved} onCancel={onCancel} onBusyChange={onBusyChange}/>
}
