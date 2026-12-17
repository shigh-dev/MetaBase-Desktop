// src/renderer/src/features/warehouses/pages/WarehousesPage.tsx
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { ArrowLeftRight, Box, Building2, CheckCircle2, ClipboardList, Star, Warehouse as WarehouseIcon } from 'lucide-react'
import type { WorkspaceContextResult, WorkspaceBranch } from '../../../../../shared/contracts/workspace'
import { isMatchingWarehouseCentralState, isWarehouseCentralRequest } from '../../../../../shared/contracts/warehouses'
import type { WarehouseRecord, WarehouseCentralState, WarehouseCentralRequest } from '../../../../../shared/contracts/warehouses'
import { isWarehouseUuid, isWarehouseVersion } from '../../../../../shared/contracts/warehouse-validation'
import { ALL_BUSINESS_TOPICS } from '../../../../../shared/contracts/business-events/business-events'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { useSettings } from '../../settings/SettingsProvider'
import WarehouseListPanel from '../components/WarehouseListPanel'
import WarehouseInspector from '../components/WarehouseInspector'
import WarehouseForm from '../components/WarehouseForm'
import WarehouseDeleteDialog from '../components/WarehouseDeleteDialog'
import { warehousesApi } from '../hooks/useWarehouseCore'
import { useWarehouseDetail, useWarehouseMutation } from '../hooks/useWarehouseResources'
import { WAREHOUSE_UI_PERMISSIONS as P, WAREHOUSE_CREATE_PERMISSIONS, WAREHOUSE_DELETE_PERMISSIONS } from '../navigation'
import { ensureWarehouseTranslations } from '../routes'

type Editor =
  | { kind: 'create' }
  | { kind: 'edit' | 'delete'; record: WarehouseRecord }

interface WorkspaceProps {
  readonly context: WorkspaceContextResult
  readonly identityKey: string
}

function hasBranchPermission(context: WorkspaceContextResult, code: string, branch: WorkspaceBranch): boolean {
  return context.permissions.some(entry => entry.code === code && (
    entry.scope === 'TENANT' ||
    (entry.scope === 'LEGAL_ENTITY' && entry.legalEntityId === branch.legalEntityId) ||
    (entry.scope === 'BRANCH' && entry.legalEntityId === branch.legalEntityId && entry.branchId === branch.id)
  ))
}

interface BranchProps extends WorkspaceProps {
  readonly branch: WorkspaceBranch
  readonly branches: readonly WorkspaceBranch[]
  readonly pageSize: number
  readonly onChangeBranch: (branchId: string) => void
}

const secondaryLink = 'inline-flex min-h-9 items-center gap-2 rounded-app-sm border border-line px-3 text-xs font-medium text-content-secondary hover:bg-surface-hover hover:text-content focus-visible:outline-2 focus-visible:outline-brand'

