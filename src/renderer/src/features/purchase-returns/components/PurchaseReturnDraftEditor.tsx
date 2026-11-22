// src\renderer\src\features\purchase-returns\components\PurchaseReturnDraftEditor.tsx
import { useTranslation } from 'react-i18next'
import { purchaseReturnApi, usePurchaseReturnRecord, purchaseReturnUiButton } from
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
  readonly revision: number
  readonly onSaved: (record: PurchaseReturnRecord) => void
  readonly onCancel: () => void
}

export default function PurchaseReturnDraftEditor({ identityKey, scope, canManage,
  returnId, revision, onSaved, onCancel }: PurchaseReturnDraftEditorProps): React.JSX.Element {
  const { t } = useTranslation('purchaseReturns')
  const request = canManage && returnId ? { ...scope, returnId } : null
  const { record, loading, error, refresh } = usePurchaseReturnRecord(identityKey, request,
    purchaseReturnApi.get, (value, q) => value.id === q.returnId &&
      value.legalEntityId === q.legalEntityId && value.branchId === q.branchId, revision)
  if (!canManage) return <p role="alert">{t('errors.ACCESS_DENIED')}</p>
  if (returnId && (loading || error || !record || record.status !== 'DRAFT')) {
    return <section className="rounded-2xl border border-line bg-surface p-4 space-y-3">
      <PurchaseReturnWorkflowFeedback loading={loading}
        error={error ?? (!loading ? 'errors.CONFLICT' : null)}/>
      <div className="flex gap-2">
        <button type="button" className={purchaseReturnUiButton} onClick={refresh}
          disabled={loading}>{t('actions.refresh')}</button>
        <button type="button" className={purchaseReturnUiButton} onClick={onCancel}>
          {t('actions.cancel')}</button>
      </div>
    </section>
  }
  return <PurchaseReturnDraftForm key={`${identityKey}:${returnId ?? 'new'}:${record?.version ?? 0}`}
    identityKey={identityKey} scope={scope} canManage={canManage}
    {...(record ? { initial: record } : {})} onSaved={onSaved} onCancel={onCancel}/>
}
