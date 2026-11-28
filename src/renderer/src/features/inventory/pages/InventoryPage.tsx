// src/renderer/src/features/inventory/pages/InventoryPage.tsx
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { PackageSearch } from 'lucide-react'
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

import { warehousesApi, useWarehouses } from '../../warehouses/hooks/useWarehouseCore'

import { useWarehouseDetail } from '../../warehouses/hooks/useWarehouseResources'

import { ensureWarehouseTranslations } from '../../warehouses/routes'

import InventoryMovementsPanel from '../components/InventoryMovementsPanel'
import InventoryOverviewPanel from '../components/InventoryOverviewPanel'
import InventoryTrackingPanel from '../components/InventoryTrackingPanel'
import InventoryReservationsPanel from '../components/InventoryReservationsPanel'
import InventoryCountsAdjustmentsPanel, { OwnerActions } from '../components/InventoryCountsAdjustmentsPanel'
import InventoryTransfersPanel from '../components/InventoryTransfersPanel'
import InventoryIntegrityPanel from '../components/InventoryIntegrityPanel'

import InventoryCountCreateForm from '../components/InventoryCountCreateForm'
import InventoryCountWorkflowForm from '../components/InventoryCountWorkflowForm'
import InventoryTransferCreateForm from '../components/InventoryTransferCreateForm'
import InventoryTransferWorkflowForm from '../components/InventoryTransferWorkflowForm'

import { inventoryUiButton, inventoryUiControl } from '../hooks/useInventoryResources'
import type { InventoryOverviewRow } from '../../../../../shared/contracts/inventory-overview'

import type { InventoryScope } from '../hooks/useInventoryResources'

import { ensureInventoryTranslations } from '../routes'

import { INVENTORY_UI_PERMISSIONS as P, transferText } from '../navigation'

type Editor =
  | {
      readonly kind: 'createCount'
      readonly initialType: 'OPENING' | 'CYCLE'
      readonly initialSearch?: string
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
  const { t, i18n } = useTranslation('inventory')
  const branchLabel = i18n.language.startsWith('ps') ? 'څانګه' : i18n.language.startsWith('en') ? 'Branch' : 'شعبه'

  const branches = useMemo(
    () => context.branches.filter((branch) => permitted(context, P.VIEW, branch)),
    [context]
  )

  const [requestedBranchId, setRequestedBranchId] = useState<string | null>(
    initialBranchId ?? context.activeBranchId
  )

  const [useInitial, setUseInitial] = useState(true)
  const [editorOpen, setEditorOpen] = useState(false)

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
            <span className="mb-1 block font-semibold">{branchLabel}</span>

            <select
              className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-content"

              disabled={editorOpen}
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
          onEditorChange={setEditorOpen}
        />
      )}
    </main>
  )
}

