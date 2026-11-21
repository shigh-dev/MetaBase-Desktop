import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WarehouseRecord } from '../../../../../shared/contracts/warehouses'
import { WAREHOUSE_CHANGEABLE_STATUSES, isWarehouseStatusRequest } from '../../../../../shared/contracts/warehouses'
import type { StorageLocationRecord } from '../../../../../shared/contracts/storage-locations'
import { STORAGE_LOCATION_STATUSES, isStorageLocationStatusRequest } from '../../../../../shared/contracts/storage-locations'
import type { StorageBinRecord } from '../../../../../shared/contracts/storage-bins'
import { STORAGE_BIN_STATUSES, isStorageBinStatusRequest } from '../../../../../shared/contracts/storage-bins'
import { warehousesApi } from '../hooks/useWarehouseCore'
import { warehouseLocationsApi } from '../hooks/useWarehouseLocations'
import { warehouseBinsApi } from '../hooks/useWarehouseBins'
import { useWarehouseMutation } from '../hooks/useWarehouseResources'

type Target = { readonly kind: 'warehouse'; readonly record: WarehouseRecord } |
  { readonly kind: 'location'; readonly record: StorageLocationRecord } |
  { readonly kind: 'bin'; readonly record: StorageBinRecord }
export interface WarehouseStatusFormProps {
  readonly identityKey: string
  readonly target: Target
  readonly canManageStatus: boolean
  readonly onSaved: () => void
  readonly onCancel: () => void
}
export default function WarehouseStatusForm({ identityKey, target, canManageStatus, onSaved, onCancel }: WarehouseStatusFormProps): React.JSX.Element {
  const { t } = useTranslation('warehouses')
  const options = target.kind === 'warehouse' ? WAREHOUSE_CHANGEABLE_STATUSES :
    target.kind === 'location' ? STORAGE_LOCATION_STATUSES : STORAGE_BIN_STATUSES
  const [status, setStatus] = useState<string>(target.record.status)
  const [reasonCode, setReasonCode] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const mutation = useWarehouseMutation()
  useEffect(() => { setStatus(target.record.status); setReasonCode(''); setConfirmed(false); setLocalError(null); mutation.clearError() }, [identityKey, target.kind, target.record.id, target.record.version])
  const requiresConfirmation = status === 'ARCHIVED' || status === 'CLOSED'
  const save = async (): Promise<void> => {
    if (!canManageStatus || mutation.saving || target.record.isSystemProtected || target.record.status === 'ARCHIVED') return
    if (requiresConfirmation && !confirmed) { setLocalError('errors.confirmRequired'); return }
    try {
      if (target.kind === 'warehouse') {
        const request = { warehouseId: target.record.id, version: target.record.version, status, reasonCode: reasonCode.trim() || null }
        if (!isWarehouseStatusRequest(request)) throw new Error('errors.invalidRequest')
        await mutation.execute(() => warehousesApi.changeStatus(request))
      } else if (target.kind === 'location') {
        const request = { storageLocationId: target.record.id, version: target.record.version, status, reasonCode: reasonCode.trim() || null }
        if (!isStorageLocationStatusRequest(request)) throw new Error('errors.invalidRequest')
        await mutation.execute(() => warehouseLocationsApi.changeStatus(request))
      } else {
        const request = { storageBinId: target.record.id, version: target.record.version, status, reasonCode: reasonCode.trim() || null }
        if (!isStorageBinStatusRequest(request)) throw new Error('errors.invalidRequest')
        await mutation.execute(() => warehouseBinsApi.changeStatus(request))
      }
      onSaved()
    } catch (error: unknown) {
      if (error instanceof Error && error.message.startsWith('errors.')) setLocalError(error.message)
    }
  }
  const group = target.kind === 'warehouse' ? 'statuses' : target.kind === 'location' ? 'locationStatuses' : 'binStatuses'
  return <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void save() }}>
    <h2 className="text-lg font-bold text-content">{t('forms.changeStatus')}</h2>
    <p className="text-sm text-content-secondary">{target.record.code} · {t(`${group}.${target.record.status}`)}</p>
    <label className="block text-sm"><span className="mb-2 block">{t('fields.status')}</span>
      <select value={status} onChange={(event) => { setStatus(event.target.value); setConfirmed(false) }}
        disabled={!canManageStatus || mutation.saving || target.record.isSystemProtected || target.record.status === 'ARCHIVED'}
        className="min-h-11 w-full rounded-xl border border-line bg-surface px-3">
        {!options.includes(target.record.status as never) && <option value={target.record.status}>{t(`${group}.${target.record.status}`)}</option>}
        {options.map((option) => <option key={option} value={option}>{t(`${group}.${option}`)}</option>)}
      </select>
    </label>
    <label className="block text-sm"><span className="mb-2 block">{t('fields.reasonCode')}</span>
      <input maxLength={120} value={reasonCode} onChange={(event) => setReasonCode(event.target.value)}
        className="min-h-11 w-full rounded-xl border border-line bg-surface px-3" disabled={mutation.saving}/>
    </label>
    {requiresConfirmation && <label className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm">
      <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1 size-4 accent-brand" />
      {t('form.confirmPermanentStatus')}
    </label>}
    {(localError || mutation.error) && <p role="alert" className="text-sm text-danger">{t(localError ?? mutation.error ?? 'errors.UNKNOWN')}</p>}
    <div className="flex justify-end gap-3">
      <button type="button" onClick={onCancel} disabled={mutation.saving} className="min-h-11 rounded-xl border border-line px-5">{t('actions.cancel')}</button>
      <button type="submit" disabled={!canManageStatus || mutation.saving || target.record.isSystemProtected || target.record.status === 'ARCHIVED' || status === target.record.status}
        className="min-h-11 rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-50">{t(mutation.saving ? 'actions.saving' : 'actions.save')}</button>
    </div>
  </form>
}
