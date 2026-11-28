// src/renderer/src/features/inventory/pages/InventoryPage.tsx
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { PackageSearch, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type {
  WorkspaceContextResult,
  WorkspaceBranch
} from '../../../../../shared/contracts/workspace'

import type { WarehouseRecord } from '../../../../../shared/contracts/warehouses'

import { isWarehouseUuid } from '../../../../../shared/contracts/warehouse-validation'

import type { StockCountRecord } from '../../../../../shared/contracts/stock-adjustments-counts'

import type { InventoryTransferRecord } from '../../../../../shared/contracts/inventory-transfers'

import WorkspaceLayout from '../../workspace/WorkspaceLayout'

import WarehouseListPanel from '../../warehouses/components/WarehouseListPanel'

import { warehousesApi } from '../../warehouses/hooks/useWarehouseCore'

import { useWarehouseDetail } from '../../warehouses/hooks/useWarehouseResources'

import { ensureWarehouseTranslations } from '../../warehouses/routes'

import InventoryMovementsPanel from '../components/InventoryMovementsPanel'
import InventoryOverviewPanel from '../components/InventoryOverviewPanel'
import InventoryTrackingPanel from '../components/InventoryTrackingPanel'
import InventoryReservationsPanel from '../components/InventoryReservationsPanel'
import InventoryCountsAdjustmentsPanel from '../components/InventoryCountsAdjustmentsPanel'
import InventoryTransfersPanel from '../components/InventoryTransfersPanel'
import InventoryIntegrityPanel from '../components/InventoryIntegrityPanel'

import InventoryCountCreateForm from '../components/InventoryCountCreateForm'
import InventoryCountWorkflowForm from '../components/InventoryCountWorkflowForm'
import InventoryTransferCreateForm from '../components/InventoryTransferCreateForm'
import InventoryTransferWorkflowForm from '../components/InventoryTransferWorkflowForm'

import { inventoryUiButton } from '../hooks/useInventoryResources'

import type { InventoryScope } from '../hooks/useInventoryResources'

import { ensureInventoryTranslations } from '../routes'

import { INVENTORY_UI_PERMISSIONS as P } from '../navigation'

type Editor =
  | {
      readonly kind: 'createCount'
    }
  | {
      readonly kind: 'editCount'
      readonly count: StockCountRecord
    }
  | {
      readonly kind: 'createTransfer'
    }
  | {
      readonly kind: 'editTransfer'
      readonly transfer: InventoryTransferRecord
    }
  | null

type Tab =
  | 'movements'
  | 'balances'
  | 'tracking'
  | 'holds'
  | 'countsAndAdjustments'
  | 'transfers'
  | 'integrity'

const TABS: readonly {
  readonly key: Tab
  readonly label: string
}[] = [
  {
    key: 'balances',
    label: 'sections.balances'
  },
  {
    key: 'movements',
    label: 'sections.movements'
  },
  {
    key: 'tracking',
    label: 'sections.tracking'
  },
  {
    key: 'holds',
    label: 'sections.holds'
  },
  {
    key: 'countsAndAdjustments',
    label: 'sections.countsAndAdjustments'
  },
  {
    key: 'transfers',
    label: 'sections.transfers'
  },
  {
    key: 'integrity',
    label: 'sections.integrity'
  }
]

function permitted(
  context: WorkspaceContextResult,
  code: string,
  branch: WorkspaceBranch
): boolean {
  return context.permissions.some(
    (permission) =>
      permission.code === code &&
      (permission.scope === 'TENANT' ||
        (permission.scope === 'LEGAL_ENTITY' &&
          permission.legalEntityId === branch.legalEntityId) ||
        (permission.scope === 'BRANCH' &&
          permission.legalEntityId === branch.legalEntityId &&
          permission.branchId === branch.id))
  )
}

function permissionForBranch(
  context: WorkspaceContextResult,
  code: string,
  legalEntityId: string,
  branchId: string
): boolean {
  const branch = context.branches.find(
    (item) => item.id === branchId && item.legalEntityId === legalEntityId
  )

  return !!branch && permitted(context, code, branch)
}

interface WorkspaceProps {
  readonly context: WorkspaceContextResult
  readonly identityKey: string
  readonly initialBranchId: string | null
  readonly initialWarehouseId: string | null
  readonly initialTab: Tab
}

function InventoryWorkspace({
  context,
  identityKey,
  initialBranchId,
  initialWarehouseId,
  initialTab
}: WorkspaceProps): React.JSX.Element {
  const { t } = useTranslation('inventory')

  const branches = useMemo(
    () => context.branches.filter((branch) => permitted(context, P.VIEW, branch)),
    [context]
  )

  const [requestedBranchId, setRequestedBranchId] = useState<string | null>(
    initialBranchId ?? context.activeBranchId
  )

  const [useInitial, setUseInitial] = useState(true)

  const invalidBranch =
    useInitial &&
    initialBranchId !== null &&
    !branches.some((branch) => branch.id === initialBranchId)

  const activeBranch =
    branches.find((branch) => branch.id === requestedBranchId) ??
    branches.find((branch) => branch.id === context.activeBranchId) ??
    branches[0] ??
    null

  const branchKey = activeBranch ? `${activeBranch.legalEntityId}:${activeBranch.id}` : 'no-branch'

  return (
    <main className="mx-auto w-full max-w-[1800px] space-y-6 pb-12">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <PackageSearch size={22} aria-hidden="true" />
          </span>

          <div>
            <h1 className="text-2xl font-bold text-content">{t('title')}</h1>

            <p className="mt-1 text-sm text-content-secondary">{t('subtitle')}</p>
          </div>
        </div>

        {branches.length > 0 && (
          <label className="block min-w-[220px] text-sm text-content-secondary">
            <span className="mb-1 block font-semibold">{t('navigation')}</span>

            <select
              className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-content"

              value={invalidBranch ? '' : (activeBranch?.id ?? '')}

              onChange={(event) => {
                setUseInitial(false)
                setRequestedBranchId(event.target.value)
              }}
            >
              {invalidBranch && (
                <option value="" disabled>
                  {t('messages.selectWarehouse')}
                </option>
              )}

              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.code}
                  {' · '}
                  {branch.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>

      {!activeBranch || invalidBranch ? (
        <section role="alert" className="rounded-xl border border-line bg-surface p-5">
          {t('errors.ACCESS_DENIED')}
        </section>
      ) : (
        <InventoryBranchWorkspace
          key={`${identityKey}:${branchKey}`}
          identityKey={`${identityKey}:${branchKey}`}
          context={context}
          branch={activeBranch}

          initialWarehouseId={
            useInitial && activeBranch.id === initialBranchId ? initialWarehouseId : null
          }

          initialTab={useInitial ? initialTab : 'balances'}
        />
      )}
    </main>
  )
}

interface BranchProps {
  readonly context: WorkspaceContextResult
  readonly identityKey: string
  readonly branch: WorkspaceBranch
  readonly initialWarehouseId: string | null
  readonly initialTab: Tab
}

function InventoryBranchWorkspace({
  context,
  identityKey,
  branch,
  initialWarehouseId,
  initialTab
}: BranchProps): React.JSX.Element {
  const { t } = useTranslation('inventory')

  const [warehouse, setWarehouse] = useState<WarehouseRecord | null>(null)

  const [tab, setTab] = useState<Tab>(initialTab)

  const [choosingWarehouse, setChoosingWarehouse] = useState(false)

  const [editor, setEditor] = useState<Editor>(null)

  const [revision, setRevision] = useState(0)

  const [linkedId, setLinkedId] = useState<string | null>(initialWarehouseId)

  const editorRef = useRef<HTMLElement | null>(null)

  const can = (code: string): boolean => permitted(context, code, branch)

  const allowedWarehouses = can(P.WAREHOUSES_VIEW)

  const canCounts = can(P.COUNTS_VIEW)

  const canAdjustments = can(P.ADJUSTMENTS_VIEW)

  const canTransfers = can(P.TRANSFERS_VIEW)

  const canManageCounts = can(P.COUNTS_MANAGE)

  const canManageTransfers = can(P.TRANSFERS_MANAGE)

  const canApprove = can(P.APPROVAL_APPLY)

  const visibleTabs = TABS.filter((item) => {
    switch (item.key) {
      case 'movements':
        return can(P.MOVEMENTS_VIEW)

      case 'balances':
        return can(P.BALANCES_VIEW)

      case 'tracking':
        return can(P.TRACKING_VIEW)

      case 'holds':
        return can(P.RESERVATIONS_VIEW)

      case 'countsAndAdjustments':
        return canCounts && canAdjustments

      case 'transfers':
        return canTransfers

      case 'integrity':
        return can(P.INTEGRITY_VIEW) && can(P.BALANCES_VIEW) && canTransfers
    }
  })

  const selectedTab = visibleTabs.some((item) => item.key === tab)
    ? tab
    : (visibleTabs[0]?.key ?? null)

  const linked = useWarehouseDetail<WarehouseRecord>(
    identityKey,

    allowedWarehouses ? linkedId : null,

    (id) =>
      warehousesApi.get({
        warehouseId: id
      }),

    (row) =>
      row.tenantId === context.tenant.id &&
      row.legalEntityId === branch.legalEntityId &&
      row.branchId === branch.id &&
      row.status !== 'ARCHIVED'
  )

  const candidate = linkedId ? (!linked.loading && !linked.error ? linked.record : null) : warehouse

  const selectedWarehouse =
    allowedWarehouses &&
    candidate &&
    candidate.tenantId === context.tenant.id &&
    candidate.legalEntityId === branch.legalEntityId &&
    candidate.branchId === branch.id
      ? candidate
      : null

  const activeWarehouse = selectedWarehouse?.status === 'ACTIVE'

  const scope: InventoryScope | null = selectedWarehouse
    ? {
        legalEntityId: branch.legalEntityId,
        branchId: branch.id,
        warehouseId: selectedWarehouse.id
      }
    : null

  const scopedKey = `${identityKey}:${selectedWarehouse?.id ?? 'no-warehouse'}`

  function closeEditor(): void {
    setEditor(null)
  }

  function afterCountSaved(count: StockCountRecord): void {
    if (
      !scope ||
      count.tenantId !== context.tenant.id ||
      count.legalEntityId !== scope.legalEntityId ||
      count.branchId !== scope.branchId ||
      count.warehouseId !== scope.warehouseId
    ) {
      closeEditor()
      return
    }

    setEditor({
      kind: 'editCount',
      count
    })

    setRevision((value) => value + 1)
  }

  function afterTransferSaved(transfer: InventoryTransferRecord): void {
    if (
      !scope ||
      transfer.legalEntityId !== scope.legalEntityId ||
      !(
        (transfer.fromBranchId === scope.branchId &&
          transfer.fromWarehouseId === scope.warehouseId) ||
        (transfer.toBranchId === scope.branchId && transfer.toWarehouseId === scope.warehouseId)
      )
    ) {
      closeEditor()
      return
    }

    setEditor({
      kind: 'editTransfer',
      transfer
    })

    setRevision((value) => value + 1)
  }

  useEffect(() => {
    if (editor) {
      editorRef.current?.focus()
    }
  }, [editor])

  return (
    <div className="space-y-5">
      {allowedWarehouses && selectedWarehouse && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4">
          <p className="font-semibold">
            {selectedWarehouse.name}
            {' · '}
            <bdi>{selectedWarehouse.code}</bdi>
          </p>

          <button
            type="button"
            className={inventoryUiButton}
            aria-expanded={choosingWarehouse}
            onClick={() => setChoosingWarehouse((value) => !value)}
          >
            {t(choosingWarehouse ? 'actions.close' : 'actions.view')}
          </button>
        </div>
      )}

      {linkedId && linked.loading && <p role="status">{t('messages.loading')}</p>}

      {linkedId && linked.error && (
        <p role="alert" className="text-danger">
          {t(linked.error === 'errors.NOT_FOUND' ? 'errors.INVALID_REQUEST' : linked.error)}
        </p>
      )}

      {allowedWarehouses && (!selectedWarehouse || choosingWarehouse) && (
        <WarehouseListPanel
          identityKey={identityKey}

          scope={{
            legalEntityId: branch.legalEntityId,
            branchId: branch.id
          }}

          selectedId={selectedWarehouse?.id}
          canManage={false}
          canManageStatus={false}

          onSelect={(record) => {
            if (
              record.tenantId !== context.tenant.id ||
              record.legalEntityId !== branch.legalEntityId ||
              record.branchId !== branch.id
            )
              return

            setLinkedId(null)
            setWarehouse(record)
            setChoosingWarehouse(false)
            setEditor(null)
          }}
        />
      )}

      {!allowedWarehouses && (
        <p role="alert" className="rounded-xl border border-line bg-surface p-4 text-sm">
          {t('errors.ACCESS_DENIED')}
          {' — warehouses.view'}
        </p>
      )}

      {scope && (
        <section className="rounded-2xl border border-line bg-surface p-4">
          <div role="tablist" aria-label={t('navigation')} className="mt-3 flex flex-wrap gap-2">
            {visibleTabs.map((item) => (
              <button
                key={item.key}
                role="tab"
                type="button"

                className={`${inventoryUiButton} ${
                  selectedTab === item.key ? 'bg-brand-soft text-brand' : ''
                }`}

                aria-selected={selectedTab === item.key}

                onClick={() => {
                  setTab(item.key)
                  closeEditor()
                }}
              >
                {t(item.label)}
              </button>
            ))}
          </div>

          {visibleTabs.length === 0 && (
            <p role="alert" className="pt-3 text-sm">
              {t('errors.ACCESS_DENIED')}
            </p>
          )}
        </section>
      )}

      {selectedTab === 'movements' && (
        <InventoryMovementsPanel
          identityKey={scopedKey}
          scope={scope}
          canView={can(P.MOVEMENTS_VIEW)}
          revision={revision}
        />
      )}

      {selectedTab === 'balances' && (
        <InventoryOverviewPanel
          key={scopedKey}
          identityKey={scopedKey}
          scope={scope}
          canView={can(P.BALANCES_VIEW)}
          revision={revision}
        />
      )}

      {selectedTab === 'tracking' && (
        <InventoryTrackingPanel
          identityKey={scopedKey}
          scope={scope}
          canView={can(P.TRACKING_VIEW)}
          revision={revision}
        />
      )}

      {selectedTab === 'holds' && (
        <InventoryReservationsPanel
          identityKey={scopedKey}
          scope={scope}
          canView={can(P.RESERVATIONS_VIEW)}
          revision={revision}
        />
      )}

      {selectedTab === 'countsAndAdjustments' && (
        <InventoryCountsAdjustmentsPanel
          identityKey={scopedKey}
          scope={scope}
          canView={canCounts && canAdjustments}

          canManageCounts={canManageCounts && activeWarehouse}

          revision={revision}

          onCreateCount={() => {
            if (scope && canManageCounts && activeWarehouse) {
              setEditor({
                kind: 'createCount'
              })
            }
          }}

          onCountSelect={(count) => {
            if (
              scope &&
              count.warehouseId === scope.warehouseId &&
              count.branchId === scope.branchId
            ) {
              setEditor({
                kind: 'editCount',
                count
              })
            }
          }}
        />
      )}

      {selectedTab === 'transfers' && (
        <InventoryTransfersPanel
          identityKey={scopedKey}
          scope={scope}
          canView={canTransfers}

          canManageTransfers={canManageTransfers && activeWarehouse}

          revision={revision}

          onCreateTransfer={() => {
            if (scope && canManageTransfers && activeWarehouse) {
              setEditor({
                kind: 'createTransfer'
              })
            }
          }}

          onTransferSelect={(transfer) => {
            if (
              !scope ||
              transfer.legalEntityId !== scope.legalEntityId ||
              !(
                (transfer.fromBranchId === scope.branchId &&
                  transfer.fromWarehouseId === scope.warehouseId) ||
                (transfer.toBranchId === scope.branchId &&
                  transfer.toWarehouseId === scope.warehouseId)
              )
            )
              return

            setEditor({
              kind: 'editTransfer',
              transfer
            })
          }}
        />
      )}

      {selectedTab === 'integrity' && (
        <InventoryIntegrityPanel
          identityKey={scopedKey}
          scope={scope}

          canView={can(P.INTEGRITY_VIEW) && can(P.BALANCES_VIEW) && canTransfers}

          revision={revision}
        />
      )}

      {editor && scope && (
        <section
          ref={editorRef}
          tabIndex={-1}
          className="rounded-2xl border border-line bg-surface p-4 focus:outline-none"
          aria-label={t('navigation')}
        >
          <div className="mb-3 flex justify-end">
            <button
              type="button"
              className={inventoryUiButton}
              onClick={closeEditor}
              aria-label={t('actions.close')}
            >
              <X size={16} aria-hidden="true" />

              {t('actions.close')}
            </button>
          </div>

          {editor.kind === 'createCount' && (
            <InventoryCountCreateForm
              identityKey={scopedKey}
              scope={scope}
              canManage={canManageCounts}
              onSaved={afterCountSaved}
              onCancel={closeEditor}
            />
          )}

          {editor.kind === 'editCount' && (
            <InventoryCountWorkflowForm
              key={`${editor.count.id}:${editor.count.version}`}
              identityKey={scopedKey}
              count={editor.count}
              canManage={canManageCounts}
              canApprove={canApprove}
              onSaved={afterCountSaved}
              onCancel={closeEditor}
            />
          )}

          {editor.kind === 'createTransfer' && (
            <InventoryTransferCreateForm
              identityKey={scopedKey}
              source={scope}
              canManage={canManageTransfers}
              onSaved={afterTransferSaved}
              onCancel={closeEditor}
            />
          )}

          {editor.kind === 'editTransfer' && (
            <InventoryTransferWorkflowForm
              key={`${editor.transfer.id}:${editor.transfer.version}`}
              identityKey={scopedKey}
              transfer={editor.transfer}

              canManageSource={permissionForBranch(
                context,
                P.TRANSFERS_MANAGE,
                editor.transfer.legalEntityId,
                editor.transfer.fromBranchId
              )}

              canManageDestination={permissionForBranch(
                context,
                P.TRANSFERS_MANAGE,
                editor.transfer.legalEntityId,
                editor.transfer.toBranchId
              )}

              canApprove={permissionForBranch(
                context,
                P.APPROVAL_APPLY,
                editor.transfer.legalEntityId,
                editor.transfer.fromBranchId
              )}

              onSaved={afterTransferSaved}
              onCancel={closeEditor}
            />
          )}
        </section>
      )}
    </div>
  )
}

export default function InventoryPage(): React.JSX.Element | null {
  const [ready, setReady] = useState(false)

  const [params] = useSearchParams()

  const rawBranch = params.get('branchId')

  const rawWarehouse = params.get('warehouseId')

  const initialBranchId = isWarehouseUuid(rawBranch) ? rawBranch : null

  const initialWarehouseId = initialBranchId && isWarehouseUuid(rawWarehouse) ? rawWarehouse : null

  const initialTab = TABS.find((item) => item.key === params.get('tab'))?.key ?? 'balances'

  useEffect(() => {
    ensureWarehouseTranslations()
    ensureInventoryTranslations()
    setReady(true)
  }, [])

  if (!ready) return null

  return (
    <WorkspaceLayout>
      {({ auth, workspace }) => (
        <InventoryWorkspace
          key={JSON.stringify([
            auth.identity.tenantId,
            auth.identity.userId,
            auth.identity.deviceId,
            workspace.activeBranchId,
            initialBranchId,
            initialWarehouseId,
            initialTab,

            workspace.permissions.map((permission) => JSON.stringify(permission)).sort()
          ])}

          identityKey={`${auth.identity.tenantId}:${auth.identity.userId}:${auth.identity.deviceId}`}

          context={workspace}
          initialBranchId={initialBranchId}
          initialWarehouseId={initialWarehouseId}
          initialTab={initialTab}
        />
      )}
    </WorkspaceLayout>
  )
}
