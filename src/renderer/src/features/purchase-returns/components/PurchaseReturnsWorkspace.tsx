// src/renderer/src/features/purchase-returns/components/PurchaseReturnsWorkspace.tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PurchaseReturnRecord } from '../../../../../shared/contracts/purchase-returns'
import { purchaseReturnUiButton } from '../hooks/usePurchaseReturnResources'
import type { PurchaseReturnScope } from '../hooks/usePurchaseReturnResources'
import PurchaseReturnDraftEditor from './PurchaseReturnDraftEditor'
import PurchaseReturnListPanel from './PurchaseReturnListPanel'
import PurchaseReturnDetailPanel from './PurchaseReturnDetailPanel'

type EditorMode = 'create' | 'edit' | null

export interface PurchaseReturnsWorkspaceProps {
  readonly identityKey: string
  readonly scope: PurchaseReturnScope
  readonly canView: boolean
  readonly canManage: boolean
  readonly canApprove: boolean
  readonly canConfirmLocal?: boolean
  readonly canPost: boolean
  readonly canCheckStock: boolean
  readonly canCheckCredit: boolean
  readonly canCheckIntegrity: boolean
}

export default function PurchaseReturnsWorkspace({ identityKey, scope,
  canView, canManage, canApprove, canConfirmLocal = false, canPost, canCheckStock, canCheckCredit,
  canCheckIntegrity }: PurchaseReturnsWorkspaceProps): React.JSX.Element {
  const { t } = useTranslation('purchaseReturns')
  const [selectedReturnId, setSelectedReturnId] = useState<string | null>(null)
  const [editor, setEditor] = useState<EditorMode>(null)
  const [revision, setRevision] = useState(0)
  const refresh = (): void => setRevision((value) => value + 1)
  const onSaved = (record: PurchaseReturnRecord): void => {
    if (record.legalEntityId !== scope.legalEntityId || record.branchId !== scope.branchId) {
      setEditor(null)
      setSelectedReturnId(null)
      refresh()
      return
    }
    setSelectedReturnId(record.id)
    setEditor(null)
    refresh()
  }
  if (!canView) return <p role="alert">{t('errors.ACCESS_DENIED')}</p>
  return <div className="space-y-5">
    <p className="text-xs text-content-secondary">{t('messages.sourceInvoiceGate')}</p>
    <PurchaseReturnListPanel identityKey={identityKey} scope={scope} canView={canView}
      canManage={canManage} revision={revision}
      onCreate={() => { setSelectedReturnId(null); setEditor('create') }}
      onSelect={(record) => { setSelectedReturnId(record.id); setEditor(null) }}/>
    {editor && canManage && <section className="space-y-3" aria-label={t(editor === 'edit'
      ? 'forms.edit' : 'forms.create')}>
      <PurchaseReturnDraftEditor key={`${identityKey}:${editor}:${selectedReturnId ?? 'new'}`}
        identityKey={identityKey} scope={scope} canManage={canManage}
        returnId={editor === 'edit' ? selectedReturnId : null}
        revision={revision} onSaved={onSaved} onCancel={() => setEditor(null)}/>
    </section>}
    {selectedReturnId && editor === null && <PurchaseReturnDetailPanel
      key={`${identityKey}:${selectedReturnId}`} identityKey={identityKey}
      scope={scope} returnId={selectedReturnId} canView={canView}
      canManage={canManage} canApprove={canApprove} canConfirmLocal={canConfirmLocal} canPost={canPost}
      canCheckStock={canCheckStock} canCheckCredit={canCheckCredit}
      canCheckIntegrity={canCheckIntegrity} revision={revision}
      onEdit={() => { if (canManage) setEditor('edit') }}
      onClose={() => { setSelectedReturnId(null); setEditor(null) }}
      onUpdated={refresh}/>
    }
    {selectedReturnId && editor === null && <button type="button"
      className={purchaseReturnUiButton} onClick={refresh}>
      {t('actions.refresh')}</button>}
  </div>
}
