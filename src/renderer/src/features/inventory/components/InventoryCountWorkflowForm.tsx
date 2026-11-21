import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { StockCountRecord, StockCountLineListRequest } from '../../../../../shared/contracts/stock-adjustments-counts'
import { isInventoryCountMeasureRequest, isInventoryCountReviewRequest, isInventoryCountVersionRequest } from '../../../../../shared/contracts/inventory-count-workflow'
import { inventoryApi, inventoryFormatScaled, inventoryUiButton, inventoryUiControl, useInventoryMutation, useInventoryPage } from '../hooks/useInventoryResources'
import { InventoryExplicitConfirmation } from './InventoryWorkflowFeedback'
import InventoryWorkflowFeedback from './InventoryWorkflowFeedback'

export interface InventoryCountWorkflowFormProps {
  readonly identityKey: string
  readonly count: StockCountRecord
  readonly canManage: boolean
  readonly canApprove: boolean
  readonly onSaved: (record: StockCountRecord) => void
  readonly onCancel: () => void
}
export default function InventoryCountWorkflowForm({ identityKey, count, canManage, canApprove, onSaved, onCancel }: InventoryCountWorkflowFormProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  const [page, setPage] = useState(1)
  const [lineId, setLineId] = useState('')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('COUNT_VARIANCE')
  const [accept, setAccept] = useState(true)
  const [confirmed, setConfirmed] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)
  const mutation = useInventoryMutation()
  useEffect(() => { setPage(1); setLineId(''); setQuantity(''); setReason('COUNT_VARIANCE');
    setConfirmed(false); setValidationError(null); mutation.clearError() }, [identityKey, count.id])
  const query = useMemo<StockCountLineListRequest>(() => ({ stockCountId: count.id, page, pageSize: 25 }), [count.id, page])
  const lines = useInventoryPage(identityKey, query, inventoryApi.countLines, (row, q) => row.stockCountId === q.stockCountId, count.version)
  const line = lines.items.find((item) => item.id === lineId)
  const execute = async (operation: 'START' | 'SUBMIT' | 'APPROVE' | 'POST'): Promise<void> => {
    if (mutation.saving || (operation === 'APPROVE' && !canApprove) || (operation !== 'APPROVE' && !canManage)) return
    if (operation !== 'START' && !confirmed) { setValidationError('errors.confirmRequired'); return }
    const req = { countId: count.id, version: count.version }
    if (!isInventoryCountVersionRequest(req)) { setValidationError('errors.invalidForm'); return }
    setValidationError(null)
    try {
      const result = await mutation.execute(() => operation === 'START' ? inventoryApi.startCount(req) :
        operation === 'SUBMIT' ? inventoryApi.submitCount(req) : operation === 'APPROVE' ? inventoryApi.approveCount(req) : inventoryApi.postCount(req))
      setConfirmed(false); setLineId(''); lines.refresh(); onSaved(result)
    } catch { /* hook provides error */ }
  }
  const measure = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!line || !canManage || count.status !== 'IN_PROGRESS' || mutation.saving) return
    const req = { countId: count.id, version: count.version, measurement: {
      lineId: line.id, version: line.version, countedQuantityScaled: quantity.trim(),
      quantityScale: line.quantityScale, countAttemptNumber: line.countAttemptNumber + 1
    } }
    if (!isInventoryCountMeasureRequest(req)) { setValidationError('errors.invalidForm'); return }
    setValidationError(null)
    try { const updated = await mutation.execute(() => inventoryApi.measureCount(req));
      setLineId(''); setQuantity(''); lines.refresh(); onSaved(updated) } catch { /* displayed by hook */ }
  }
  const review = async (): Promise<void> => {
    if (!line || !canManage || count.status !== 'IN_PROGRESS' || line.status !== 'REVIEW_REQUIRED' || mutation.saving) return
    const req = { countId: count.id, version: count.version, lineId: line.id,
      lineVersion: line.version, accept, reasonCode: reason.trim().toUpperCase() }
    if (!isInventoryCountReviewRequest(req) || !confirmed) { setValidationError(!confirmed ? 'errors.confirmRequired' : 'errors.invalidForm'); return }
    setValidationError(null)
    try { const updated = await mutation.execute(() => inventoryApi.reviewCount(req));
      setLineId(''); setConfirmed(false); lines.refresh(); onSaved(updated) } catch { /* displayed by hook */ }
  }
  return <section className="space-y-4 rounded-2xl border border-line bg-surface p-4" aria-label={t('forms.countWorkflow')}>
    <h2 className="text-lg font-bold">{t('forms.countWorkflow')} · <span dir="ltr">{count.countCode}</span></h2>
    <p className="text-sm">{t('fields.status')}: {t(`countStatuses.${count.status}`)} · {t('fields.version')}: {count.version}</p>
    <div className="flex flex-wrap gap-2">
      {count.status === 'DRAFT' && <button type="button" disabled={!canManage || mutation.saving} className={inventoryUiButton} onClick={() => void execute('START')}>{t('actions.startCount')}</button>}
      {count.status === 'IN_PROGRESS' && <button type="button" disabled={!canManage || mutation.saving} className={inventoryUiButton} onClick={() => void execute('SUBMIT')}>{t('actions.submitCount')}</button>}
      {count.status === 'SUBMITTED' && <button type="button" disabled={!canApprove || mutation.saving} className={inventoryUiButton} onClick={() => void execute('APPROVE')}>{t('actions.approveCount')}</button>}
      {count.status === 'APPROVED' && <button type="button" disabled={!canManage || mutation.saving} className={inventoryUiButton} onClick={() => void execute('POST')}>{t('actions.postCount')}</button>}
    </div>
    {count.status === 'IN_PROGRESS' && <div className="space-y-3 border-t border-line pt-4">
      <label className="block text-sm">{t('fields.countLine')}<select className={inventoryUiControl} value={lineId} onChange={(e) => { setLineId(e.target.value); setQuantity(''); setConfirmed(false) }}>
        <option value="">{t('placeholders.selectLine')}</option>{lines.items.map((item) => <option key={item.id} value={item.id}>
          {item.lineNumber} · {item.productId} · {t(`countLineStatuses.${item.status}`)}</option>)}
      </select></label>
      {line && <div className="space-y-3 rounded-xl bg-surface-secondary p-3 text-sm">
        <p>{t('fields.expected')}: <span dir="ltr">{inventoryFormatScaled(line.expectedQuantityScaled, line.quantityScale)}</span>
          {' · '}{t('fields.counted')}: <span dir="ltr">{inventoryFormatScaled(line.countedQuantityScaled, line.quantityScale)}</span></p>
        {line.status !== 'REVIEW_REQUIRED' ? <form className="space-y-2" onSubmit={(e) => void measure(e)}>
          <label className="block">{t('fields.countedQuantityScaled')} *<input className={inventoryUiControl} required inputMode="numeric"
            dir="ltr" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder={t('placeholders.scaledQuantity')} /></label>
          <p className="text-xs text-content-secondary">{t('messages.scaledQuantityHelp', { scale: line.quantityScale })}</p>
          <button type="submit" className={inventoryUiButton} disabled={!canManage || mutation.saving}>{t('actions.measure')}</button>
        </form> : <div className="space-y-2">
          <label className="block">{t('fields.reasonCode')}<input dir="ltr" value={reason} className={inventoryUiControl} maxLength={64}
            onChange={(e) => setReason(e.target.value.toUpperCase())} /></label>
          <label className="block">{t('fields.reviewOutcome')}<select value={accept ? 'ACCEPT' : 'REJECT'} className={inventoryUiControl}
            onChange={(e) => setAccept(e.target.value === 'ACCEPT')}><option value="ACCEPT">{t('actions.acceptVariance')}</option>
            <option value="REJECT">{t('actions.rejectVariance')}</option></select></label>
          <button type="button" className={inventoryUiButton} disabled={!canManage || mutation.saving || !confirmed} onClick={() => void review()}>{t('actions.review')}</button>
        </div>}
      </div>}
      {lines.loading && <p role="status">{t('messages.loading')}</p>}{lines.error && <p role="alert">{t(lines.error)}</p>}
      <div className="flex gap-3"><button type="button" className={inventoryUiButton} disabled={page <= 1 || lines.loading} onClick={() => { setPage((p) => p - 1); setLineId('') }}>{t('actions.previous')}</button>
        <span>{page} / {Math.max(1, Math.ceil(lines.total / 25))}</span><button type="button" className={inventoryUiButton} disabled={page * 25 >= lines.total || lines.loading}
          onClick={() => { setPage((p) => p + 1); setLineId('') }}>{t('actions.next')}</button></div>
    </div>}
    {(count.status === 'SUBMITTED' || count.status === 'IN_PROGRESS' || count.status === 'APPROVED') && <InventoryExplicitConfirmation
      checked={confirmed} onChange={setConfirmed} disabled={mutation.saving} />}
    <p className="text-xs text-content-secondary">{t('messages.countApprovalHelp')}</p>
    <InventoryWorkflowFeedback saving={mutation.saving} error={validationError ?? mutation.error}/>
    <button type="button" className={inventoryUiButton} onClick={onCancel}>{t('actions.close')}</button>
  </section>
}
