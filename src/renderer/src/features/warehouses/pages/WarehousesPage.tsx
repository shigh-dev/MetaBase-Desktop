import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Warehouse as WarehouseIcon, X } from 'lucide-react'
import type { WorkspaceContextResult, WorkspaceBranch } from '../../../../../shared/contracts/workspace'
import type { WarehouseRecord } from '../../../../../shared/contracts/warehouses'
import type { StorageLocationRecord } from '../../../../../shared/contracts/storage-locations'
import type { StorageBinRecord } from '../../../../../shared/contracts/storage-bins'
import WorkspaceLayout from '../../workspace/WorkspaceLayout'
import { useSettings } from '../../settings/SettingsProvider'
import WarehouseListPanel from '../components/WarehouseListPanel'
import StorageLocationListPanel from '../components/StorageLocationListPanel'
import StorageBinListPanel from '../components/StorageBinListPanel'
import WarehouseInspector from '../components/WarehouseInspector'
import WarehouseForm from '../components/WarehouseForm'
import StorageLocationForm from '../components/StorageLocationForm'
import StorageBinForm from '../components/StorageBinForm'
import WarehouseStatusForm from '../components/WarehouseStatusForm'
import { warehouseLocationsApi } from '../hooks/useWarehouseLocations'
import { WAREHOUSE_UI_PERMISSIONS } from '../navigation'
import { ensureWarehouseTranslations } from '../routes'

type Editor =
  | { readonly kind: 'warehouse'; readonly record: WarehouseRecord | null }
  | { readonly kind: 'location'; readonly record: StorageLocationRecord | null }
  | { readonly kind: 'bin'; readonly record: StorageBinRecord | null }
  | {
      readonly kind: 'status'
      readonly target:
        | { readonly kind: 'warehouse'; readonly record: WarehouseRecord }
        | { readonly kind: 'location'; readonly record: StorageLocationRecord }
        | { readonly kind: 'bin'; readonly record: StorageBinRecord }
    }
  | null

interface WorkspaceProps {
  readonly context: WorkspaceContextResult
  readonly identityKey: string
}

function hasBranchPermission(
  context: WorkspaceContextResult,
  code: string,
  branch: WorkspaceBranch
): boolean {
  return context.permissions.some((entry) =>
    entry.code === code && (
      entry.scope === 'TENANT' ||
      (entry.scope === 'LEGAL_ENTITY' && entry.legalEntityId === branch.legalEntityId) ||
      (entry.scope === 'BRANCH' && entry.legalEntityId === branch.legalEntityId &&
        entry.branchId === branch.id)
    )
  )
}

function WarehouseWorkspace({ context, identityKey }: WorkspaceProps): React.JSX.Element {
  const { t } = useTranslation('warehouses')
  const { snapshot } = useSettings()
  const configuredSize = snapshot?.preferences.defaultPageSize ?? 25
  const pageSize = Number.isSafeInteger(configuredSize)
    ? Math.max(1, Math.min(100, configuredSize)) : 25

  const branches = useMemo(() => context.branches.filter((branch) =>
    hasBranchPermission(context, WAREHOUSE_UI_PERMISSIONS.VIEW, branch)
  ), [context])
  const [requestedBranchId, setRequestedBranchId] = useState<string | null>(
    context.activeBranchId
  )
  const activeBranch = branches.find((branch) => branch.id === requestedBranchId) ??
    branches.find((branch) => branch.id === context.activeBranchId) ?? branches[0] ?? null

  const scopeKey = activeBranch ? `${activeBranch.legalEntityId}:${activeBranch.id}` : ''
  return <WarehouseBranchWorkspace
    key={`${identityKey}:${scopeKey}`}
    identityKey={`${identityKey}:${scopeKey}`}
    context={context}
    branch={activeBranch}
    branches={branches}
    pageSize={pageSize}
    onChangeBranch={(id) => setRequestedBranchId(id)}
    onNoAccessText={t('errors.ACCESS_DENIED')}
  />
}

