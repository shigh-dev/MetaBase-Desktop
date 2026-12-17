import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import WarehouseFieldsEditor from './WarehouseFieldsEditor'
import type { WarehouseFieldSpec } from './WarehouseFieldsEditor'
import { STORAGE_BIN_TYPES, isCreateStorageBinRequest, isUpdateStorageBinRequest } from '../../../../../shared/contracts/storage-bins'
import type { StorageBinRecord, CreateStorageBinRequest, UpdateStorageBinRequest } from '../../../../../shared/contracts/storage-bins'
import { warehouseBinsApi } from '../hooks/useWarehouseBins'
export interface StorageBinFormProps {
  readonly identityKey: string
  readonly record: StorageBinRecord | null
  readonly warehouseId: string
  readonly storageLocationId: string
  readonly canManage: boolean
  readonly canManageSensitive: boolean
  readonly onSaved: (record: StorageBinRecord) => void
  readonly onCancel: () => void
}
const fields: readonly WarehouseFieldSpec[] = [
  { key: 'name', type: 'text', maxLength: 160 },
  { key: 'description', type: 'textarea', maxLength: 4000 },
  { key: 'type', type: 'select', options: STORAGE_BIN_TYPES, optionNamespace: 'binTypes' },
  { key: 'barcode', type: 'text', maxLength: 120 },
  { key: 'positionLabel', type: 'text', maxLength: 100 },
  { key: 'shelfLevel', type: 'integer', min: 0, max: 1000000 },
  { key: 'positionIndex', type: 'integer', min: 0, max: 1000000 },
  { key: 'isDefault', type: 'checkbox' },
  { key: 'allowPicking', type: 'checkbox', group: 'operations' },
  { key: 'allowPutaway', type: 'checkbox', group: 'operations' },
  { key: 'allowReservations', type: 'checkbox', group: 'operations' },
  { key: 'allowMixedProducts', type: 'checkbox', group: 'operations' },
  { key: 'allowMixedLots', type: 'checkbox', group: 'operations' },
  { key: 'requiresQualityInspection', type: 'checkbox', group: 'operations' },
  { key: 'isQuarantineBin', type: 'checkbox', group: 'operations' },
  { key: 'capacityWeightGrams', type: 'bigint', group: 'capacity', sensitive: true },
  { key: 'capacityVolumeCubicMm', type: 'bigint', group: 'capacity', sensitive: true },
  { key: 'capacityItemCount', type: 'bigint', group: 'capacity', sensitive: true },
  { key: 'minimumTemperatureMilliCelsius', type: 'integer', group: 'capacity', sensitive: true, min: -273150, max: 2000000 },
  { key: 'maximumTemperatureMilliCelsius', type: 'integer', group: 'capacity', sensitive: true, min: -273150, max: 2000000 },
  { key: 'operationalSettings', type: 'json', group: 'advanced', sensitive: true },
  { key: 'sortOrder', type: 'integer', group: 'advanced', min: -1000000, max: 1000000 },
]

export default function StorageBinForm({ record, identityKey, warehouseId, storageLocationId, canManage, canManageSensitive, onSaved, onCancel }: StorageBinFormProps): React.JSX.Element {
  const { t } = useTranslation('warehouses')
  const [code, setCode] = useState('')
  useEffect(() => { setCode('') }, [identityKey, record?.id])
  const codeField = record ? null : <label className="block"><span className="mb-1 block text-xs font-semibold">{t('fields.code')}</span><input required maxLength={40} pattern="[A-Z][A-Z0-9_-]{1,39}" dir="ltr" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="min-h-10 w-full rounded-app-md border border-line bg-surface px-3" /></label>

  const save = async (changes: Readonly<Record<string, unknown>>): Promise<StorageBinRecord> => {
    if (record) {
      const request = { storageBinId: record.id, version: record.version, changes }
      if (!isUpdateStorageBinRequest(request)) throw new Error('errors.invalidRequest')
      return warehouseBinsApi.update(request as UpdateStorageBinRequest)
    }
    const request = { ...changes, warehouseId, storageLocationId, code: code.trim().toUpperCase() }
    if (!isCreateStorageBinRequest(request)) throw new Error('errors.invalidRequest')
    return warehouseBinsApi.create(request as CreateStorageBinRequest)
  }
  return <div className="space-y-3">
    {codeField}
    <WarehouseFieldsEditor<StorageBinRecord> key={`${identityKey}:${record?.id ?? 'new'}:${record?.version ?? 0}`}
      identityKey={identityKey} recordId={record?.id ?? null} recordVersion={record?.version}
      initial={record ?? { name: '', type: STORAGE_BIN_TYPES[0], isDefault: false } }
      fields={fields} code={record?.code} onSave={save} onSaved={onSaved} onCancel={onCancel}
      canManage={canManage && !record?.isSystemProtected && record?.status !== 'ARCHIVED'}
      canManageSensitive={canManageSensitive}
      title={t(record ? 'forms.edit' : 'forms.create', { resource: t('resources.bin') })} />
  </div>
}
