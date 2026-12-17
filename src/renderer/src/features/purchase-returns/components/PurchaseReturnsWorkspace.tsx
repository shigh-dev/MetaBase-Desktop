// src/renderer/src/features/purchase-returns/components/PurchaseReturnsWorkspace.tsx
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PurchaseReturnRecord } from '../../../../../shared/contracts/purchase-returns'
import { purchaseReturnApi, usePurchaseReturnRecord } from '../hooks/usePurchaseReturnResources'
import type { PurchaseReturnScope } from '../hooks/usePurchaseReturnResources'
const PurchaseReturnDraftEditor = lazy(() => import('./PurchaseReturnDraftEditor'))
import PurchaseReturnListPanel from './PurchaseReturnListPanel'
const PurchaseReturnDetailPanel = lazy(() => import('./PurchaseReturnDetailPanel'))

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
  readonly onScopeLocked?: (locked: boolean) => void
}

export default function PurchaseReturnsWorkspace({ identityKey, scope,
  canView, canManage, canApprove, canConfirmLocal = false, canPost, canCheckStock, canCheckCredit,
  canCheckIntegrity, onScopeLocked }: PurchaseReturnsWorkspaceProps): React.JSX.Element {
  const { t } = useTranslation('purchaseReturns')
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const [selectedReturnId, setSelectedReturnId] = useState<string | null>(null)
  const [editor, setEditor] = useState<EditorMode>(null)
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const scopeLocked = canView && (!!editor || !!selectedReturnId || busy)
  useEffect(() => { onScopeLocked?.(scopeLocked); return () => onScopeLocked?.(false) }, [onScopeLocked, scopeLocked])
  const request = canView && selectedReturnId && editor !== 'create' ? { ...scope, returnId: selectedReturnId } : null
  const detail = usePurchaseReturnRecord(identityKey, request, purchaseReturnApi.get,
    (value, q) => value.id === q.returnId && value.legalEntityId === q.legalEntityId && value.branchId === q.branchId, revision)
  const refresh = (): void => setRevision(value => value + 1)
  const onSaved = (record: PurchaseReturnRecord): void => {
    if (!mounted.current) return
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
  return <div className="space-y-3">
    {!editor && !selectedReturnId && <PurchaseReturnListPanel identityKey={identityKey} scope={scope} canView={canView}
      canManage={canManage} revision={revision}
      onCreate={() => { setSelectedReturnId(null); setEditor('create') }}
      onSelect={(record) => { setSelectedReturnId(record.id); setEditor(null) }}/>}
    <Suspense fallback={<p role="status" className="text-sm text-content-secondary">{t('messages.loading')}</p>}>
    {editor && canManage && <section className="space-y-3" aria-label={t(editor === 'edit'
      ? 'forms.edit' : 'forms.create')}>
      <PurchaseReturnDraftEditor key={`${identityKey}:${editor}:${selectedReturnId ?? 'new'}`}
        identityKey={identityKey} scope={scope} canManage={canManage}
        returnId={editor === 'edit' ? selectedReturnId : null}
        detail={detail} onSaved={onSaved} onBusyChange={setBusy} onCancel={() => { if (!busy) setEditor(null) }}/>
    </section>}
    {selectedReturnId && editor === null && <PurchaseReturnDetailPanel
      key={`${identityKey}:${selectedReturnId}`} identityKey={identityKey}
      scope={scope} returnId={selectedReturnId} canView={canView} detail={detail}
      canManage={canManage} canApprove={canApprove} canConfirmLocal={canConfirmLocal} canPost={canPost}
      canCheckStock={canCheckStock} canCheckCredit={canCheckCredit}
      canCheckIntegrity={canCheckIntegrity} revision={revision}
      onEdit={() => { if (canManage && !busy && detail.record?.status === 'DRAFT') setEditor('edit') }}
      onBusyChange={setBusy}
      onClose={() => { if (!busy) { setSelectedReturnId(null); setEditor(null) } }}
      onUpdated={refresh}/>
    }
    </Suspense>
    {editor && !canManage && <div className="space-y-2"><p role="alert">{t('errors.ACCESS_DENIED')}</p><button type="button" className="rounded-app-sm border border-line px-3 py-2 text-sm" onClick={() => { setEditor(null); setBusy(false) }}>{t('actions.cancel')}</button></div>}
  </div>
}