interface BranchProps extends WorkspaceProps {
  readonly branch: WorkspaceBranch | null
  readonly branches: readonly WorkspaceBranch[]
  readonly pageSize: number
  readonly onChangeBranch: (branchId: string) => void
  readonly onNoAccessText: string
}

function WarehouseBranchWorkspace({
  context, identityKey, branch, branches, pageSize, onChangeBranch, onNoAccessText
}: BranchProps): React.JSX.Element {
  const { t } = useTranslation('warehouses')
  const [warehouse, setWarehouse] = useState<WarehouseRecord | null>(null)
  const [location, setLocation] = useState<StorageLocationRecord | null>(null)
  const [bin, setBin] = useState<StorageBinRecord | null>(null)
  const [editor, setEditor] = useState<Editor>(null)
  const [revision, setRevision] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const editorRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (editor) editorRef.current?.focus()
  }, [editor])

  const permitted = (permission: string): boolean =>
    branch !== null && hasBranchPermission(context, permission, branch)
  const canManage = permitted(WAREHOUSE_UI_PERMISSIONS.MANAGE)
  const canChangeStatus = permitted(WAREHOUSE_UI_PERMISSIONS.STATUS_MANAGE)
  const canViewLocations = permitted(WAREHOUSE_UI_PERMISSIONS.LOCATIONS_VIEW)
  const canManageLocations = permitted(WAREHOUSE_UI_PERMISSIONS.LOCATIONS_MANAGE)
  const canViewBins = permitted(WAREHOUSE_UI_PERMISSIONS.BINS_VIEW)
  const canManageBins = permitted(WAREHOUSE_UI_PERMISSIONS.BINS_MANAGE)
  const canViewSensitive = permitted(WAREHOUSE_UI_PERMISSIONS.SENSITIVE_VIEW)
  const canManageSensitive = canViewSensitive &&
    permitted(WAREHOUSE_UI_PERMISSIONS.SENSITIVE_MANAGE)

  const selectedWarehouse = warehouse && branch &&
    warehouse.tenantId === context.tenant.id &&
    warehouse.legalEntityId === branch.legalEntityId &&
    warehouse.branchId === branch.id ? warehouse : null
  const selectedLocation = selectedWarehouse && location &&
    location.warehouseId === selectedWarehouse.id &&
    location.tenantId === selectedWarehouse.tenantId &&
    location.legalEntityId === selectedWarehouse.legalEntityId &&
    location.branchId === selectedWarehouse.branchId ? location : null
  const selectedBin = selectedLocation && bin &&
    bin.warehouseId === selectedLocation.warehouseId &&
    bin.storageLocationId === selectedLocation.id &&
    bin.tenantId === selectedLocation.tenantId &&
    bin.legalEntityId === selectedLocation.legalEntityId &&
    bin.branchId === selectedLocation.branchId ? bin : null

  const markChanged = (): void => setRevision((n) => n + 1)
  const closeEditor = (): void => setEditor(null)

  const selectWarehouse = (record: WarehouseRecord): void => {
    if (!branch || record.tenantId !== context.tenant.id ||
      record.legalEntityId !== branch.legalEntityId || record.branchId !== branch.id) return
    setWarehouse(record)
    setLocation(null)
    setBin(null)
    closeEditor()
    setNotice(null)
  }

  const selectLocation = (record: StorageLocationRecord): void => {
    if (!selectedWarehouse || record.warehouseId !== selectedWarehouse.id ||
      record.tenantId !== selectedWarehouse.tenantId ||
      record.legalEntityId !== selectedWarehouse.legalEntityId ||
      record.branchId !== selectedWarehouse.branchId) return
    setLocation(record)
    setBin(null)
    closeEditor()
    setNotice(null)
  }

  const selectBin = (record: StorageBinRecord): void => {
    if (!selectedLocation || record.storageLocationId !== selectedLocation.id ||
      record.warehouseId !== selectedLocation.warehouseId ||
      record.tenantId !== selectedLocation.tenantId) return
    setBin(record)
    closeEditor()
    setNotice(null)
  }

  const afterSaved = (record: WarehouseRecord | StorageLocationRecord | StorageBinRecord): void => {
    if (editor?.kind === 'warehouse') {
      const saved = record as WarehouseRecord
      setWarehouse(saved)
      setLocation(null)
      setBin(null)
    } else if (editor?.kind === 'location') {
      const saved = record as StorageLocationRecord
      setLocation(saved)
      setBin(null)
    } else if (editor?.kind === 'bin') {
      setBin(record as StorageBinRecord)
      if (selectedLocation) {
        const expectedId = selectedLocation.id
        void warehouseLocationsApi.get({ storageLocationId: expectedId })
          .then((latest) => {
            if (latest && latest.id === expectedId &&
              latest.warehouseId === selectedWarehouse?.id &&
              latest.tenantId === context.tenant.id) {
              setLocation(latest)
            }
          })
          .catch(() => {
            setLocation(null)
            setBin(null)
          })
      }
    }
    closeEditor()
    setNotice('messages.saved')
    markChanged()
  }

  const afterStatus = (): void => {
    const changed = editor?.kind === 'status' ? editor.target : null
    closeEditor()
    if (changed?.kind === 'warehouse' && warehouse?.id === changed.record.id) {
      setWarehouse(null)
      setLocation(null)
      setBin(null)
    } else if (changed?.kind === 'location' && location?.id === changed.record.id) {
      setLocation(null)
      setBin(null)
    } else if (changed?.kind === 'bin' && bin?.id === changed.record.id) {
      setBin(null)
    }
    setNotice('messages.statusChanged')
    markChanged()
  }

  return (
    <main className="mx-auto w-full max-w-[1800px] space-y-6 pb-12">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <WarehouseIcon size={22} aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-2xl font-bold text-content">{t('title')}</h1>
            <p className="mt-1 text-sm text-content-secondary">{t('subtitle')}</p>
          </div>
        </div>
        {branches.length > 0 && <label className="block min-w-[220px] text-sm text-content-secondary">
          <span className="mb-1 block font-semibold">{t('messages.selectBranch')}</span>
          <select className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-content focus-visible:outline-2 focus-visible:outline-brand"
            value={branch?.id ?? ''}
            onChange={(event) => onChangeBranch(event.target.value)}>
            {branches.map((option) => <option key={option.id} value={option.id}>
              {option.code} · {option.name}
            </option>)}
          </select>
        </label>}
      </header>

      {!branch ? <section role="alert" className="rounded-2xl border border-line bg-surface p-6 text-content-secondary">
        {onNoAccessText}
      </section> : <>
        {notice && <p role="status" className="rounded-xl border border-line bg-surface p-3 text-sm text-content">
          {t(notice)}
        </p>}

        <WarehouseListPanel
          identityKey={identityKey}
          scope={{ legalEntityId: branch.legalEntityId, branchId: branch.id }}
          pageSize={pageSize}
          revision={revision}
          selectedId={selectedWarehouse?.id}
          canManage={canManage}
          canManageStatus={canChangeStatus}
          onSelect={selectWarehouse}
          onCreate={() => { setEditor({ kind: 'warehouse', record: null }); setNotice(null) }}
          onEdit={(record) => { setEditor({ kind: 'warehouse', record }); setNotice(null) }}
          onChangeStatus={(record) => { setEditor({ kind: 'status', target: { kind: 'warehouse', record } }); setNotice(null) }}
        />

        <div className="grid gap-5 xl:grid-cols-2">
          <StorageLocationListPanel
            identityKey={identityKey}
            warehouse={selectedWarehouse}
            selectedId={selectedLocation?.id}
            pageSize={pageSize}
            revision={revision}
            canView={canViewLocations}
            canManage={canManageLocations}
            canManageStatus={canChangeStatus}
            onSelect={selectLocation}
            onCreate={() => { setEditor({ kind: 'location', record: null }); setNotice(null) }}
            onEdit={(record) => { setEditor({ kind: 'location', record }); setNotice(null) }}
            onChangeStatus={(record) => { setEditor({ kind: 'status', target: { kind: 'location', record } }); setNotice(null) }}
          />
          <StorageBinListPanel
            identityKey={identityKey}
            warehouse={selectedWarehouse}
            location={selectedLocation}
            selectedId={selectedBin?.id}
            pageSize={pageSize}
            revision={revision}
            canView={canViewBins && canViewLocations}
            canManage={canManageBins}
            canManageStatus={canChangeStatus}
            onSelect={selectBin}
            onCreate={() => { setEditor({ kind: 'bin', record: null }); setNotice(null) }}
            onEdit={(record) => { setEditor({ kind: 'bin', record }); setNotice(null) }}
            onChangeStatus={(record) => { setEditor({ kind: 'status', target: { kind: 'bin', record } }); setNotice(null) }}
          />
        </div>

        <WarehouseInspector
          identityKey={identityKey}
          warehouse={selectedWarehouse}
          location={selectedLocation}
          bin={selectedBin}
          revision={revision}
          canViewSensitive={canViewSensitive}
          canCheckIntegrity={canChangeStatus}
        />

        {editor && <section ref={editorRef} tabIndex={-1} className="space-y-4 rounded-2xl border border-line bg-surface p-4 sm:p-6 focus:outline-none" aria-label={t('actions.edit')}>
          <header className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-content">{editor.kind === 'status'
              ? t('forms.changeStatus') : t(editor.record ? 'forms.edit' : 'forms.create', {
                resource: t(`resources.${editor.kind}`)
              })}</h2>
            <button type="button" aria-label={t('actions.close')} onClick={closeEditor}
              className="inline-flex size-10 items-center justify-center rounded-xl border border-line focus-visible:outline-2 focus-visible:outline-brand">
              <X size={18} aria-hidden="true" />
            </button>
          </header>
          {editor.kind === 'warehouse' && <WarehouseForm
            identityKey={identityKey}
            record={editor.record}
            legalEntityId={branch.legalEntityId}
            branchId={branch.id}
            canManage={canManage}
            canManageSensitive={canManageSensitive}
            onSaved={afterSaved}
            onCancel={closeEditor}
          />}
          {editor.kind === 'location' && selectedWarehouse && <StorageLocationForm
            identityKey={identityKey}
            record={editor.record}
            warehouseId={selectedWarehouse.id}
            canManage={canManageLocations}
            canManageSensitive={canManageSensitive}
            onSaved={afterSaved}
            onCancel={closeEditor}
          />}
          {editor.kind === 'bin' && selectedWarehouse && selectedLocation && <StorageBinForm
            identityKey={identityKey}
            record={editor.record}
            warehouseId={selectedWarehouse.id}
            storageLocationId={selectedLocation.id}
            canManage={canManageBins}
            canManageSensitive={canManageSensitive}
            onSaved={afterSaved}
            onCancel={closeEditor}
          />}
          {editor.kind === 'status' && <WarehouseStatusForm
            identityKey={identityKey}
            target={editor.target}
            canManageStatus={canChangeStatus && (
              editor.target.kind === 'warehouse' ||
              (editor.target.kind === 'location' && canManageLocations) ||
              (editor.target.kind === 'bin' && canManageBins)
            )}
            onSaved={afterStatus}
            onCancel={closeEditor}
          />}
        </section>}
      </>}
    </main>
  )
}

export default function WarehousesPage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    ensureWarehouseTranslations()
    setReady(true)
  }, [])
  if (!ready) return null

  return (
    <WorkspaceLayout>
      {({ auth, workspace }) => (
        <WarehouseWorkspace
          key={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}:${workspace.activeBranchId ?? ''}`}
          identityKey={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}`}
          context={workspace}
        />
      )}
    </WorkspaceLayout>
  )
}
