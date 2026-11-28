// src/renderer/src/features/warehouses/components/WarehouseInspector.tsx
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { WarehouseRecord } from '../../../../../shared/contracts/warehouses'

import {
  WAREHOUSE_INTEGRITY_CODES,
  WAREHOUSE_INTEGRITY_METHODS
} from '../../../../../shared/contracts/warehouse-integrity'

import type { WarehouseIntegrityResult } from '../../../../../shared/contracts/warehouse-integrity'

import { warehouseErrorKey, warehouseRpc } from '../hooks/useWarehouseResources'

import { warehousePanelText } from '../navigation'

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
  const { t, i18n } = useTranslation('warehouses')

  const text = warehousePanelText(i18n.language)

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
    <section
      className="space-y-3 rounded-xl border border-line p-4"
      aria-label={t('sections.warehouseDetails')}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold">{warehouse.name}</h3>

          <bdi className="text-xs text-content-secondary">{warehouse.code}</bdi>
        </div>

        <span className="text-sm">{t(`statuses.${warehouse.status}`)}</span>
      </header>

      {warehouse.isDefault && <p className="text-sm text-brand">{t('fields.isDefault')}</p>}

      {warehouse.description && (
        <p className="whitespace-pre-wrap break-words text-sm">{warehouse.description}</p>
      )}

      {canViewSensitive && warehouse.addressLine1 && (
        <p className="break-words text-sm text-content-secondary">
          {t('fields.addressLine1')}
          {': '}
          {warehouse.addressLine1}
        </p>
      )}

      {(warehouse.requireLocationTracking || warehouse.requireBinTracking) && (
        <p role="status" className="rounded-lg bg-surface-secondary p-3 text-sm">
          {text.legacy}
        </p>
      )}

      {canCheckIntegrity && (
        <details className="border-t border-line pt-3">
          <summary className="cursor-pointer text-sm font-medium">{text.diagnostics}</summary>

          <div className="mt-3 space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void check()}
              className="min-h-10 rounded-lg border border-line px-3 text-sm disabled:opacity-50"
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

                {report.issues.map((issue, index) => (
                  <p
                    key={`${issue.code}:${issue.resourceId}:${index}`}
                    className="text-content-secondary"
                  >
                    {t(`integrity.codes.${issue.code}`)}
                  </p>
                ))}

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
