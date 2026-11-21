import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { STOCK_COUNT_TYPES } from '../../../../../shared/contracts/stock-adjustments-counts'
import type { StockCountRecord, StockCountType } from '../../../../../shared/contracts/stock-adjustments-counts'
import { isInventoryCountCreateRequest } from '../../../../../shared/contracts/inventory-count-workflow'
import { inventoryApi, inventoryUiButton, inventoryUiControl, useInventoryMutation } from '../hooks/useInventoryResources'
import type { InventoryScope } from '../hooks/useInventoryResources'
import InventoryWorkflowFeedback from './InventoryWorkflowFeedback'

export interface InventoryCountCreateFormProps {
  readonly identityKey: string
  readonly scope: InventoryScope
  readonly canManage: boolean
  readonly onSaved: (record: StockCountRecord) => void
  readonly onCancel: () => void
}
const enabledCountTypes = STOCK_COUNT_TYPES.filter((value) => value !== 'OPENING')
export default function InventoryCountCreateForm({ identityKey, scope, canManage, onSaved, onCancel }: InventoryCountCreateFormProps): React.JSX.Element {
  const { t } = useTranslation('inventory')
  const [code, setCode] = useState('')
  const [type, setType] = useState<StockCountType>('CYCLE')
  const [isBlindCount, setBlind] = useState(true)
  const [storageLocationId, setLocationId] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)
  const mutation = useInventoryMutation()
  useEffect(() => { setCode(''); setType('CYCLE'); setBlind(true); setLocationId(''); setValidationError(null); mutation.clearError() }, [identityKey])
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!canManage || mutation.saving) return
    const request = { ...scope, countCode: code.trim().toUpperCase(), type, isBlindCount,
      ...(storageLocationId.trim() ? { storageLocationId: storageLocationId.trim() } : {}) }
    if (!isInventoryCountCreateRequest(request) || request.type === 'OPENING') {
      setValidationError('errors.invalidForm'); return
    }
    setValidationError(null)
    try { onSaved(await mutation.execute(() => inventoryApi.createCount(request))) } catch { /* error state displayed by hook */ }
  }
  return <form onSubmit={(e) => void submit(e)} className="space-y-4 rounded-2xl border border-line bg-surface p-4" aria-label={t('forms.createCount')}>
    <h2 className="text-lg font-bold">{t('forms.createCount')}</h2>
    <label className="block text-sm">{t('fields.code')} *<input className={inventoryUiControl} value={code} required maxLength={64} dir="ltr"
      onChange={(event) => setCode(event.target.value.toUpperCase())} /></label>
    <label className="block text-sm">{t('fields.type')}<select className={inventoryUiControl} value={type}
      onChange={(event) => setType(event.target.value as StockCountType)}>
      {enabledCountTypes.map((item) => <option key={item} value={item}>{t(`countTypes.${item}`)}</option>)}
    </select></label>
    <label className="block text-sm">{t('fields.locationOptional')}<input className={inventoryUiControl} dir="ltr" value={storageLocationId}
      maxLength={36} placeholder={t('placeholders.optionalUuid')} onChange={(event) => setLocationId(event.target.value)} /></label>
    <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={isBlindCount}
      onChange={(event) => setBlind(event.target.checked)} />{t('fields.blindCount')}</label>
    <p className="text-xs text-content-secondary">{t('messages.countSnapshotHelp')}</p>
    <InventoryWorkflowFeedback saving={mutation.saving} error={validationError ?? mutation.error}/>
    <div className="flex gap-3"><button type="submit" className={inventoryUiButton} disabled={!canManage || mutation.saving}>{t('actions.createCount')}</button>
      <button type="button" className={inventoryUiButton} onClick={onCancel}>{t('actions.cancel')}</button></div>
  </form>
}
