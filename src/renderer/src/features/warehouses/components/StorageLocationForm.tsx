import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import WarehouseFieldsEditor from './WarehouseFieldsEditor'
import type { WarehouseFieldSpec } from './WarehouseFieldsEditor'
import { STORAGE_LOCATION_TYPES, isCreateStorageLocationRequest, isUpdateStorageLocationRequest } from '../../../../../shared/contracts/storage-locations'
import type { StorageLocationRecord, CreateStorageLocationRequest, UpdateStorageLocationRequest } from '../../../../../shared/contracts/storage-locations'
import { warehouseLocationsApi } from '../hooks/useWarehouseLocations'
export interface StorageLocationFormProps {
  readonly identityKey: string
  readonly record: StorageLocationRecord | null
  readonly warehouseId: string
  readonly canManage: boolean
  readonly canManageSensitive: boolean
  readonly onSaved: (record: StorageLocationRecord) => void
  readonly onCancel: () => void
}
const fields: readonly WarehouseFieldSpec[] = [
  { key: 'name', type: 'text', required: true, maxLength: 160 },
  { key: 'description', type: 'textarea', maxLength: 4000 },
  { key: 'type', type: 'select', options: STORAGE_LOCATION_TYPES, optionNamespace: 'locationTypes' },
  { key: 'floorCode', type: 'text', maxLength: 40 },
  { key: 'zoneCode', type: 'text', maxLength: 40 },
  { key: 'aisleCode', type: 'text', maxLength: 40 },
  { key: 'rackCode', type: 'text', maxLength: 40 },
  { key: 'sectionCode', type: 'text', maxLength: 40 },
  { key: 'barcode', type: 'text', maxLength: 120 },
  { key: 'isDefault', type: 'checkbox' },
  { key: 'allowReceiving', type: 'checkbox', group: 'operations' },
  { key: 'allowShipping', type: 'checkbox', group: 'operations' },
  { key: 'allowPicking', type: 'checkbox', group: 'operations' },
  { key: 'allowPutaway', type: 'checkbox', group: 'operations' },
  { key: 'allowReservations', type: 'checkbox', group: 'operations' },
  { key: 'allowMixedProducts', type: 'checkbox', group: 'operations' },
  { key: 'allowMixedLots', type: 'checkbox', group: 'operations' },
  { key: 'requiresQualityInspection', type: 'checkbox', group: 'operations' },
  { key: 'isQuarantineLocation', type: 'checkbox', group: 'operations' },
  { key: 'capacityWeightGrams', type: 'bigint', group: 'capacity', sensitive: true },
  { key: 'capacityVolumeCubicMm', type: 'bigint', group: 'capacity', sensitive: true },
  { key: 'capacityPalletCount', type: 'integer', group: 'capacity', sensitive: true, min: 0 },
  { key: 'operationalSettings', type: 'json', group: 'advanced', sensitive: true },
  { key: 'sortOrder', type: 'integer', group: 'advanced', min: -1000000, max: 1000000 },
]

export default function StorageLocationForm({ record, identityKey, warehouseId, canManage, canManageSensitive, onSaved, onCancel }: StorageLocationFormProps): React.JSX.Element {
  const { t } = useTranslation('warehouses')
  const [code, setCode] = useState('')
  useEffect(() => { setCode('') }, [identityKey, record?.id])
  const codeField = record ? null : <label className="block"><span className="mb-1 block text-xs font-semibold">{t('fields.code')}</span><input required maxLength={40} pattern="[A-Z][A-Z0-9_-]{1,39}" dir="ltr" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="min-h-10 w-full rounded-app-md border border-line bg-surface px-3" /></label>

  const save = async (changes: Readonly<Record<string, unknown>>): Promise<StorageLocationRecord> => {
    if (record) {
      const request = { storageLocationId: record.id, version: record.version, changes }
      if (!isUpdateStorageLocationRequest(request)) throw new Error('errors.invalidRequest')
      return warehouseLocationsApi.update(request as UpdateStorageLocationRequest)
    }
    const request = { ...changes, warehouseId, code: code.trim().toUpperCase() }
    if (!isCreateStorageLocationRequest(request)) throw new Error('errors.invalidRequest')
    return warehouseLocationsApi.create(request as CreateStorageLocationRequest)
  }
  return <div className="space-y-3">
    {codeField}
    <WarehouseFieldsEditor<StorageLocationRecord> key={`${identityKey}:${record?.id ?? 'new'}:${record?.version ?? 0}`}
      identityKey={identityKey} recordId={record?.id ?? null} recordVersion={record?.version}
      initial={record ?? { name: '', type: STORAGE_LOCATION_TYPES[0], isDefault: false } }
      fields={fields} code={record?.code} onSave={save} onSaved={onSaved} onCancel={onCancel}
      canManage={canManage && !record?.isSystemProtected && record?.status !== 'ARCHIVED'}
      canManageSensitive={canManageSensitive}
      title={t(record ? 'forms.edit' : 'forms.create', { resource: t('resources.location') })} />
  </div>
}
