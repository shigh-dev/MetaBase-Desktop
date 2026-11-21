import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardCheck, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { WarehouseRecord } from '../../../../../shared/contracts/warehouses'
import type { StorageLocationRecord } from '../../../../../shared/contracts/storage-locations'
import type { StorageBinRecord } from '../../../../../shared/contracts/storage-bins'
import {
  WAREHOUSE_INTEGRITY_CODES, WAREHOUSE_INTEGRITY_METHODS
} from '../../../../../shared/contracts/warehouse-integrity'
import type { WarehouseIntegrityResult } from '../../../../../shared/contracts/warehouse-integrity'
import { warehousesApi } from '../hooks/useWarehouseCore'
import { warehouseLocationsApi } from '../hooks/useWarehouseLocations'
import { warehouseBinsApi } from '../hooks/useWarehouseBins'
import {
  useWarehouseDetail, warehouseErrorKey, warehouseRpc
} from '../hooks/useWarehouseResources'

export interface WarehouseInspectorProps {
  readonly identityKey: string
  readonly warehouse: WarehouseRecord | null
  readonly location?: StorageLocationRecord | null
  readonly bin?: StorageBinRecord | null
  readonly revision?: number
  readonly canViewSensitive: boolean
  readonly canCheckIntegrity: boolean
}

interface Fact { readonly label: string; readonly value: string | number | boolean | null }

const loadWarehouse = (id: string): Promise<WarehouseRecord | null> =>
  warehousesApi.get({ warehouseId: id })
const loadLocation = (id: string): Promise<StorageLocationRecord | null> =>
  warehouseLocationsApi.get({ storageLocationId: id })
const loadBin = (id: string): Promise<StorageBinRecord | null> =>
  warehouseBinsApi.get({ storageBinId: id })
const validIssueCodes = new Set<string>(WAREHOUSE_INTEGRITY_CODES)
const actionClass = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold text-content focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50'

