import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { InventoryTransferRecord } from '../../../../../shared/contracts/inventory-transfers'
import { isInventoryTransferCreateRequest } from '../../../../../shared/contracts/inventory-transfers'
import { inventoryApi, inventoryUiButton, inventoryUiControl, useInventoryMutation } from '../hooks/useInventoryResources'
import type { InventoryScope } from '../hooks/useInventoryResources'
import InventoryWorkflowFeedback from './InventoryWorkflowFeedback'

export interface InventoryTransferCreateFormProps {
  readonly identityKey: string
  readonly source: InventoryScope
  readonly canManage: boolean
  readonly onSaved: (record: InventoryTransferRecord) => void
  readonly onCancel: () => void
}
export default function InventoryTransferCreateForm({ identityKey, source, canManage, onSaved, onCancel }: InventoryTransferCreateFormProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  const [code, setCode] = useState('')
  const [toBranchId, setToBranchId] = useState('')
  const [toWarehouseId, setToWarehouseId] = useState('')
  const [description, setDescription] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID())
  const [validationError, setValidationError] = useState<string | null>(null)
  const mutation = useInventoryMutation()
  useEffect(() => { setCode(''); setToBranchId(''); setToWarehouseId(''); setDescription('');
    setIdempotencyKey(crypto.randomUUID()); setValidationError(null); mutation.clearError() }, [identityKey])
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!canManage || mutation.saving) return
    const request = { legalEntityId: source.legalEntityId, fromBranchId: source.branchId,
      fromWarehouseId: source.warehouseId, toBranchId: toBranchId.trim(), toWarehouseId: toWarehouseId.trim(),
      transferCode: code.trim().toUpperCase(), description: description.trim(), idempotencyKey }
    if (!isInventoryTransferCreateRequest(request)) { setValidationError('errors.invalidForm'); return }
    setValidationError(null)
    try { onSaved(await mutation.execute(() => inventoryApi.createTransfer(request))) } catch { /* error state from mutation */ }
  }
  return <form onSubmit={(e) => void submit(e)} className="space-y-4 rounded-2xl border border-line bg-surface p-4" aria-label={t('forms.createTransfer')}>
    <h2 className="text-lg font-bold">{t('forms.createTransfer')}</h2>
    <p className="text-xs text-content-secondary">{t('messages.transferBothBranches')}</p>
    <label className="block text-sm">{t('fields.code')} *<input className={inventoryUiControl} dir="ltr" required maxLength={64} value={code}
      onChange={(e) => setCode(e.target.value.toUpperCase())} /></label>
    <label className="block text-sm">{t('fields.destinationBranch')} *<input className={inventoryUiControl} dir="ltr" required maxLength={36} value={toBranchId}
      onChange={(e) => setToBranchId(e.target.value)} placeholder={t('placeholders.uuid')} /></label>
    <label className="block text-sm">{t('fields.destinationWarehouse')} *<input className={inventoryUiControl} dir="ltr" required maxLength={36} value={toWarehouseId}
      onChange={(e) => setToWarehouseId(e.target.value)} placeholder={t('placeholders.uuid')} /></label>
    <label className="block text-sm">{t('fields.description')}<textarea rows={3} className={inventoryUiControl} maxLength={500}
      value={description} onChange={(e) => setDescription(e.target.value)} /></label>
    <InventoryWorkflowFeedback saving={mutation.saving} error={validationError ?? mutation.error}/>
    <div className="flex gap-3"><button type="submit" className={inventoryUiButton} disabled={!canManage || mutation.saving}>{t('actions.createTransfer')}</button>
      <button type="button" className={inventoryUiButton} onClick={onCancel}>{t('actions.cancel')}</button></div>
  </form>
}
