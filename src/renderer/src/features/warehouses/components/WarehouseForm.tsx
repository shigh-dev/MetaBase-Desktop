// src/renderer/src/features/warehouses/components/WarehouseForm.tsx
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Check, Hash, MapPin, FileText, Star, Warehouse, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isCreateWarehouseRequest, isUpdateWarehouseRequest, isWarehouseRegistrationCode } from '../../../../../shared/contracts/warehouses'
import type { WarehouseRecord, WarehouseEditableFields } from '../../../../../shared/contracts/warehouses'
import { isWarehouseUuid } from '../../../../../shared/contracts/warehouse-validation'
import { warehousesApi } from '../hooks/useWarehouseCore'
import { useWarehouseMutation } from '../hooks/useWarehouseResources'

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

const control = 'min-h-10 w-full rounded-lg border border-line bg-field px-3 py-2 text-sm text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

function Content({ record, identityKey, legalEntityId, branchId, canManage, canManageSensitive, onSaved, onCancel }: WarehouseFormProps): React.JSX.Element {
  const { t } = useTranslation('warehouses')
  const tenantId = identityKey.split(':')[0]
  const [name, setName] = useState(record?.name ?? '')
  const [description, setDescription] = useState(record?.description ?? '')
  const [address, setAddress] = useState(record?.addressLine1 ?? '')
  const [isDefault, setDefault] = useState(record?.isDefault ?? false)
  const [localError, setLocalError] = useState<string | null>(null)
  const mounted = useRef(false)
  const submitting = useRef(false)
  const mutation = useWarehouseMutation()

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const matches = (row: WarehouseRecord): boolean =>
    !!row && isWarehouseUuid(row.id) && row.tenantId === tenantId &&
    row.legalEntityId === legalEntityId && row.branchId === branchId &&
    row.archivedAt === null && row.status !== 'ARCHIVED'

  const locked = !canManage || mutation.saving || !!(record &&
    (!matches(record) || record.isSystemProtected || !['DRAFT', 'ACTIVE', 'PAUSED'].includes(record.status)))
  const canDefault = !record || (record.status === 'ACTIVE' && ['MAIN', 'RETAIL_BACKROOM', 'DISTRIBUTION', 'WHOLESALE'].includes(record.type))

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (locked || submitting.current) return
    setLocalError(null)
    mutation.clearError()
    const normalizedName = name.normalize('NFKC').replace(/\s+/g, ' ').trim()
    const desc = description.normalize('NFKC').trim() || null
    const addr = address.normalize('NFKC').trim() || null
    if (!normalizedName) { setLocalError('errors.invalidRequest'); return }
    submitting.current = true
    try {
      let saved: WarehouseRecord
      if (record) {
        const changes: WarehouseEditableFields = {
          ...(name !== record.name && normalizedName !== record.name ? { name: normalizedName } : {}),
          ...(description !== (record.description ?? '') && desc !== record.description ? { description: desc } : {}),
          ...(canManageSensitive && address !== (record.addressLine1 ?? '') && addr !== record.addressLine1 ? { addressLine1: addr } : {}),
          ...(canDefault && isDefault !== record.isDefault ? { isDefault } : {})
        }
        if (!Object.keys(changes).length) { setLocalError('messages.noChanges'); return }
        const request = { warehouseId: record.id, version: record.version, changes }
        if (!isUpdateWarehouseRequest(request)) { setLocalError('errors.invalidRequest'); return }
        saved = await mutation.execute(async () => {
          const result = await warehousesApi.update(request)
          if (!matches(result) || result.id !== record.id || result.code !== record.code ||
              result.version !== record.version + 1 || result.status !== record.status)
            throw new Error('INTERNAL_ERROR')
          return result
        })
      } else {
        const request = { legalEntityId, branchId, name: normalizedName,
          ...(desc ? { description: desc } : {}),
          ...(canManageSensitive && addr ? { addressLine1: addr } : {}),
          ...(isDefault ? { isDefault: true } : {})
        }
        if (!isCreateWarehouseRequest(request)) { setLocalError('errors.invalidRequest'); return }
        saved = await mutation.execute(async () => {
          const result = await warehousesApi.create(request)
          if (!matches(result) || !isWarehouseRegistrationCode(result.code) || result.version !== 1 ||
              result.status !== 'ACTIVE' || result.isDefault !== (request.isDefault === true))
            throw new Error('INTERNAL_ERROR')
          return result
        })
      }
      if (mounted.current) onSaved(saved)
    } catch {
      if (mounted.current) setLocalError(null)
    } finally {
      submitting.current = false
    }
  }

  return (
    <form onSubmit={event => void submit(event)} className="space-y-3">
      <fieldset disabled={locked} className="space-y-3">
        <div className="flex items-center justify-between gap-2 rounded-app-sm bg-surface-secondary px-3 py-2 text-xs text-content-secondary">
          <span className="flex items-center gap-1.5"><Hash size={16} aria-hidden="true" />{t('fields.code')}</span>
          <bdi className="font-medium">{record?.code ?? t('ui.autoCode')}</bdi>
        </div>
        <label className="block space-y-1.5">
          <span className="flex items-center gap-1.5 text-sm font-medium"><Warehouse size={15} aria-hidden="true" />{t('fields.name')} *</span>
          <input autoFocus required maxLength={160} className={control} value={name} placeholder={t('ui.namePlaceholder')} onChange={event => setName(event.target.value)} />
        </label>
        {canManageSensitive && (
          <label className="block space-y-1.5">
            <span className="flex items-center gap-1.5 text-sm font-medium"><MapPin size={15} aria-hidden="true" />{t('ui.address')} <span className="text-xs font-normal text-content-muted">({t('ui.optional')})</span></span>
            <input maxLength={200} className={control} value={address} onChange={event => setAddress(event.target.value)} />
          </label>
        )}
        <label className="block space-y-1.5">
          <span className="flex items-center gap-1.5 text-sm font-medium"><FileText size={15} aria-hidden="true" />{t('fields.description')} <span className="text-xs font-normal text-content-muted">({t('ui.optional')})</span></span>
          <input maxLength={2000} className={control} value={description} onChange={event => setDescription(event.target.value)} />
        </label>
        {canDefault && (
          <label className="flex items-center gap-2 rounded-app-sm border border-line p-3 text-sm">
            <Star size={16} className="shrink-0 text-content-secondary" aria-hidden="true" />
            <span className="flex-1">
              {t('ui.defaultWarehouse')}
              {isDefault && !record?.isDefault && <span className="mt-1 block text-xs text-content-muted">{t('ui.defaultHelp')}</span>}
            </span>
            <input type="checkbox" checked={isDefault} onChange={event => setDefault(event.target.checked)} className="size-4 shrink-0 accent-brand" />
          </label>
        )}
      </fieldset>
      {(localError || mutation.error) && <p role="alert" className="rounded-app-sm bg-danger/10 p-3 text-sm text-danger">{t(localError ?? mutation.error ?? 'errors.INTERNAL_ERROR')}</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
        <button type="button" disabled={mutation.saving} onClick={onCancel} className="hover:bg-surface-secondary inline-flex min-h-10 items-center gap-1.5 rounded-app-sm border border-line px-3 text-sm hover:bg-surface-hover disabled:opacity-50"><X size={16} aria-hidden="true" />{t('actions.cancel')}</button>
        <button type="submit" disabled={locked || !name.trim()} className="inline-flex min-h-10 items-center gap-1.5 rounded-app-sm bg-brand px-4 text-sm font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-50"><Check size={17} aria-hidden="true" />{t(mutation.saving ? 'actions.saving' : 'actions.save')}</button>
      </div>
    </form>
  )
}

export default function WarehouseForm(props: WarehouseFormProps): React.JSX.Element {
  return <Content key={JSON.stringify([props.identityKey, props.legalEntityId, props.branchId, props.record?.id, props.record?.version, props.canManage, props.canManageSensitive])} {...props} />
}
