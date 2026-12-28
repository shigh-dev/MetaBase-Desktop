// src/renderer/src/features/warehouses/components/WarehouseInspector.tsx
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Activity, AlertTriangle, LockKeyhole, MapPin, Star, Warehouse } from 'lucide-react'

import type { WarehouseRecord } from '../../../../../shared/contracts/warehouses'

import {
  WAREHOUSE_INTEGRITY_CODES,
  WAREHOUSE_INTEGRITY_METHODS
} from '../../../../../shared/contracts/warehouse-integrity'

import type { WarehouseIntegrityResult } from '../../../../../shared/contracts/warehouse-integrity'

import { warehouseErrorKey, warehouseRpc } from '../hooks/useWarehouseResources'


export interface WarehouseInspectorProps {
  readonly warehouse: WarehouseRecord
  readonly canViewSensitive: boolean
  readonly canCheckIntegrity: boolean
}

function validReport(value: WarehouseIntegrityResult, row: WarehouseRecord): boolean {
  return (
    !!value &&
    value.warehouseId === row.id &&
    value.tenantId === row.tenantId &&
    value.legalEntityId === row.legalEntityId &&
    value.branchId === row.branchId &&
    ['COMPLETE', 'INCOMPLETE'].includes(value.scanStatus) &&
    value.auditChainStatus === 'NOT_EXPOSED' &&
    Number.isSafeInteger(value.locationCount) &&
    value.locationCount >= 0 &&
    Number.isSafeInteger(value.binCount) &&
    value.binCount >= 0 &&
    typeof value.issuesTruncated === 'boolean' &&
    Array.isArray(value.issues) &&
    value.issues.length <= 50 &&
    value.issues.every(
      (issue) =>
        !!issue &&
        WAREHOUSE_INTEGRITY_CODES.includes(issue.code) &&
        typeof issue.resourceId === 'string' &&
        ['WAREHOUSE', 'STORAGE_LOCATION', 'STORAGE_BIN'].includes(issue.resourceType)
    )
  )
}

function Content({
  warehouse,
  canViewSensitive,
  canCheckIntegrity
}: WarehouseInspectorProps): React.JSX.Element {
  const { t } = useTranslation('warehouses')

  const [report, setReport] = useState<WarehouseIntegrityResult | null>(null)

  const [error, setError] = useState<string | null>(null)

  const [busy, setBusy] = useState(false)

  const mounted = useRef(false)
  const locked = useRef(false)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  async function check(): Promise<void> {
    if (!canCheckIntegrity || locked.current) return

    locked.current = true
    setBusy(true)
    setError(null)
    setReport(null)

    try {
      const result = await warehouseRpc<WarehouseIntegrityResult>(
        WAREHOUSE_INTEGRITY_METHODS.CHECK,
        {
          warehouseId: warehouse.id
        }
      )

      if (!validReport(result, warehouse)) {
        throw new Error('INTERNAL_ERROR')
      }

      if (mounted.current) {
        setReport(result)
      }
    } catch (caught: unknown) {
      if (mounted.current) {
        setError(warehouseErrorKey(caught))
      }
    } finally {
      locked.current = false

      if (mounted.current) {
        setBusy(false)
      }
    }
  }

  return (
    <section className="space-y-3" aria-label={t('sections.warehouseDetails')}>
      <header className="flex items-start gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-app-md border border-line bg-surface-secondary text-content-secondary">
          <Warehouse size={23} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-lg font-bold">{warehouse.name}</h3>
          <bdi className="text-xs text-content-muted">{warehouse.code}</bdi>
        </div>
        {warehouse.isSystemProtected && <span title={t('ui.protected')}><LockKeyhole size={18} className="text-content-secondary" aria-label={t('ui.protected')} /></span>}
      </header>
      {warehouse.isDefault && <p className="flex items-center gap-2 text-sm text-content-secondary"><Star size={16} aria-hidden="true" />{t('ui.defaultWarehouse')}</p>}
      {warehouse.description && <p className="whitespace-pre-wrap break-words text-sm text-content">{warehouse.description}</p>}
      {canViewSensitive && warehouse.addressLine1 && (
        <p className="flex items-start gap-2 break-words text-sm text-content-secondary"><MapPin size={16} className="mt-0.5 shrink-0" aria-hidden="true" /><span className="min-w-0 break-words">{warehouse.addressLine1}</span></p>
      )}
      {warehouse.status !== 'ACTIVE' && (
        <p role="note" className="flex items-start gap-2 rounded-app-sm bg-warning/10 p-3 text-xs text-warning"><AlertTriangle size={16} className="shrink-0" aria-hidden="true" />{t('ui.legacyUnavailable')}</p>
      )}
      {(warehouse.requireLocationTracking || warehouse.requireBinTracking) && (
        <p role="note" className="rounded-app-sm bg-surface-secondary p-3 text-xs text-content-secondary">{t('ui.legacyTracking')}</p>
      )}

      {canCheckIntegrity && (
        <details className="border-t border-line pt-3">
          <summary className="cursor-pointer text-xs font-medium text-content-secondary"><span className="inline-flex items-center gap-2"><Activity size={15} aria-hidden="true" />{t('sections.integrity')}</span></summary>

          <div className="mt-3 space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void check()}
              className="min-h-9 rounded-app-sm border border-line px-3 text-xs hover:bg-surface-hover disabled:opacity-50"
            >
              {t(busy ? 'messages.checkingIntegrity' : 'actions.checkIntegrity')}
            </button>

            {error && (
              <p role="alert" className="text-sm text-danger">
                {t(error)}
              </p>
            )}

            {report && (
              <div className="space-y-2 text-sm">
                <p>
                  {t(`integrity.status.${report.scanStatus}`)}

                  {' · '}

                  {t('integrity.summary', {
                    locations: report.locationCount,
                    bins: report.binCount,
                    issues: report.issues.length
                  })}
                </p>

                {report.scanStatus === 'COMPLETE' && report.issues.length === 0 && (
                  <p>{t('integrity.noIssues')}</p>
                )}

                {report.issues.length>0&&<ul className="divide-y divide-line rounded-app-sm border border-line">{report.issues.map((issue, index) => (
                  <li
                    key={`${issue.code}:${issue.resourceId}:${index}`}
                    className="px-2 py-1.5 text-content-secondary"
                  >
                    {t(`integrity.codes.${issue.code}`)}
                  </li>
                ))}</ul>}

                {(report.scanStatus === 'INCOMPLETE' || report.issuesTruncated) && (
                  <p role="alert">{t('integrity.incompleteWarning')}</p>
                )}

                <p className="text-xs text-content-secondary">{t('integrity.auditNotExposed')}</p>
              </div>
            )}
          </div>
        </details>
      )}
    </section>
  )
}

export default function WarehouseInspector(props: WarehouseInspectorProps): React.JSX.Element {
  return (
    <Content
      key={JSON.stringify([
        props.warehouse.tenantId,
        props.warehouse.id,
        props.warehouse.version,
        props.canViewSensitive,
        props.canCheckIntegrity
      ])}
      {...props}
    />
  )
}
