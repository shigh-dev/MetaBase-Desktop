import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import WarehouseFieldsEditor from './WarehouseFieldsEditor'
import type { WarehouseFieldSpec } from './WarehouseFieldsEditor'
import { WAREHOUSE_TYPES, isCreateWarehouseRequest, isUpdateWarehouseRequest } from '../../../../../shared/contracts/warehouses'
import type { WarehouseRecord, CreateWarehouseRequest, UpdateWarehouseRequest } from '../../../../../shared/contracts/warehouses'
import { warehousesApi } from '../hooks/useWarehouseCore'
export interface WarehouseFormProps {
  readonly identityKey: string
  readonly record: WarehouseRecord | null
  readonly legalEntityId: string
  readonly branchId: string
  readonly canManage: boolean
  readonly canManageSensitive: boolean
  readonly onSaved: (record: WarehouseRecord) => void
  readonly onCancel: () => void
}
const fields: readonly WarehouseFieldSpec[] = [
  { key: 'name', type: 'text', required: true, maxLength: 160 },
  { key: 'description', type: 'textarea', maxLength: 4000 },
  { key: 'type', type: 'select', options: WAREHOUSE_TYPES, optionNamespace: 'types' },
  { key: 'isDefault', type: 'checkbox' },
  { key: 'allowReceiving', type: 'checkbox', group: 'operations' },
  { key: 'allowShipping', type: 'checkbox', group: 'operations' },
  { key: 'allowTransfers', type: 'checkbox', group: 'operations' },
  { key: 'allowReservations', type: 'checkbox', group: 'operations' },
  { key: 'allowSalesFulfillment', type: 'checkbox', group: 'operations' },
  { key: 'allowPurchaseReceiving', type: 'checkbox', group: 'operations' },
  { key: 'requireLocationTracking', type: 'checkbox', group: 'operations' },
  { key: 'requireBinTracking', type: 'checkbox', group: 'operations' },
  { key: 'allowMixedProducts', type: 'checkbox', group: 'operations' },
  { key: 'allowMixedLots', type: 'checkbox', group: 'operations' },
  { key: 'isQuarantineWarehouse', type: 'checkbox', group: 'operations' },
  { key: 'isVirtualWarehouse', type: 'checkbox', group: 'operations' },
  { key: 'capacityWeightGrams', type: 'bigint', group: 'capacity', sensitive: true },
  { key: 'capacityVolumeCubicMm', type: 'bigint', group: 'capacity', sensitive: true },
  { key: 'capacityPalletCount', type: 'integer', group: 'capacity', sensitive: true, min: 0 },
  { key: 'addressLine1', type: 'text', group: 'contact', sensitive: true, maxLength: 200 },
  { key: 'addressLine2', type: 'text', group: 'contact', sensitive: true, maxLength: 200 },
  { key: 'district', type: 'text', group: 'contact', sensitive: true, maxLength: 160 },
  { key: 'city', type: 'text', group: 'contact', sensitive: true, maxLength: 160 },
  { key: 'province', type: 'text', group: 'contact', sensitive: true, maxLength: 160 },
  { key: 'countryCode', type: 'text', group: 'contact', sensitive: true, maxLength: 2 },
  { key: 'latitudeE7', type: 'integer', group: 'contact', sensitive: true, min: -900000000, max: 900000000 },
  { key: 'longitudeE7', type: 'integer', group: 'contact', sensitive: true, min: -1800000000, max: 1800000000 },
  { key: 'contactPersonName', type: 'text', group: 'contact', sensitive: true, maxLength: 160 },
  { key: 'contactPhone', type: 'text', group: 'contact', sensitive: true, maxLength: 40 },
  { key: 'contactEmail', type: 'text', group: 'contact', sensitive: true, maxLength: 254 },
  { key: 'operatingHours', type: 'json', group: 'advanced', sensitive: true },
  { key: 'operationalSettings', type: 'json', group: 'advanced', sensitive: true },
  { key: 'sortOrder', type: 'integer', group: 'advanced', min: -1000000, max: 1000000 },
]

export default function WarehouseForm({ record, identityKey, legalEntityId, branchId, canManage, canManageSensitive, onSaved, onCancel }: WarehouseFormProps): React.JSX.Element {
  const { t } = useTranslation('warehouses')
  const [code, setCode] = useState('')
  useEffect(() => { setCode('') }, [identityKey, record?.id])
  const codeField = record ? null : <label className="block"><span className="mb-1 block text-xs font-semibold">{t('fields.code')}</span><input required maxLength={40} pattern="[A-Z][A-Z0-9_-]{1,39}" dir="ltr" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="min-h-11 w-full rounded-xl border border-line bg-surface px-3" /></label>

  const save = async (changes: Readonly<Record<string, unknown>>): Promise<WarehouseRecord> => {
    if (record) {
      const request = { warehouseId: record.id, version: record.version, changes }
      if (!isUpdateWarehouseRequest(request)) throw new Error('errors.invalidRequest')
      return warehousesApi.update(request as UpdateWarehouseRequest)
    }
    const request = { ...changes, legalEntityId, branchId, code: code.trim().toUpperCase() }
    if (!isCreateWarehouseRequest(request)) throw new Error('errors.invalidRequest')
    return warehousesApi.create(request as CreateWarehouseRequest)
  }
  return <div className="space-y-4">
    {codeField}
    <WarehouseFieldsEditor<WarehouseRecord> key={`${identityKey}:${record?.id ?? 'new'}:${record?.version ?? 0}`}
      identityKey={identityKey} recordId={record?.id ?? null} recordVersion={record?.version}
      initial={record ?? { name: '', type: WAREHOUSE_TYPES[0], isDefault: false } }
      fields={fields} code={record?.code} onSave={save} onSaved={onSaved} onCancel={onCancel}
      canManage={canManage && !record?.isSystemProtected && record?.status !== 'ARCHIVED'}
      canManageSensitive={canManageSensitive}
      title={t(record ? 'forms.edit' : 'forms.create', { resource: t('resources.warehouse') })} />
  </div>
}