function WarehouseBranchWorkspace({ context, identityKey, branch, branches, pageSize, onChangeBranch }: BranchProps): React.JSX.Element {
  const { t } = useTranslation('warehouses')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [revision, setRevision] = useState(0)
  const [confirmation, setConfirmation] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const mutation = useWarehouseMutation()

  const can = (code: string): boolean => hasBranchPermission(context, code, branch)
  const canManage = can(P.MANAGE)
  const canCreate = WAREHOUSE_CREATE_PERMISSIONS.every(can)
  const canDelete = WAREHOUSE_DELETE_PERMISSIONS.every(can)
  const canViewSensitive = can(P.SENSITIVE_VIEW)
  const canManageSensitive = canViewSensitive && can(P.SENSITIVE_MANAGE)
  const canSetCentral = canCreate && context.permissions.some(permission => permission.code === 'settings.manage' && permission.scope === 'TENANT')
  const scope = { legalEntityId: branch.legalEntityId, branchId: branch.id }
  const matches = (row: WarehouseRecord): boolean =>
    !!row && isWarehouseUuid(row.id) && isWarehouseVersion(row.version) &&
    row.tenantId === context.tenant.id && row.legalEntityId === branch.legalEntityId &&
    row.branchId === branch.id && row.archivedAt === null && row.status !== 'ARCHIVED'

  const detail = useWarehouseDetail<WarehouseRecord>(
    identityKey, selectedId, id => warehousesApi.get({ warehouseId: id }), matches, revision
  )
  const inspected = detail.record
  const current = !detail.loading && !detail.error ? inspected : null
  const central = useWarehouseDetail<WarehouseCentralState>(
    `${identityKey}:${inspected?.version ?? 0}`, inspected?.id ?? null,
    async id => {
      if (!inspected || inspected.id !== id) throw new Error('INVALID_REQUEST')
      return warehousesApi.central({ action: 'READ', warehouseId: id, version: inspected.version })
    },
    value => !!inspected && isMatchingWarehouseCentralState(value, inspected),
    revision
  )
  const centralState = current && !central.loading && !central.error ? central.record : null
  const confirmationKey = centralState ? `${centralState.id}:${centralState.warehouseVersion}:${centralState.settingsVersion}` : null
  const locked = !!editor || mutation.saving

  useEffect(() => {
    return window.api?.businessEvents?.subscribe(({ topics }) => {
      if (topics.some(topic => topic === ALL_BUSINESS_TOPICS || ['auth', 'permissions', 'license'].includes(topic))) {
        setSelectedId(null)
        setEditor(null)
        setNotice(null)
        setConfirmation(null)
      }
    })
  }, [])

  function refresh(): void {
    setConfirmation(null)
    setRevision(n => n + 1)
  }

  function select(row: WarehouseRecord): void {
    if (locked || !matches(row)) return
    setSelectedId(row.id)
    setNotice(null)
    setConfirmation(null)
    mutation.clearError()
  }

  function open(kind: 'edit' | 'delete', row: WarehouseRecord): void {
    if (locked || !matches(row) || row.isSystemProtected ||
        (kind === 'delete' ? !canDelete : !canManage || !['DRAFT', 'ACTIVE', 'PAUSED'].includes(row.status))) return
    setSelectedId(row.id)
    setNotice(null)
    setConfirmation(null)
    mutation.clearError()
    setEditor({ kind, record: row })
  }

  function create(): void {
    if (locked || !canCreate) return
    setNotice(null)
    setConfirmation(null)
    mutation.clearError()
    setEditor({ kind: 'create' })
  }

  function saved(row: WarehouseRecord): void {
    if (!matches(row)) return
    setSelectedId(row.id)
    setNotice('messages.saved')
    setEditor(null)
    refresh()
  }

  function deleted(row: WarehouseRecord): void {
    if (editor?.kind !== 'delete' || row.id !== editor.record.id ||
        row.tenantId !== context.tenant.id || row.legalEntityId !== branch.legalEntityId ||
        row.branchId !== branch.id || row.status !== 'ARCHIVED' || !row.archivedAt) return
    setSelectedId(null)
    setNotice('ui.deleted')
    setEditor(null)
    refresh()
  }

  function cancel(): void {
    setEditor(null)
  }

  async function setCentral(): Promise<void> {
    if (locked || !current || !centralState || !canSetCentral || !centralState.eligible ||
        centralState.isCentral || confirmationKey === null || confirmation !== confirmationKey) return
    const request: WarehouseCentralRequest = { action: 'SET', warehouseId: current.id, version: current.version, settingsVersion: centralState.settingsVersion, confirmed: true }
    if (!isWarehouseCentralRequest(request)) return
    try {
      await mutation.execute(async () => {
        const result = await warehousesApi.central(request)
        if (!isMatchingWarehouseCentralState(result, current) || !result.isCentral ||
            result.settingsVersion !== request.settingsVersion + 1) throw new Error('INTERNAL_ERROR')
      })
      setNotice('ui.centralChanged')
      refresh()
    } catch {
      setConfirmation(null)
      central.refresh()
    }
  }

  function inventoryPath(row: WarehouseRecord, tab: string): string {
    return `/inventory?${new URLSearchParams({ branchId: row.branchId, warehouseId: row.id, tab }).toString()}`
  }

  const shownForm = editor?.kind === 'create' || editor?.kind === 'edit' ? editor : null

  return (
    <main className="mx-auto w-full max-w-[1450px] space-y-3 pb-5 text-content">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-app-md border border-line bg-surface text-content"><WarehouseIcon size={23} aria-hidden="true" /></span>
          <h1 className="tracking-tight text-xl font-semibold sm:text-xl">{t('title')}</h1>
        </div>
        <label className="flex min-w-0 items-center gap-2 rounded-app-md border border-line bg-surface px-3 py-1">
          <Building2 size={17} className="shrink-0 text-content-secondary" aria-hidden="true" />
          <span className="sr-only">{t('ui.branch')}</span>
          <select value={branch.id} disabled={locked} onChange={event => {
            if (branches.some(row => row.id === event.target.value)) onChangeBranch(event.target.value)
          }} className="min-h-9 min-w-0 max-w-[240px] rounded-app-sm bg-surface text-sm text-content outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50">
            {branches.map(row => <option key={row.id} value={row.id}>{row.name} · {row.code}</option>)}
          </select>
        </label>
      </header>
      {notice && <p role="status" className="flex items-center gap-2 rounded-app-sm border border-line bg-surface px-3 py-2 text-sm text-success"><CheckCircle2 size={17} aria-hidden="true" />{t(notice)}</p>}
      <div className="grid min-w-0 items-start gap-3 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <WarehouseListPanel identityKey={identityKey} scope={scope} pageSize={pageSize} revision={revision}
          selectedId={selectedId} canCreate={canCreate} canManage={canManage} canDelete={canDelete}
          interactionLocked={locked} onSelect={select} onCreate={create} onEdit={row => open('edit', row)} onDelete={row => open('delete', row)}
          onRefresh={() => { detail.refresh(); central.refresh(); setConfirmation(null) }} />

        <section className={`mb-panel min-w-0 rounded-app-lg border border-line bg-surface ${shownForm ? 'order-first xl:order-none' : ''}`} aria-label={t('sections.warehouseDetails')}>
          {shownForm ? (
            <>
              <header className="flex items-center gap-2 border-b border-line p-3">
                <WarehouseIcon size={18} className="text-content-secondary" aria-hidden="true" />
                <h2 className="font-semibold">{t(shownForm.kind === 'create' ? 'form.createWarehouse' : 'form.editWarehouse')}</h2>
              </header>
              <div className="p-4">
                <WarehouseForm identityKey={identityKey} record={shownForm.kind === 'edit' ? shownForm.record : null}
                  legalEntityId={branch.legalEntityId} branchId={branch.id}
                  canManage={shownForm.kind === 'create' ? canCreate : canManage} canManageSensitive={canManageSensitive}
                  onSaved={saved} onCancel={cancel} />
              </div>
            </>
          ) : selectedId ? (
            <div className="space-y-3 p-4">
              {detail.loading && <p role="status" className="text-sm text-content-muted">{t('messages.loading')}</p>}
              {detail.error && <p role="alert" className="text-sm text-danger">{t(detail.error)}</p>}
              {current && (
                <>
                  <WarehouseInspector warehouse={current} canViewSensitive={canViewSensitive} canCheckIntegrity={!locked && can(P.STATUS_MANAGE)} />
                  <div className="space-y-3 border-t border-line pt-3">
                    {central.loading && <p role="status" className="text-xs text-content-muted">{t('messages.loading')}</p>}
                    {central.error && <p role="alert" className="text-xs text-danger">{t(central.error)}</p>}
                    {centralState && (
                      <>
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <Star size={17} className={centralState.isCentral ? 'text-brand' : 'text-content-muted'} aria-hidden="true" />
                          {t(centralState.isCentral ? 'ui.centralWarehouse' : 'ui.branchWarehouse')}
                        </div>
                        {!centralState.configured && <p className="text-xs text-content-secondary">{t('ui.noCentral')}</p>}
                        {centralState.isCentral && <p className="text-xs text-content-secondary">{t('ui.centralProtected')}</p>}
                        {canSetCentral && !centralState.isCentral && centralState.eligible && (
                          <div className="space-y-2 rounded-app-sm border border-line p-3">
                            <label className="flex items-start gap-2 text-sm">
                              <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand" disabled={locked}
                                checked={confirmationKey !== null && confirmation === confirmationKey}
                                onChange={event => setConfirmation(event.target.checked ? confirmationKey : null)} />
                              {t('ui.confirmCentral')}
                            </label>
                            <button type="button" onClick={() => void setCentral()} disabled={locked || confirmationKey === null || confirmation !== confirmationKey}
                              className="inline-flex min-h-9 items-center gap-2 rounded-app-sm bg-brand px-3 text-sm font-medium text-on-brand disabled:opacity-50">
                              <Star size={15} aria-hidden="true" />{t('ui.setCentral')}
                            </button>
                          </div>
                        )}
                        {canSetCentral && !centralState.isCentral && !centralState.eligible && <p className="text-xs text-content-muted">{t('ui.centralIneligible')}</p>}
                      </>
                    )}
                    {mutation.error && <p role="alert" className="text-sm text-danger">{t(mutation.error)}</p>}
                  </div>
                  {!locked && current.status === 'ACTIVE' && can('inventory.view') && (
                    <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                      {can('inventory.balances.view') && <Link to={inventoryPath(current, 'balances')} className={secondaryLink}><Box size={16} aria-hidden="true" />{t('ui.inventory')}</Link>}
                      {can('inventory.counts.view') && can('inventory.adjustments.view') && <Link to={inventoryPath(current, 'countsAndAdjustments')} className={secondaryLink}><ClipboardList size={16} aria-hidden="true" />{t('ui.stock')}</Link>}
                      {can('inventory.transfers.view') && <Link to={inventoryPath(current, 'transfers')} className={secondaryLink}><ArrowLeftRight size={16} aria-hidden="true" />{t('ui.transfers')}</Link>}
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="flex min-h-52 flex-col items-center justify-center gap-3 p-4 text-center text-sm text-content-secondary">
              <WarehouseIcon size={36} strokeWidth={1.3} aria-hidden="true" /><p>{t('messages.selectWarehouse')}</p>
            </div>
          )}
        </section>
      </div>
      {editor?.kind === 'delete' && (
        <WarehouseDeleteDialog key={`${editor.record.id}:${editor.record.version}`} record={editor.record} identityKey={identityKey}
          legalEntityId={branch.legalEntityId} branchId={branch.id} canDelete={canDelete}
          onDeleted={deleted} onCancel={cancel} onRefresh={() => { setEditor(null); refresh() }} />
      )}
    </main>
  )
}

function WarehouseWorkspace({ context, identityKey }: WorkspaceProps): React.JSX.Element {
  const { t } = useTranslation('warehouses')
  const { snapshot } = useSettings()
  const configuredSize = snapshot?.preferences.defaultPageSize ?? 25
  const pageSize = Number.isSafeInteger(configuredSize) ? Math.max(1, Math.min(100, configuredSize)) : 25
  const branches = useMemo(() => context.branches.filter(branch => hasBranchPermission(context, P.VIEW, branch)), [context])
  const [requestedBranchId, setRequestedBranchId] = useState<string | null>(context.activeBranchId)
  const branch = branches.find(row => row.id === requestedBranchId) ?? branches.find(row => row.id === context.activeBranchId) ?? branches[0]
  if (!branch) return <p role="alert" className="rounded-app-md border border-line bg-surface p-4">{t('errors.ACCESS_DENIED')}</p>
  const permissionKey = JSON.stringify(context.permissions.map(permission => JSON.stringify(permission)).sort())
  const key = `${identityKey}:${branch.legalEntityId}:${branch.id}:${permissionKey}`
  return <WarehouseBranchWorkspace key={key} identityKey={key} context={context} branch={branch} branches={branches} pageSize={pageSize} onChangeBranch={setRequestedBranchId} />
}

export default function WarehousesPage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  useEffect(() => { ensureWarehouseTranslations(); setReady(true) }, [])
  if (!ready) return null
  return (
    <WorkspaceLayout>
      {({ auth, workspace }) => {
        const key = `${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}`
        return <WarehouseWorkspace key={`${key}:${workspace.activeBranchId ?? ''}`} identityKey={key} context={workspace} />
      }}
    </WorkspaceLayout>
  )
}