function FactGrid({ title, facts }: { readonly title: string; readonly facts: readonly Fact[] }): React.JSX.Element {
  const { t } = useTranslation('warehouses')
  return (
    <section aria-label={title} className="space-y-3">
      <h3 className="text-base font-bold text-content">{title}</h3>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {facts.filter((fact) => fact.value !== null && fact.value !== '').map((fact) => (
          <div key={fact.label} className="min-w-0 rounded-xl bg-surface-secondary p-3">
            <dt className="text-xs font-semibold text-content-secondary">{t(fact.label)}</dt>
            <dd dir={fact.label.endsWith('Id') || fact.label.includes('Code') ? 'ltr' : undefined}
              className="mt-2 break-words text-start text-sm text-content">
              {typeof fact.value === 'boolean' ? t(fact.value ? 'values.yes' : 'values.no') : String(fact.value)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function validReport(value: WarehouseIntegrityResult, warehouse: WarehouseRecord): boolean {
  return value !== null && typeof value === 'object' &&
    value.warehouseId === warehouse.id &&
    value.tenantId === warehouse.tenantId &&
    value.legalEntityId === warehouse.legalEntityId &&
    value.branchId === warehouse.branchId &&
    (value.scanStatus === 'COMPLETE' || value.scanStatus === 'INCOMPLETE') &&
    value.auditChainStatus === 'NOT_EXPOSED' &&
    Number.isSafeInteger(value.locationCount) && value.locationCount >= 0 &&
    Number.isSafeInteger(value.binCount) && value.binCount >= 0 &&
    typeof value.issuesTruncated === 'boolean' &&
    Array.isArray(value.issues) && value.issues.length <= 50 &&
    value.issues.every((issue) => issue !== null &&
      validIssueCodes.has(issue.code) && typeof issue.resourceId === 'string' &&
      ['WAREHOUSE', 'STORAGE_LOCATION', 'STORAGE_BIN'].includes(issue.resourceType))
}

export default function WarehouseInspector({
  identityKey, warehouse, location = null, bin = null, revision = 0,
  canViewSensitive, canCheckIntegrity
}: WarehouseInspectorProps): React.JSX.Element {
  const { t } = useTranslation('warehouses')
  const warehouseId = warehouse?.id ?? null
  const validLocation = Boolean(warehouse && location && location.warehouseId === warehouse.id &&
    location.tenantId === warehouse.tenantId && location.branchId === warehouse.branchId)
  const locationId = validLocation ? location!.id : null
  const validBin = Boolean(validLocation && location && bin &&
    bin.storageLocationId === location.id && bin.warehouseId === warehouseId &&
    bin.tenantId === warehouse?.tenantId)
  const binId = validBin ? bin!.id : null

  const details = useWarehouseDetail(identityKey, warehouseId, loadWarehouse,
    (row) => row.tenantId === warehouse?.tenantId && row.legalEntityId === warehouse?.legalEntityId &&
      row.branchId === warehouse?.branchId, revision)
  const locationDetails = useWarehouseDetail(identityKey, locationId, loadLocation,
    (row) => row.warehouseId === warehouseId && row.tenantId === warehouse?.tenantId, revision)
  const binDetails = useWarehouseDetail(identityKey, binId, loadBin,
    (row) => row.warehouseId === warehouseId && row.storageLocationId === locationId &&
      row.tenantId === warehouse?.tenantId, revision)

  const [inspection, setInspection] = useState<{
    readonly key: string
    readonly result: WarehouseIntegrityResult | null
    readonly loading: boolean
    readonly error: string | null
  }>({ key: '', result: null, loading: false, error: null })
  const sequence = useRef(0)
  const reportKey = `${identityKey}:${warehouseId ?? ''}:${revision}`
  useEffect(() => { sequence.current += 1 }, [reportKey])

  async function checkIntegrity(): Promise<void> {
    if (!warehouse || !canCheckIntegrity) return
    const active = ++sequence.current
    setInspection({ key: reportKey, result: null, error: null, loading: true })
    try {
      const result = await warehouseRpc<WarehouseIntegrityResult>(
        WAREHOUSE_INTEGRITY_METHODS.CHECK, { warehouseId: warehouse.id }
      )
      if (active !== sequence.current) return
      if (!validReport(result, warehouse)) throw new Error('INVALID_WAREHOUSE_INTEGRITY_RESPONSE')
      setInspection({ key: reportKey, result, error: null, loading: false })
    } catch (caught: unknown) {
      if (active === sequence.current) {
        setInspection({ key: reportKey, result: null, loading: false, error: warehouseErrorKey(caught) })
      }
    }
  }

  if (!warehouse) return <section className="rounded-2xl border border-line bg-surface p-5 text-sm text-content-secondary">{t('messages.selectWarehouse')}</section>
  const row = details.record
  const loc = locationDetails.record
  const selectedBin = binDetails.record
  const report = inspection.key === reportKey ? inspection : null

  const warehouseFacts: Fact[] = row ? [
    { label: 'fields.code', value: row.code },
    { label: 'fields.name', value: row.name },
    { label: 'fields.type', value: t(`types.${row.type}`) },
    { label: 'fields.status', value: t(`statuses.${row.status}`) },
    { label: 'fields.version', value: row.version },
    { label: 'fields.isDefault', value: row.isDefault },
    { label: 'fields.allowReceiving', value: row.allowReceiving },
    { label: 'fields.allowShipping', value: row.allowShipping },
    { label: 'fields.allowTransfers', value: row.allowTransfers },
    { label: 'fields.requireLocationTracking', value: row.requireLocationTracking },
    { label: 'fields.requireBinTracking', value: row.requireBinTracking },
    { label: 'fields.description', value: row.description },
    ...(canViewSensitive ? [
      { label: 'fields.capacityWeightGrams', value: row.capacityWeightGrams },
      { label: 'fields.capacityVolumeCubicMm', value: row.capacityVolumeCubicMm },
      { label: 'fields.capacityPalletCount', value: row.capacityPalletCount },
      { label: 'fields.contactPersonName', value: row.contactPersonName },
      { label: 'fields.contactPhone', value: row.contactPhone },
      { label: 'fields.contactEmail', value: row.contactEmail },
      { label: 'fields.addressLine1', value: row.addressLine1 },
      { label: 'fields.city', value: row.city }
    ] : [])
  ] : []

  const locationFacts: Fact[] = loc ? [
    { label: 'fields.code', value: loc.code },
    { label: 'fields.name', value: loc.name },
    { label: 'fields.type', value: t(`locationTypes.${loc.type}`) },
    { label: 'fields.status', value: t(`locationStatuses.${loc.status}`) },
    { label: 'fields.locationPath', value: loc.locationPath },
    { label: 'fields.zoneCode', value: loc.zoneCode },
    { label: 'fields.barcode', value: loc.barcode },
    { label: 'fields.hasBins', value: loc.hasBins },
    { label: 'fields.isDefault', value: loc.isDefault },
    { label: 'fields.version', value: loc.version },
    ...(canViewSensitive ? [
      { label: 'fields.capacityWeightGrams', value: loc.capacityWeightGrams },
      { label: 'fields.capacityVolumeCubicMm', value: loc.capacityVolumeCubicMm }
    ] : [])
  ] : []

  const binFacts: Fact[] = selectedBin ? [
    { label: 'fields.code', value: selectedBin.code },
    { label: 'fields.name', value: selectedBin.name },
    { label: 'fields.type', value: t(`binTypes.${selectedBin.type}`) },
    { label: 'fields.status', value: t(`binStatuses.${selectedBin.status}`) },
    { label: 'fields.barcode', value: selectedBin.barcode },
    { label: 'fields.positionLabel', value: selectedBin.positionLabel },
    { label: 'fields.shelfLevel', value: selectedBin.shelfLevel },
    { label: 'fields.positionIndex', value: selectedBin.positionIndex },
    { label: 'fields.isDefault', value: selectedBin.isDefault },
    { label: 'fields.version', value: selectedBin.version },
    ...(canViewSensitive ? [
      { label: 'fields.capacityWeightGrams', value: selectedBin.capacityWeightGrams },
      { label: 'fields.capacityVolumeCubicMm', value: selectedBin.capacityVolumeCubicMm },
      { label: 'fields.capacityItemCount', value: selectedBin.capacityItemCount },
      { label: 'fields.minimumTemperatureMilliCelsius', value: selectedBin.minimumTemperatureMilliCelsius },
      { label: 'fields.maximumTemperatureMilliCelsius', value: selectedBin.maximumTemperatureMilliCelsius }
    ] : [])
  ] : []

  return (
    <section className="space-y-6 rounded-2xl border border-line bg-surface p-4 sm:p-6" aria-label={t('sections.details')}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-content">{t('sections.details')}</h2>
        <button type="button" disabled={details.loading} onClick={details.refresh} className={actionClass}>
          <RefreshCw size={16} aria-hidden="true" />{t('actions.refreshDetails')}
        </button>
      </header>
      {details.loading && <p role="status" className="text-sm text-content-secondary">{t('messages.loading')}</p>}
      {details.error && <p role="alert" className="text-sm text-danger">{t(details.error)}</p>}
      {row && <FactGrid title={t('sections.warehouseDetails')} facts={warehouseFacts} />}
      {locationId && <>
        {locationDetails.loading && <p role="status" className="text-sm text-content-secondary">{t('messages.loadingLocation')}</p>}
        {locationDetails.error && <p role="alert" className="text-sm text-danger">{t(locationDetails.error)}</p>}
        {loc && <FactGrid title={t('sections.locationDetails')} facts={locationFacts} />}
      </>}
      {binId && <>
        {binDetails.loading && <p role="status" className="text-sm text-content-secondary">{t('messages.loadingBin')}</p>}
        {binDetails.error && <p role="alert" className="text-sm text-danger">{t(binDetails.error)}</p>}
        {selectedBin && <FactGrid title={t('sections.binDetails')} facts={binFacts} />}
      </>}
      {canCheckIntegrity && row && <section className="space-y-3 border-t border-line pt-5" aria-label={t('sections.integrity')}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-base font-bold text-content"><ClipboardCheck size={19} aria-hidden="true" />{t('sections.integrity')}</h3>
          <button type="button" className={actionClass} disabled={report?.loading === true} onClick={() => void checkIntegrity()}>
            {t('actions.checkIntegrity')}
          </button>
        </div>
        {report?.loading && <p role="status" className="text-sm text-content-secondary">{t('messages.checkingIntegrity')}</p>}
        {report?.error && <p role="alert" className="text-sm text-danger">{t(report.error)}</p>}
        {report?.result && <div className="space-y-3 rounded-xl bg-surface-secondary p-4">
          <p role="status" className="flex flex-wrap items-center gap-2 text-sm text-content">
            {report.result.scanStatus === 'COMPLETE' && report.result.issues.length === 0 ?
              <CheckCircle2 size={18} aria-hidden="true" /> : <AlertTriangle size={18} aria-hidden="true" />}
            {t(`integrity.status.${report.result.scanStatus}`)} · {t('integrity.summary', {
              locations: report.result.locationCount, bins: report.result.binCount,
              issues: report.result.issues.length
            })}
          </p>
          {report.result.issues.length === 0 && report.result.scanStatus === 'COMPLETE' &&
            <p className="text-sm text-content-secondary">{t('integrity.noIssues')}</p>}
          {report.result.issues.length > 0 && <ul className="list-inside list-disc space-y-2 text-sm text-content-secondary">
            {report.result.issues.map((issue, index) => <li key={`${issue.code}:${issue.resourceId}:${index}`}>
              {t(`integrity.codes.${issue.code}`)} <code dir="ltr" className="break-all text-xs">{issue.resourceId}</code>
            </li>)}
          </ul>}
          {(report.result.issuesTruncated || report.result.scanStatus === 'INCOMPLETE') &&
            <p role="alert" className="text-xs font-semibold text-danger">{t('integrity.incompleteWarning')}</p>}
          <p className="text-xs text-content-secondary">{t('integrity.auditNotExposed')}</p>
        </div>}
      </section>}
    </section>
  )
}