interface BranchProps {
  readonly onEditorChange: (open: boolean) => void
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
  initialTab,
  onEditorChange
}: BranchProps): React.JSX.Element {
  const { t, i18n } = useTranslation('inventory')
  const { t: tw } = useTranslation('warehouses')
  const labels = i18n.language.startsWith('ps') ? {
    warehouse: 'ګودام', opening: 'لومړنۍ زېرمه ثبتول', count: 'شمېرنه او سمون',
    advanced: 'نور عملیات', allWarehouses: 'غیرفعال ګودامونه هم', success: 'زېرمه ثبت شوه.',
    transfer: 'د توکو لېږد', history: 'د حرکتونو تاریخچه', noWarehouse: 'ګودام وټاکئ'
  } : i18n.language.startsWith('en') ? {
    warehouse: 'Warehouse', opening: 'Record opening stock', count: 'Count and adjust',
    advanced: 'More operations', allWarehouses: 'Include inactive warehouses', success: 'Inventory posted.',
    transfer: 'Transfer stock', history: 'Movement history', noWarehouse: 'Select warehouse'
  } : {
    warehouse: 'گدام', opening: 'ثبت موجودی اولیه', count: 'شمارش و اصلاح',
    advanced: 'عملیات بیشتر', allWarehouses: 'نمایش گدام‌های غیرفعال', success: 'موجودی ثبت شد.',
    transfer: 'انتقال اجناس', history: 'تاریخچه گردش', noWarehouse: 'گدام را انتخاب کنید'
  }
  const [warehousePage, setWarehousePage] = useState(1)
  const [showAll, setShowAll] = useState(false)
  const [notice, setNotice] = useState<false | 'STOCK' | 'TRANSFER'>(false)
  const [automaticSelection, setAutomaticSelection] = useState(initialWarehouseId === null)

  const [tab, setTab] = useState<Tab>(initialTab)
  const [transferDirection, setTransferDirection] = useState<'OUTBOUND' | 'INBOUND'>('OUTBOUND')

  const [editor, setEditor] = useState<Editor>(null)

  const [revision, setRevision] = useState(0)

  const [linkedId, setLinkedId] = useState<string | null>(initialWarehouseId)

  const editorRef = useRef<HTMLElement | null>(null)
  const latestEditor = useRef(editor)
  latestEditor.current = editor
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const editorOpen = editor !== null
  useEffect(() => {
    onEditorChange(editorOpen)
    return () => onEditorChange(false)
  }, [editorOpen, onEditorChange])

  const can = (code: string): boolean => permitted(context, code, branch)

  const allowedWarehouses = can(P.WAREHOUSES_VIEW)

  const canCounts = can(P.COUNTS_VIEW)

  const canAdjustments = can(P.ADJUSTMENTS_VIEW)

  const canTransfers = can(P.TRANSFERS_VIEW)

  const canManageCounts = can(P.COUNTS_MANAGE)

  const canManageTransfers = can(P.TRANSFERS_MANAGE)
  const ownerHint = context.roles.some(role => role.code === 'OWNER' && role.scope === 'TENANT') &&
    context.permissions.some(permission => permission.code === 'settings.manage' && permission.scope === 'TENANT')
  const localBranchAllowed = (item: WorkspaceBranch): boolean => ownerHint && item.legalEntityId === branch.legalEntityId &&
    permitted(context, P.TRANSFERS_LOCAL, item) && permitted(context, P.TRANSFERS_VIEW, item)
  const localBranches = context.branches.filter(item => localBranchAllowed(item) && permitted(context, P.WAREHOUSES_VIEW, item))
  const legacyBranches = context.branches.filter(item => item.legalEntityId === branch.legalEntityId &&
    permitted(context, P.TRANSFERS_MANAGE, item) && permitted(context, P.WAREHOUSES_VIEW, item))
  const canLocal = localBranchAllowed(branch) && can(P.BALANCES_VIEW)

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

  const warehouseOptions = useWarehouses(identityKey, allowedWarehouses ? {
    legalEntityId: branch.legalEntityId, branchId: branch.id,
    page: warehousePage, pageSize: 50, status: showAll ? 'ALL' : 'ACTIVE'
  } : null)
  const warehousePages = Math.max(1, Math.ceil(warehouseOptions.total / 50))
  useEffect(() => {
    if (!warehouseOptions.loading && !warehouseOptions.error && warehousePage > warehousePages) {
      setWarehousePage(warehousePages)
    }
  }, [warehouseOptions.loading, warehouseOptions.error, warehousePage, warehousePages])
  useEffect(() => {
    if (!automaticSelection || linkedId || warehouseOptions.loading || warehouseOptions.error || !allowedWarehouses) return
    const active = warehouseOptions.items.filter(row => row.status === 'ACTIVE' && row.archivedAt === null)
    const first = active.find(row => row.isDefault) ?? active[0]
    if (first) {
      setLinkedId(first.id)
      setAutomaticSelection(false)
    }
  }, [automaticSelection, linkedId, warehouseOptions.loading, warehouseOptions.error, warehouseOptions.items, allowedWarehouses])

  const linked = useWarehouseDetail<WarehouseRecord>(
    identityKey, allowedWarehouses ? linkedId : null,
    id => warehousesApi.get({ warehouseId: id }),
    row => row.tenantId === context.tenant.id && row.legalEntityId === branch.legalEntityId &&
      row.branchId === branch.id && row.status !== 'ARCHIVED' && row.archivedAt === null
  )
  const selectedWarehouse = allowedWarehouses && !linked.error ? linked.record : null
  const activeWarehouse = selectedWarehouse?.status === 'ACTIVE' && !linked.loading
  const canLocalTransfer = canLocal && activeWarehouse && selectedWarehouse?.allowShipping === true &&
    selectedWarehouse.allowTransfers && !selectedWarehouse.isVirtualWarehouse && !selectedWarehouse.isQuarantineWarehouse &&
    !selectedWarehouse.requireLocationTracking && !selectedWarehouse.requireBinTracking
  const canCreateTransfer = canTransfers && activeWarehouse && selectedWarehouse?.allowTransfers === true &&
    selectedWarehouse.allowShipping && (canLocalTransfer || canManageTransfers)
  const canCreateCount = activeWarehouse && canManageCounts && canCounts && canAdjustments
  const productPermission = (code: string) => context.permissions.some(entry => entry.code === code && entry.scope === 'TENANT')
  const canCreateOpening = canCreateCount && productPermission('catalog.products.view') &&
    !selectedWarehouse?.requireLocationTracking && !selectedWarehouse?.requireBinTracking &&
    !selectedWarehouse?.isVirtualWarehouse && !selectedWarehouse?.isQuarantineWarehouse && selectedWarehouse?.allowReceiving === true
  const canPostOpening = canCreateOpening && productPermission('catalog.products.manage') &&
    can('inventory.adjustments.manage') && can('inventory.movements.post') &&
    context.roles.some(role => role.code === 'OWNER' && role.scope === 'TENANT')

  const scope: InventoryScope | null = selectedWarehouse
    ? {
        legalEntityId: branch.legalEntityId,
        branchId: branch.id,
        warehouseId: selectedWarehouse.id
      }
    : null

  const scopedKey = `${identityKey}:${selectedWarehouse?.id ?? 'no-warehouse'}`

  function closeEditor(): void {
    latestEditor.current = null
    setEditor(null)
    setRevision(value => value + 1)
  }

  function openCount(initialType: 'OPENING' | 'CYCLE', row?: InventoryOverviewRow): void {
    if (editor || !scope || !canCreateCount || (initialType === 'OPENING' && !canCreateOpening)) return
    if (row && (row.tenantId !== context.tenant.id || row.legalEntityId !== scope.legalEntityId ||
        row.branchId !== scope.branchId || row.warehouseId !== scope.warehouseId || row.productStatus !== 'ACTIVE' ||
        (initialType === 'OPENING' ? row.summary.state !== 'UNREGISTERED' || row.hasVariants : row.summary.state !== 'CURRENT'))) return
    setNotice(false)
    setEditor({ kind: 'createCount', initialType, initialSearch: row?.code })
  }

  function openTransfer(): void {
    if (!editor && scope && canCreateTransfer) {
      setNotice(false)
      setTab('transfers')
      setTransferDirection('OUTBOUND')
      setEditor({ kind: 'createTransfer' })
    }
  }

  function afterCountSaved(count: StockCountRecord): void {
    if (
      !scope ||
      count.tenantId !== context.tenant.id ||
      count.legalEntityId !== scope.legalEntityId ||
      count.branchId !== scope.branchId ||
      count.warehouseId !== scope.warehouseId
    ) {
      return
    }

    if (!mounted.current) return
    if (latestEditor.current !== editor) { setRevision(value => value + 1); return }
    if (count.status === 'POSTED') {
      setNotice('STOCK')
      setTab(can(P.BALANCES_VIEW) ? 'balances' : 'countsAndAdjustments')
      closeEditor()
      return
    }
    setRevision(value => value + 1)
    setTab('countsAndAdjustments')
    setEditor({ kind: 'editCount', count })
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
      return
    }

    if (!mounted.current) return
    setRevision(value => value + 1)
    if (latestEditor.current !== editor) return
    if (transfer.requiresApproval === false && transfer.approvalReference === `LOCAL_OWNER:${transfer.id}` &&
      (editor?.kind === 'createTransfer' || (editor?.kind === 'editTransfer' && editor.transfer.status !== 'RECEIVED' && transfer.status === 'RECEIVED'))) {
      setNotice('TRANSFER')
      setTab('transfers')
      closeEditor()
      return
    }
    setEditor({ kind: 'editTransfer', transfer })
  }

  useEffect(() => {
    if (editor) {
      editorRef.current?.focus()
    }
  }, [editor])

  return (
    <div className="space-y-5">
      {allowedWarehouses && (
        <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-56 flex-1 text-sm font-semibold">
              {labels.warehouse}
              <select className={inventoryUiControl} value={linkedId ?? ''}
                disabled={!!editor || warehouseOptions.loading}
                onChange={event => {
                  const id = event.target.value
                  if (!id || !warehouseOptions.items.some(row => row.id === id && row.status !== 'ARCHIVED')) return
                  setAutomaticSelection(false)
                  setLinkedId(id)
                  setNotice(false)
                }}>
                <option value="" disabled>{labels.noWarehouse}</option>
                {linkedId && !warehouseOptions.items.some(row => row.id === linkedId && row.status !== 'ARCHIVED') && (
                  <option value={linkedId}>{selectedWarehouse?.name ?? labels.noWarehouse}</option>
                )}
                {warehouseOptions.items.filter(row => row.status !== 'ARCHIVED').map(row => (
                  <option key={row.id} value={row.id}>{row.name} · {row.code} {row.status !== 'ACTIVE' ? `(${tw(`statuses.${row.status}`)})` : ''}</option>
                ))}
              </select>
            </label>
            <button type="button" className={inventoryUiButton} disabled={!!editor || warehouseOptions.loading}
              onClick={() => { warehouseOptions.refresh(); linked.refresh(); setRevision(n => n + 1) }}>
              {t('actions.refresh')}
            </button>
            <label className="flex items-center gap-2 text-sm pb-2">
              <input type="checkbox" checked={showAll} disabled={!!editor}
                onChange={event => { setShowAll(event.target.checked); setWarehousePage(1) }} />
              {labels.allWarehouses}
            </label>
          </div>
          {warehousePages > 1 && <div className="flex items-center gap-2 text-sm">
            <button type="button" className={inventoryUiButton} disabled={!!editor || warehouseOptions.loading || warehousePage <= 1}
              onClick={() => setWarehousePage(n => n - 1)}>{t('actions.previous')}</button>
            <span>{warehousePage} / {warehousePages}</span>
            <button type="button" className={inventoryUiButton} disabled={!!editor || warehouseOptions.loading || warehousePage >= warehousePages}
              onClick={() => setWarehousePage(n => n + 1)}>{t('actions.next')}</button>
          </div>}
          {(warehouseOptions.loading || linked.loading) && <p role="status" className="text-sm">{t('messages.loading')}</p>}
          {(warehouseOptions.error || linked.error) && <p role="alert" className="text-sm text-danger">{t('errors.INVALID_REQUEST')}</p>}
          {selectedWarehouse && <p className="text-xs text-content-secondary"><bdi>{selectedWarehouse.code}</bdi> · {selectedWarehouse.name}</p>}
        </section>
      )}
      {notice && <p role="status" className="rounded-xl border border-line p-3 text-sm">{notice === 'TRANSFER' ? transferText(i18n.language).success : labels.success}</p>}

      {!allowedWarehouses && (
        <p role="alert" className="rounded-xl border border-line bg-surface p-4 text-sm">
          {t('errors.ACCESS_DENIED')}
          {' — warehouses.view'}
        </p>
      )}

      {scope && !editor && (
        <section className="space-y-3 rounded-xl border border-line bg-surface p-3">
          <div className="flex flex-wrap gap-2">
            {canCreateOpening && <button type="button" className={`${inventoryUiButton} bg-brand text-white hover:bg-brand/90`}
              onClick={() => openCount('OPENING')}>{labels.opening}</button>}
            {canCreateCount && <button type="button" className={inventoryUiButton} onClick={() => openCount('CYCLE')}>{labels.count}</button>}
            {canCreateTransfer &&
              <button type="button" className={inventoryUiButton} onClick={openTransfer}>{labels.transfer}</button>}
          </div>
          <div role="tablist" aria-label={t('navigation')} className="flex flex-wrap items-center gap-2">
            {visibleTabs.filter(item => ['balances', 'countsAndAdjustments', 'transfers', 'movements'].includes(item.key)).map(item => (
              <button key={item.key} role="tab" type="button" className={`${inventoryUiButton} ${selectedTab === item.key ? 'bg-brand-soft text-brand' : ''}`}
                aria-selected={selectedTab === item.key} onClick={() => { setTab(item.key); setNotice(false) }}>{item.key === 'movements' ? labels.history : t(item.label)}</button>
            ))}
            {visibleTabs.some(item => ['tracking', 'holds', 'integrity'].includes(item.key)) && <select
              className={`${inventoryUiControl} max-w-56`} aria-label={labels.advanced}
              value={selectedTab && ['tracking', 'holds', 'integrity'].includes(selectedTab) ? selectedTab : ''}
              onChange={event => { const option = visibleTabs.find(item => item.key === event.target.value); if (option) { setTab(option.key); setNotice(false) } }}>
              <option value="" disabled>{labels.advanced}</option>
              {visibleTabs.filter(item => ['tracking', 'holds', 'integrity'].includes(item.key)).map(item => <option key={item.key} value={item.key}>{t(item.label)}</option>)}
            </select>}
          </div>
          {!visibleTabs.length && <p role="alert">{t('errors.ACCESS_DENIED')}</p>}
        </section>
      )}

      {scope && !editor && selectedTab === 'movements' && (
        <InventoryMovementsPanel
          identityKey={scopedKey}
          scope={scope}
          canView={can(P.MOVEMENTS_VIEW)}
          revision={revision}
        />
      )}

      {scope && selectedTab === 'balances' && (
        <div hidden={!!editor}>
        <InventoryOverviewPanel
          key={scopedKey}
          identityKey={scopedKey}
          scope={scope}
          canView={can(P.BALANCES_VIEW)}
          revision={revision}
          onOpenStock={canCreateOpening ? row => openCount('OPENING', row) : undefined}
          onCountProduct={canCreateCount && can(P.BALANCES_VIEW) ? row => openCount('CYCLE', row) : undefined}
        />
        </div>
      )}

      {scope && !editor && selectedTab === 'tracking' && (
        <InventoryTrackingPanel
          identityKey={scopedKey}
          scope={scope}
          canView={can(P.TRACKING_VIEW)}
          revision={revision}
        />
      )}

      {scope && !editor && selectedTab === 'holds' && (
        <InventoryReservationsPanel
          identityKey={scopedKey}
          scope={scope}
          canView={can(P.RESERVATIONS_VIEW)}
          revision={revision}
        />
      )}

      {scope && !editor && selectedTab === 'countsAndAdjustments' && (
        <InventoryCountsAdjustmentsPanel
          identityKey={scopedKey}
          scope={scope}
          canView={canCounts && canAdjustments}

          canManageCounts={canManageCounts && activeWarehouse}

          revision={revision}

          onCreateCount={canCreateCount ? () => openCount('CYCLE') : undefined}
          onCreateOpening={canCreateOpening ? () => openCount('OPENING') : undefined}

          onCountSelect={(count) => {
            if (
              scope && count.tenantId === context.tenant.id && count.legalEntityId === scope.legalEntityId &&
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

      {scope && !editor && selectedTab === 'transfers' && (
        <InventoryTransfersPanel
          identityKey={scopedKey}
          scope={scope}
          canView={canTransfers}

          canManageTransfers={canCreateTransfer}
          initialDirection={transferDirection}
          onDirectionChange={setTransferDirection}

          revision={revision}

          onCreateTransfer={openTransfer}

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

      {scope && !editor && selectedTab === 'integrity' && (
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
          {editor.kind === 'createCount' && (
            <InventoryCountCreateForm
              identityKey={scopedKey}
              scope={scope}
              canManage={canCreateCount}
              initialType={editor.initialType}
              initialSearch={editor.initialSearch}
              canCreateOpening={canCreateOpening}
              canPostOpening={canPostOpening}
              canBrowseOpening={can(P.BALANCES_VIEW)}
              initialBlind={false}
              initialSelectionMode={can(P.BALANCES_VIEW)}
              allowLocationSelection={!!(selectedWarehouse?.requireLocationTracking || selectedWarehouse?.requireBinTracking)}
              onSaved={afterCountSaved}
              onCancel={closeEditor}
            />
          )}

          {editor.kind === 'editCount' && (
            <>
            <InventoryCountWorkflowForm
              key={`${editor.count.id}:${editor.count.version}`}
              identityKey={scopedKey}
              count={editor.count}
              canManage={canManageCounts && activeWarehouse}
              canApprove={canApprove}
              onSaved={afterCountSaved}
              onCancel={closeEditor}
            />
            {canManageCounts && activeWarehouse && editor.count.type !== 'OPENING' && !editor.count.isBlindCount &&
              editor.count.status === 'IN_PROGRESS' && (
              <OwnerActions key={`owner:${editor.count.id}:${editor.count.version}`} count={editor.count}
                disabled={false} onPosted={afterCountSaved} />
            )}
            </>
          )}

          {editor.kind === 'createTransfer' && (
            <InventoryTransferCreateForm
              identityKey={scopedKey}
              source={scope}
              canManage={canManageTransfers && activeWarehouse}
              canLocal={canLocalTransfer}
              sourceName={selectedWarehouse?.name ?? ''}
              localBranches={localBranches}
              legacyBranches={legacyBranches}
              onSaved={afterTransferSaved}
              onCancel={closeEditor}
            />
          )}

          {editor.kind === 'editTransfer' && (
            <InventoryTransferWorkflowForm
              key={`${editor.transfer.id}:${editor.transfer.version}`}
              identityKey={scopedKey}
              transfer={editor.transfer}
              canLocalReceive={activeWarehouse && editor.transfer.toWarehouseId === scope.warehouseId &&
                editor.transfer.toBranchId === scope.branchId && localBranchAllowed(branch) &&
                context.branches.some(item => item.id === editor.transfer.fromBranchId && localBranchAllowed(item))}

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
