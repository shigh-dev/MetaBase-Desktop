// src/renderer/src/features/inventory/components/InventoryIntegrityPanel.tsx
import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  ShieldCheck,
  ScanSearch,
  LoaderCircle
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { INVENTORY_INTEGRITY_ISSUES } from '../../../../../shared/contracts/inventory-integrity'
import type { InventoryIntegrityResult } from '../../../../../shared/contracts/inventory-integrity'
import {
  ALL_BUSINESS_TOPICS,
  isBusinessInvalidation
} from '../../../../../shared/contracts/business-events/business-events'
import {
  inventoryApi,
  inventoryErrorKey,
  inventoryUiButton
} from '../hooks/useInventoryResources'
import type {
  InventoryPanelProps,
  InventoryScope
} from '../hooks/useInventoryResources'

const SCAN_LIMITS = {
  maxBalances: 200,
  maxLedgerEvents: 5000,
  maxTransferEvents: 500
} as const
const RESOURCE_TYPES = [
  'STOCK_BALANCE',
  'STOCK_MOVEMENT',
  'STOCK_TRANSFER_SHIPMENT',
  'STOCK_TRANSFER_RECEIPT',
  'SERIAL_NUMBER',
  'AUDIT_EVENT'
] as const
const isCount = (value: unknown, limit: number): boolean =>
  typeof value === 'number' &&
  Number.isSafeInteger(value) &&
  value >= 0 &&
  value <= limit

function validResult(
  result: InventoryIntegrityResult,
  scope: InventoryScope
): boolean {
  return (
    !!result &&
    result.legalEntityId === scope.legalEntityId &&
    result.branchId === scope.branchId &&
    result.warehouseId === scope.warehouseId &&
    ['OK', 'ISSUES', 'INCOMPLETE'].includes(result.status) &&
    isCount(result.balancesChecked, SCAN_LIMITS.maxBalances) &&
    isCount(result.ledgerEventsChecked, SCAN_LIMITS.maxLedgerEvents) &&
    isCount(result.transferEventsChecked, SCAN_LIMITS.maxTransferEvents) &&
    isCount(result.serialsChecked, SCAN_LIMITS.maxBalances) &&
    typeof result.checkedAt === 'string' &&
    Number.isFinite(Date.parse(result.checkedAt)) &&
    Array.isArray(result.issues) &&
    result.issues.length <= 100 &&
    (result.status !== 'OK' || result.issues.length === 0) &&
    (result.status !== 'ISSUES' || result.issues.length > 0) &&
    result.issues.every(
      (issue) =>
        !!issue &&
        INVENTORY_INTEGRITY_ISSUES.includes(issue.code) &&
        RESOURCE_TYPES.includes(issue.resourceType) &&
        (issue.resourceId === null ||
          (typeof issue.resourceId === 'string' &&
            issue.resourceId.length > 0 &&
            issue.resourceId.length <= 128))
    )
  )
}

export default function InventoryIntegrityPanel(
  props: InventoryPanelProps
): React.JSX.Element {
  return (
    <ScopedIntegrity
      key={JSON.stringify([
        props.identityKey,
        props.scope,
        props.canView,
        props.revision ?? 0
      ])}
      {...props}
    />
  )
}

function ScopedIntegrity({
  scope,
  canView
}: InventoryPanelProps): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')
  const [result, setResult] = useState<InventoryIntegrityResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stale, setStale] = useState(false)
  const epoch = useRef(0)
  const busy = useRef(false)
  const mounted = useRef(false)
  const hasReport = useRef(false)
  const enabled = Boolean(scope && canView)

  useEffect(() => {
    mounted.current = true
    const stop = enabled
      ? window.api?.businessEvents?.subscribe((event) => {
          if (
            !isBusinessInvalidation(event) ||
            !event.topics.some(
              (topic) =>
                topic === ALL_BUSINESS_TOPICS ||
                [
                  'auth',
                  'permissions',
                  'license',
                  'warehouses',
                  'products',
                  'catalog',
                  'inventory'
                ].includes(topic) ||
                topic.startsWith('inventory.')
            )
          )
            return
          epoch.current += 1
          if (hasReport.current || busy.current) setStale(true)
          hasReport.current = false
          setResult(null)
          setError(null)
        })
      : undefined
    return () => {
      mounted.current = false
      epoch.current += 1
      stop?.()
    }
  }, [enabled])

  async function check(): Promise<void> {
    if (!scope || !canView || busy.current || !mounted.current) return
    busy.current = true
    const requestEpoch = ++epoch.current
    hasReport.current = false
    setResult(null)
    setError(null)
    setStale(false)
    setLoading(true)
    try {
      const response = await inventoryApi.integrity({
        ...scope,
        ...SCAN_LIMITS
      })
      if (!mounted.current || epoch.current !== requestEpoch) return
      if (!validResult(response, scope)) throw new Error('INVALID_RESPONSE')
      hasReport.current = true
      setResult(response)
    } catch (failure: unknown) {
      if (mounted.current && epoch.current === requestEpoch)
        setError(inventoryErrorKey(failure))
    } finally {
      busy.current = false
      if (mounted.current) setLoading(false)
    }
  }

  const checkedAt = result
    ? new Intl.DateTimeFormat(
        i18n.language.startsWith('en')
          ? 'en-GB'
          : i18n.language.startsWith('ps')
            ? 'ps-AF'
            : 'fa-AF',
        {
          dateStyle: 'short',
          timeStyle: 'short'
        }
      ).format(new Date(result.checkedAt))
    : null

  return (
    <section
      className="mb-panel mb-pro-surface space-y-2.5 rounded-app-md border border-line bg-surface p-3"
      aria-label={t('sections.integrity')}
      aria-busy={loading}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <ShieldCheck
            size={20}
            className="text-content-secondary"
            aria-hidden="true"
          />
          {t('sections.integrity')}
        </h2>
        <button
          type="button"
          className={`${inventoryUiButton} inline-flex items-center justify-center gap-2`}
          onClick={() => void check()}
          disabled={!enabled || loading}
        >
          {loading ? (
            <LoaderCircle
              size={16}
              className="motion-safe:animate-spin"
              aria-hidden="true"
            />
          ) : (
            <ScanSearch size={16} aria-hidden="true" />
          )}
          {loading ? t('messages.checking') : t('actions.checkIntegrity')}
        </button>
      </header>
      {!scope ? (
        <p role="status" className="text-sm text-content-secondary">
          {t('messages.selectWarehouse')}
        </p>
      ) : !canView ? (
        <p role="alert" className="text-danger">
          {t('errors.ACCESS_DENIED')}
        </p>
      ) : (
        <>
          {error && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-app-md border border-line p-3 text-sm text-danger"
            >
              <AlertTriangle
                size={18}
                className="shrink-0"
                aria-hidden="true"
              />
              {t(error)}
            </p>
          )}
          {stale && (
            <p
              role="status"
              className="rounded-app-md border border-line bg-surface-secondary p-3 text-sm"
            >
              {t('messages.integrityStale')}
            </p>
          )}
          {!result && !loading && !error && !stale && (
            <div className="rounded-app-md border border-line px-4 py-6 text-center text-sm text-content-secondary">
              <ShieldCheck
                size={32}
                className="mx-auto mb-3"
                aria-hidden="true"
              />
              {t('messages.integrityReady')}
            </div>
          )}
          {loading && (
            <p role="status" className="text-sm text-content-secondary">
              {t('messages.checking')}
            </p>
          )}
          {result && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-app-md border border-line bg-surface-secondary p-3">
                <p
                  role="status"
                  className={`flex items-center gap-2 text-sm font-semibold ${result.status === 'OK' ? 'text-content' : 'text-danger'}`}
                >
                  {result.status === 'OK' ? (
                    <CheckCircle2 size={18} aria-hidden="true" />
                  ) : (
                    <AlertTriangle size={18} aria-hidden="true" />
                  )}
                  {t(`integrityStatuses.${result.status}`)}
                </p>
                <span className="inline-flex items-center gap-1 text-xs text-content-secondary">
                  <Clock3 size={14} aria-hidden="true" />
                  {t('fields.checkedAt')}: <bdi>{checkedAt}</bdi>
                </span>
              </div>
              <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                {(
                  [
                    ['balancesChecked', result.balancesChecked],
                    ['ledgerEventsChecked', result.ledgerEventsChecked],
                    ['transferEventsChecked', result.transferEventsChecked],
                    ['serialsChecked', result.serialsChecked]
                  ] as const
                ).map(([key, value]) => (
                  <div key={key} className="rounded-app-md border border-line p-3">
                    <dt className="text-xs text-content-secondary">
                      {t(`fields.${key}`)}
                    </dt>
                    <dd className="mt-1 text-lg font-semibold tabular-nums">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
              {result.status === 'INCOMPLETE' && (
                <p
                  role="alert"
                  className="rounded-app-md border border-line p-3 text-sm text-danger"
                >
                  {t('messages.incompleteWarning')}
                </p>
              )}
              {result.issues.length > 0 ? (
                <div className="mb-pro-table-scroll rounded-app-md border border-line">
                  <table className="mb-pro-table text-start w-full min-w-[600px]" data-density="compact">
                    <thead className="text-content-secondary bg-surface-secondary">
                      <tr>
                        {['issue', 'resource', 'identifier'].map((key) => (
                          <th
                            key={key}
                            scope="col"
                            className="whitespace-nowrap px-3 py-2 text-start text-xs font-semibold text-content-secondary"
                          >
                            {t(`fields.${key}`)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="[&_tr:hover]:bg-surface-secondary/50 divide-y divide-line">
                      {result.issues.map((issue, index) => (
                        <tr
                          key={`${issue.code}:${issue.resourceId ?? 'unknown'}:${index}`}
                        >
                          <td className="px-3 py-2">
                            {t(`integrityIssues.${issue.code}`)}
                          </td>
                          <td className="px-3 py-2">
                            {t(`integrityResources.${issue.resourceType}`)}
                          </td>
                          <td className="px-3 py-2">
                            <bdi className="break-all font-mono text-xs">
                              {issue.resourceId ?? '—'}
                            </bdi>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                result.status === 'OK' && (
                  <p className="text-sm text-content-secondary">
                    {t('messages.noIssues')}
                  </p>
                )
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
